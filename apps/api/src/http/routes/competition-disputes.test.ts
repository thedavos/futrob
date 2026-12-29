import { describe, expect, it } from "vite-plus/test";
import {
  accessGrantSchema,
  apiErrorSchema,
  createInvitationResponseSchema,
  getMatchCenterResponseSchema,
  listCompetitionDisputesResponseSchema,
  officialSelectionCommandResponseSchema,
} from "@futrob/api-contracts";
import { matchCenterTeamSides } from "@futrob/sdk";
import { asFixtureStageId } from "@futrob/scheduling";
import { asActorId, asCompetitionId, asEncounterId } from "@futrob/shared-kernel";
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

const QUEUE = `/v1/organizations/${ORG}/competitions/${COMPETITION}/disputes`;
const SELECTION = `/v1/organizations/${ORG}/encounters/${ENCOUNTER}/official-selection`;

async function setup() {
  const { modules, project } = await seedComposition({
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
  return { app, modules, project, send, queue };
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
        `/v1/organizations/${ORG}/competitions/${competitionId}/invitations`,
        { role: "staff" },
      );
      const { token } = createInvitationResponseSchema.parse(await link.json());
      const joined = await send(STAFF, "/v1/competitions/invitations/accept", { token });
      expect(joined.status).toBe(200);
    }
    const proposalId = await dispute(send);
    const command = (encounterId: string, action: "review" | "resolve", body: object) =>
      send(
        STAFF,
        `/v1/organizations/${ORG}/encounters/${encounterId}/official-selection/disputes/${action}`,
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
      "/v1/authorization/grants",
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
      `/v1/authorization/grants/${grant.id}?organizationId=${ORG}&competitionId=${COMPETITION}`,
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
    const secondSelection = `/v1/organizations/${ORG}/encounters/${SECOND_ENCOUNTER}/official-selection`;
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

  it("lets a dual-role organizer and away captain read the authorized side in GET /match-center and confirm once as team_agreement (#564)", async () => {
    const { modules, project, send } = await setup();
    const dualOrganizer = asActorId("actor-dual-organizer-captain");
    const now = new Date("2026-09-14T19:00:00.000Z");

    // Dual-role organizer: organization organizer AND captain of AWAY (not on HOME's roster).
    await modules.organizations.repositories.memberships.add({
      organizationId: ORG,
      actorId: dualOrganizer,
      role: "organizer",
      createdAt: now,
    });
    const dualProfile = await modules.teams.repositories.profiles.saveIfAbsent({
      id: "profile-dual-organizer",
      actorId: dualOrganizer,
      createdAt: now,
    });
    await modules.teams.repositories.rosters.add({
      id: "roster-dual-organizer",
      organizationId: ORG,
      competitionId: COMPETITION,
      teamId: AWAY,
      playerProfileId: dualProfile.id,
      gameAccountId: null,
      role: "captain",
      createdAt: now,
    });

    const proposed = await send(HOME_CAPTAIN, `${SELECTION}/proposals`, {
      actingTeamId: HOME,
      selections: slot("m-1"),
      expectedVersion: 0,
      commandKey: "dual-home-propose",
    });
    expect(proposed.status).toBe(200);
    const proposalId = officialSelectionCommandResponseSchema.parse(await proposed.json()).proposal!
      .id;

    // Composite read for the dual-role organizer: org-wide propose makes both *CanPropose true,
    // home selection is forbidden (no representation), away selection is ready with rival answers.
    const matchCenterRes = await send(
      dualOrganizer,
      `/v1/organizations/${ORG}/encounters/${ENCOUNTER}/match-center`,
    );
    expect(matchCenterRes.status).toBe(200);
    const matchCenter = getMatchCenterResponseSchema.parse(await matchCenterRes.json());
    expect(matchCenter.access).toEqual({
      homeCanPropose: true,
      awayCanPropose: true,
      canApproveResults: true,
    });
    expect(matchCenter.teamSelections.home).toEqual({ status: "forbidden" });
    expect(matchCenter.teamSelections.away.status).toBe("ready");
    if (matchCenter.teamSelections.away.status === "ready") {
      expect(matchCenter.teamSelections.away.data.allowedActions).toEqual(
        expect.arrayContaining(["confirm", "reject", "propose_alternative", "open_dispute"]),
      );
    }
    expect(matchCenter.operatorSelection.status).toBe("ready");
    expect(
      matchCenterTeamSides({
        access: matchCenter.access,
        selections: matchCenter.teamSelections,
      }),
    ).toEqual(["away"]);

    // Pure organizer without Team representation cannot confirm as AWAY.
    const operatorDenied = await send(OPERATOR, `${SELECTION}/proposals/${proposalId}/confirm`, {
      actingTeamId: AWAY,
      expectedVersion: 1,
      commandKey: "pure-operator-confirm",
    });
    expect(operatorDenied.status).toBe(403);

    // Dual-role organizer confirms as AWAY captain; replay preserves the single approval,
    // single standings projection and single confirmation audit action.
    const confirmBody = {
      actingTeamId: AWAY,
      expectedVersion: 1,
      commandKey: "dual-organizer-confirm",
    };
    const confirmed = await send(
      dualOrganizer,
      `${SELECTION}/proposals/${proposalId}/confirm`,
      confirmBody,
    );
    expect(confirmed.status).toBe(200);
    const first = officialSelectionCommandResponseSchema.parse(await confirmed.json());
    expect(first.selection.status).toBe("approved");
    expect(first.approvedResult).toMatchObject({ approvalBasis: "team_agreement" });
    expect(first.replayed).toBe(false);

    const replayed = await send(
      dualOrganizer,
      `${SELECTION}/proposals/${proposalId}/confirm`,
      confirmBody,
    );
    expect(replayed.status).toBe(200);
    const second = officialSelectionCommandResponseSchema.parse(await replayed.json());
    expect(second.replayed).toBe(true);
    expect(second.approvedResult?.id).toBe(first.approvedResult?.id);
    expect(second.actions.filter((action) => action.type === "confirmed")).toHaveLength(1);
    expect(project).toHaveBeenCalledTimes(1);
  });
});
