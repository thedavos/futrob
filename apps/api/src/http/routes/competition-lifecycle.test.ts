import { describe, expect, it } from "vite-plus/test";
import { asOrganizationId } from "@futrob/shared-kernel";
import {
  buildAppWithModules,
  onboardingCompetition,
  serviceHeaders,
  stubFetch,
} from "@/http/http-app.harness.ts";
import { createOrganizationCompetitionFixture } from "@/http/organization-competition.fixture.ts";

const LEAGUE_RULES = {
  regularStage: {
    officialMatchesPerEncounter: 1,
    resolutionMode: "independent_matches",
    winPoints: 3,
    drawPoints: 1,
    lossPoints: 0,
    allowRescheduling: true,
    maxReschedulesPerTeam: 2,
    minimumRescheduleNoticeHours: 12,
    rescheduleProposalExpiryHours: 12,
    rescheduleRequiresOpponentApproval: true,
    rescheduleRequiresOrganizerApproval: false,
  },
  knockoutStage: null,
  maxRosterSize: 16,
};

const organizer = "actor-lifecycle-organizer";
const outsider = "actor-lifecycle-outsider";

/** A Free organization whose onboarding competition is published with a generated fixture. */
async function publishedFreeOrganization() {
  const { app, modules } = buildAppWithModules(stubFetch);
  const created = await createOrganizationCompetitionFixture(app, {
    method: "POST",
    headers: serviceHeaders(organizer),
    body: JSON.stringify({
      name: "Lifecycle Org",
      competition: onboardingCompetition,
      gameAccount: null,
    }),
  });
  const { organizationId } = created;
  const competitionId = created.competition.competition.id;
  const request = (path: string, init: RequestInit = {}, actor = organizer) =>
    app.request(`/api/v1/organizations/${organizationId}${path}`, {
      ...init,
      headers: serviceHeaders(actor),
    });
  const base = `/competitions/${competitionId}`;
  expect(
    (
      await request(base, {
        method: "PATCH",
        body: JSON.stringify({ ...onboardingCompetition, rules: LEAGUE_RULES }),
      })
    ).status,
  ).toBe(200);
  for (const [name, creationKey] of [
    ["Alpha", "lifecycle-alpha"],
    ["Beta", "lifecycle-beta"],
  ] as const) {
    await request(`${base}/participants`, {
      method: "POST",
      body: JSON.stringify({ kind: "new-team", name, creationKey }),
    });
  }
  expect((await request(`${base}/publish`, { method: "POST" })).status).toBe(200);
  const fixture = await request(`${base}/fixture`, {
    method: "POST",
    body: JSON.stringify({
      generationVersion: 1,
      startsAt: "2026-09-01T01:00:00.000Z",
      roundIntervalDays: 7,
      homeAndAway: false,
    }),
  });
  expect(fixture.status).toBe(200);
  const organization = await modules.organizations.repositories.organizations.getById(
    asOrganizationId(organizationId),
  );
  if (!organization) throw new Error("organization fixture missing");
  const portal = () =>
    app.request(`/api/v1/public/organizations/${organization.slug}/competitions/${competitionId}`);
  const createDraft = (name: string) =>
    request("/competitions", {
      method: "POST",
      body: JSON.stringify({ ...onboardingCompetition, name }),
    });
  return { request, base, portal, createDraft, organizationId, competitionId };
}

describe("competition lifecycle over HTTP", () => {
  it("finishing the only Free competition frees its slot and keeps it public", async () => {
    const { request, base, portal, createDraft } = await publishedFreeOrganization();

    const blocked = await createDraft("Liga Dos");
    expect(blocked.status).toBe(402);
    expect(await blocked.json()).toMatchObject({ code: "competitions.plan_limit_reached" });

    const unconfirmed = await request(`${base}/finish`, { method: "POST", body: "{}" });
    expect(unconfirmed.status).toBe(409);
    expect(await unconfirmed.json()).toMatchObject({
      code: "competitions.finish_confirmation_required",
      details: { unofficialEncounters: 1 },
    });

    const finished = await request(`${base}/finish`, {
      method: "POST",
      body: JSON.stringify({ confirmUnofficialEncounters: true, reason: "Fin de temporada" }),
    });
    expect(finished.status).toBe(200);
    expect(await finished.json()).toMatchObject({ competition: { status: "finished" } });

    expect((await createDraft("Liga Dos")).status).toBe(201);
    const publicView = await portal();
    expect(publicView.status).toBe(200);
    expect(await publicView.json()).toMatchObject({ competition: { status: "finished" } });

    const audit = await request("/audit?action=competitions.finished");
    expect(await audit.json()).toMatchObject({
      entries: [
        {
          action: "competitions.finished",
          actorId: organizer,
          reason: "Fin de temporada",
          object: { type: "competition", label: onboardingCompetition.name },
        },
      ],
    });
  });

  it("pauses, resumes, finishes and archives; archived leaves the portal", async () => {
    const { request, base, portal, createDraft } = await publishedFreeOrganization();

    const paused = await request(`${base}/pause`, { method: "POST" });
    expect(await paused.json()).toMatchObject({ competition: { status: "paused" } });
    expect((await createDraft("Liga Dos")).status).toBe(402);
    expect(await (await portal()).json()).toMatchObject({ competition: { status: "paused" } });

    const resumed = await request(`${base}/resume`, { method: "POST" });
    expect(await resumed.json()).toMatchObject({ competition: { status: "published" } });

    const reopened = await request(`${base}/resume`, { method: "POST" });
    expect(reopened.status).toBe(200);

    const archiveTooEarly = await request(`${base}/archive`, { method: "POST" });
    expect(archiveTooEarly.status).toBe(409);
    expect(await archiveTooEarly.json()).toMatchObject({
      code: "competitions.transition_not_allowed",
      details: { status: "published" },
    });

    await request(`${base}/finish`, {
      method: "POST",
      body: JSON.stringify({ confirmUnofficialEncounters: true }),
    });
    const archived = await request(`${base}/archive`, { method: "POST" });
    expect(await archived.json()).toMatchObject({ competition: { status: "archived" } });
    expect((await portal()).status).toBe(404);

    const backToPublished = await request(`${base}/resume`, { method: "POST" });
    expect(backToPublished.status).toBe(409);
    const kept = await request(base);
    expect(await kept.json()).toMatchObject({ competition: { status: "archived" } });
  });

  it("deletes a draft with its audit entry and refuses to delete a published competition", async () => {
    const { request, base, createDraft } = await publishedFreeOrganization();
    await request(`${base}/finish`, {
      method: "POST",
      body: JSON.stringify({ confirmUnofficialEncounters: true }),
    });
    const created = await createDraft("Borrador");
    const draftId = ((await created.json()) as { competition: { id: string } }).competition.id;

    const deleted = await request(`/competitions/${draftId}`, { method: "DELETE" });
    expect(deleted.status).toBe(204);
    expect((await request(`/competitions/${draftId}`)).status).toBe(404);
    expect((await createDraft("Otro borrador")).status).toBe(201);

    const audit = await request("/audit?action=competitions.draft_deleted");
    expect(await audit.json()).toMatchObject({
      entries: [
        {
          competitionId: null,
          object: { type: "competition", id: draftId, label: "Borrador" },
        },
      ],
    });

    const refused = await request(base, { method: "DELETE" });
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ code: "competitions.transition_not_allowed" });
  });

  it("answers 403 to an actor outside the organization without changing anything", async () => {
    const { request, base } = await publishedFreeOrganization();

    for (const [path, method] of [
      ["/pause", "POST"],
      ["/finish", "POST"],
      ["/archive", "POST"],
      ["", "DELETE"],
    ] as const) {
      const response = await request(`${base}${path}`, { method, body: "{}" }, outsider);
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ code: "authorization.forbidden" });
    }
    expect(await (await request(base)).json()).toMatchObject({
      competition: { status: "published" },
    });
    const audit = await request("/audit?action=competitions.paused");
    expect(await audit.json()).toMatchObject({ entries: [] });
  });
});
