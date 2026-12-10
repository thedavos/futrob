import { describe, expect, it } from "vite-plus/test";
import {
  accessGrantSchema,
  apiErrorSchema,
  createInvitationResponseSchema,
  listCompetitionDisputesResponseSchema,
  officialSelectionCommandResponseSchema,
} from "@futrob/api-contracts";
import { asFixtureStageId } from "@futrob/scheduling";
import { asCompetitionId, asEncounterId } from "@futrob/shared-kernel";
import { InMemoryProviderMatchRepository } from "@/adapters/game-data/persistence/in-memory.repository.ts";
import { createApp } from "@/app.ts";
import {
  AWAY,
  AWAY_CAPTAIN,
  COMPETITION,
  ENCOUNTER,
  HOME,
  HOME_CAPTAIN,
  OPERATOR,
  ORG,
  SECOND_ENCOUNTER,
  STAFF,
  seedComposition,
  slot,
} from "@/di/official-selection.composition.fixture.ts";
import { INTERNAL_JOB_SECRET, serviceHeaders } from "@/http/http-app.harness.ts";

const QUEUE = `/api/v1/organizations/${ORG}/competitions/${COMPETITION}/disputes`;
const SELECTION = `/api/v1/organizations/${ORG}/encounters/${ENCOUNTER}/official-selection`;

async function setup() {
  const { modules } = await seedComposition({
    pool: undefined,
    matches: new InMemoryProviderMatchRepository(),
  });
  const app = createApp({
    modules,
    internalJobSecret: INTERNAL_JOB_SECRET,
    checkDbHealth: () => Promise.resolve("skipped"),
    correlationLogger: { info() {}, error() {} },
  });
  const send = (actor: string, path: string, body?: unknown, method?: "PUT" | "DELETE") =>
    app.request(path, {
      method: method ?? (body === undefined ? "GET" : "POST"),
      headers: serviceHeaders(actor),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const queue = async (actor = OPERATOR) => {
    const response = await send(actor, QUEUE);
    expect(response.status).toBe(200);
    return listCompetitionDisputesResponseSchema.parse(await response.json());
  };
  return { app, modules, send, queue };
}

async function dispute(send: Awaited<ReturnType<typeof setup>>["send"]) {
  const proposed = await send(HOME_CAPTAIN, `${SELECTION}/proposals`, {
    actingTeamId: HOME,
    selections: slot("m-1"),
    expectedVersion: 0,
    commandKey: "home-propose",
  });
  expect(proposed.status).toBe(200);
  const proposedBody = officialSelectionCommandResponseSchema.parse(await proposed.json());
  if (proposedBody.proposal === null) throw new Error("propose returned no proposal");
  const proposalId = proposedBody.proposal.id;
  const rejected = await send(AWAY_CAPTAIN, `${SELECTION}/proposals/${proposalId}/reject`, {
    actingTeamId: AWAY,
    expectedVersion: 1,
    commandKey: "away-reject",
    reason: "Marcador incorrecto",
  });
  expect(rejected.status).toBe(200);
  return proposalId;
}

describe("GET /organizations/:organizationId/competitions/:competitionId/disputes", () => {
  it("lists a disputed Encounter with its Teams, then follows it into organizer review and out", async () => {
    const { send, queue } = await setup();
    expect((await queue()).disputes).toEqual([]);

    const proposalId = await dispute(send);
    const disputed = await queue();
    expect(disputed.competition).toEqual({
      id: COMPETITION,
      name: "Copa",
      timeZone: "America/Lima",
    });
    expect(disputed.disputes).toEqual([
      {
        encounterId: ENCOUNTER,
        status: "disputed",
        home: { teamId: HOME, name: "Home" },
        away: { teamId: AWAY, name: "Away" },
        scheduledStartAt: "2026-09-14T20:00:00.000Z",
        since: expect.any(String),
        dispute: {
          id: expect.any(String),
          status: "open",
          openedByTeamId: AWAY,
          openedAt: expect.any(String),
          reviewStartedAt: null,
        },
      },
    ]);
    expect(JSON.stringify(disputed)).not.toContain("Marcador incorrecto");

    const reviewed = await send(OPERATOR, `${SELECTION}/disputes/review`, {
      expectedVersion: 2,
      commandKey: "operator-review",
      reason: "Revisando",
    });
    expect(reviewed.status).toBe(200);
    expect((await queue()).disputes).toEqual([
      expect.objectContaining({
        status: "organizer_review",
        dispute: expect.objectContaining({
          status: "under_review",
          reviewStartedAt: expect.any(String),
        }),
      }),
    ]);

    const resolved = await send(OPERATOR, `${SELECTION}/disputes/resolve`, {
      expectedVersion: 3,
      commandKey: "operator-resolve",
      reason: "Validado",
      decision: { type: "approve_proposal", proposalId },
    });
    expect(resolved.status).toBe(200);
    expect((await queue()).disputes).toEqual([]);
  });

  it("hides the queue from Team captains, staff without results.approve and other tenants", async () => {
    const { send } = await setup();
    await dispute(send);

    for (const [actor, path] of [
      [HOME_CAPTAIN, QUEUE],
      [STAFF, QUEUE],
      [OPERATOR, QUEUE.replace(COMPETITION, "comp-missing")],
      [OPERATOR, QUEUE.replace(ORG, "org-other")],
    ] as const) {
      const response = await send(actor, path);
      expect(response.status).toBe(404);
      expect(apiErrorSchema.parse(await response.json()).code).toBe("competitions.not_found");
    }
  });

  it("lets competition staff resolve disputes only where an organizer delegated it", async () => {
    const { modules, send } = await setup();
    const competitionB = asCompetitionId("comp-selection-b");
    const encounterB = asEncounterId("enc-selection-b");
    const draft = await modules.competitions.repository.findById(ORG, COMPETITION);
    if (!draft) throw new Error("fixture competition missing");
    await modules.competitions.repository.saveDraft({
      competition: { ...draft.competition, id: competitionB, name: "Copa B" },
      rules: { ...draft.rules, competitionId: competitionB },
    });
    await modules.scheduling.encounters.upsert({
      encounterId: encounterB,
      organizationId: ORG,
      competitionId: competitionB,
      homeTeamId: HOME,
      awayTeamId: AWAY,
      scheduledStartAt: new Date("2026-09-14T20:00:00.000Z"),
      officialMatchCount: 1,
      stageId: asFixtureStageId("stage-b"),
    });
    for (const competitionId of [COMPETITION, competitionB]) {
      const link = await send(
        OPERATOR,
        `/api/v1/organizations/${ORG}/competitions/${competitionId}/invitations`,
        { role: "staff" },
      );
      const { token } = createInvitationResponseSchema.parse(await link.json());
      const joined = await send(STAFF, "/api/v1/competitions/invitations/accept", { token });
      expect(joined.status).toBe(200);
    }
    const proposalId = await dispute(send);
    const command = (encounterId: string, action: "review" | "resolve", body: object) =>
      send(
        STAFF,
        `/api/v1/organizations/${ORG}/encounters/${encounterId}/official-selection/disputes/${action}`,
        { reason: "Validado por staff", ...body },
      );
    const resolve = (encounterId: string, commandKey: string, expectedVersion = 2) =>
      command(encounterId, "resolve", {
        expectedVersion,
        commandKey,
        decision: { type: "approve_proposal", proposalId },
      });
    const forbidden = async (response: Response) => {
      expect(response.status).toBe(403);
      expect(apiErrorSchema.parse(await response.json()).code).toBe(
        "results.official_result_forbidden",
      );
    };

    await forbidden(await resolve(ENCOUNTER, "staff-before-grant"));

    const granted = await send(
      OPERATOR,
      "/api/v1/authorization/grants",
      {
        targetActorId: STAFF,
        organizationId: ORG,
        competitionId: COMPETITION,
        permission: "encounters.results.approve",
        effect: "allow",
        scopeType: "competition",
        scopeId: COMPETITION,
      },
      "PUT",
    );
    expect(granted.status).toBe(200);
    const grant = accessGrantSchema.parse(await granted.json());

    await forbidden(await resolve(encounterB, "staff-in-b"));
    const review = await command(ENCOUNTER, "review", {
      expectedVersion: 2,
      commandKey: "staff-review-a",
    });
    expect(review.status).toBe(200);
    expect((await resolve(ENCOUNTER, "staff-resolve-a", 3)).status).toBe(200);

    const revoked = await send(
      OPERATOR,
      `/api/v1/authorization/grants/${grant.id}?organizationId=${ORG}&competitionId=${COMPETITION}`,
      undefined,
      "DELETE",
    );
    expect(revoked.status).toBe(204);
    await forbidden(await resolve(SECOND_ENCOUNTER, "staff-after-revoke"));
  });

  it("requires service authentication", async () => {
    const { app } = await setup();
    const response = await app.request(QUEUE, {
      headers: { "X-Futrob-Actor-Id": OPERATOR },
    });
    expect(response.status).toBe(401);
  });

  it("paginates competition disputes with opt-in limit/cursor and omits nextCursor on legacy calls (#406)", async () => {
    const { send } = await setup();
    await dispute(send);
    const secondSelection = `/api/v1/organizations/${ORG}/encounters/${SECOND_ENCOUNTER}/official-selection`;
    const proposed2 = await send(HOME_CAPTAIN, `${secondSelection}/proposals`, {
      actingTeamId: HOME,
      selections: slot("m-2"),
      expectedVersion: 0,
      commandKey: "home-propose-2",
    });
    expect(proposed2.status).toBe(200);
    const proposal2 = officialSelectionCommandResponseSchema.parse(await proposed2.json()).proposal;
    expect(
      (
        await send(AWAY_CAPTAIN, `${secondSelection}/proposals/${proposal2!.id}/reject`, {
          actingTeamId: AWAY,
          expectedVersion: 1,
          commandKey: "away-reject-2",
          reason: "Otra disputa",
        })
      ).status,
    ).toBe(200);

    const legacy = listCompetitionDisputesResponseSchema.parse(
      await (await send(OPERATOR, QUEUE)).json(),
    );
    expect(legacy.disputes).toHaveLength(2);
    expect(legacy.nextCursor).toBeUndefined();

    const page1 = listCompetitionDisputesResponseSchema.parse(
      await (await send(OPERATOR, `${QUEUE}?limit=1`)).json(),
    );
    expect(page1.disputes).toHaveLength(1);
    expect(typeof page1.nextCursor).toBe("string");

    const page2 = listCompetitionDisputesResponseSchema.parse(
      await (
        await send(OPERATOR, `${QUEUE}?limit=1&cursor=${encodeURIComponent(page1.nextCursor!)}`)
      ).json(),
    );
    expect(page2.disputes).toHaveLength(1);
    expect(page2.nextCursor).toBeNull();
    expect([...page1.disputes, ...page2.disputes].map((d) => d.encounterId)).toEqual(
      legacy.disputes.map((d) => d.encounterId),
    );

    expect((await send(OPERATOR, `${QUEUE}?limit=1&cursor=invalid`)).status).toBe(400);
  });
});
