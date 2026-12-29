import { createOrganizationCompetitionFixture } from "@/http/organization-competition.fixture.ts";
import { describe, expect, it, vi } from "vite-plus/test";
import {
  addCompetitionParticipantResponseSchema,
  createInvitationResponseSchema,
  getCompetitionDraftResponseSchema,
  getExploreCompetitionResponseSchema,
  listAccessibleCompetitionsResponseSchema,
  listCompetitionParticipantsResponseSchema,
  listMyMembershipsResponseSchema,
  listOrganizationCompetitionsResponseSchema,
  listOrganizationTeamsResponseSchema,
  REQUEST_ID_HEADER,
  updateCompetitionDraftResponseSchema,
} from "@futrob/api-contracts";
import type { CorrelationLogEntry } from "@/context/request-correlation.ts";
import {
  InvitationExhausted,
  InvitationExpired,
  InvitationInvalid,
  InvitationRevoked,
} from "@futrob/organizations";
import {
  buildApp,
  buildAppWithModules,
  INTERNAL_JOB_SECRET,
  onboardingCompetition,
  serviceHeaders,
  stubFetch,
} from "@/http/http-app.harness.ts";
import { parseResponse } from "@/http/parse-response.ts";
import { assignOrganizationPlanForTest } from "@/testing/organization-plan.fixture.ts";
import { asActorId, asOrganizationId, err } from "@futrob/shared-kernel";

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

describe("apps/api http competitions", () => {
  it("competitions: creates a draft with team range, dates and an uploaded cover", async () => {
    const { app, modules } = buildAppWithModules(stubFetch);
    const organizer = "actor-profile-organizer";
    const created = await createOrganizationCompetitionFixture(app, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        name: "Profile Org",
        competition: onboardingCompetition,
        gameAccount: null,
      }),
    });
    const { organizationId } = created;
    const createPath = `/v1/organizations/${organizationId}/competitions`;
    // A second active competition needs a paid plan (ADR-0025).
    await assignOrganizationPlanForTest(modules, {
      organizationId: asOrganizationId(organizationId),
      actorId: asActorId(organizer),
    });

    const draft = await app.request(createPath, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        ...onboardingCompetition,
        name: "Copa Portada",
        teams: { min: 4, max: 8 },
        schedule: { startsOn: "2026-10-12", endsOn: "2026-12-20" },
        cover: { kind: "upload", key: `competition-covers/${organizationId}/ck-1.png` },
      }),
    });
    expect(draft.status).toBe(201);
    expect(await draft.json()).toMatchObject({
      competition: {
        name: "Copa Portada",
        teams: { min: 4, max: 8 },
        schedule: { startsOn: "2026-10-12", endsOn: "2026-12-20" },
        cover: { kind: "upload", key: `competition-covers/${organizationId}/ck-1.png` },
      },
    });

    const invalid = await app.request(createPath, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({ ...onboardingCompetition, teams: { min: 6, max: 4 } }),
    });
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({ code: "competitions.invalid_team_range" });

    const foreignCover = await app.request(createPath, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        ...onboardingCompetition,
        cover: { kind: "upload", key: "competition-covers/other-org/ck-1.png" },
      }),
    });
    expect(await foreignCover.json()).toMatchObject({ code: "competitions.invalid_cover" });
  });

  it("competitions: creates, edits and lists a manual result source, and rejects player stats on EA", async () => {
    const { app, modules } = buildAppWithModules(stubFetch);
    const organizer = "actor-manual-organizer";
    const { organizationId, competition } = await createOrganizationCompetitionFixture(app, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        name: "Manual Org",
        competition: onboardingCompetition,
        gameAccount: null,
      }),
    });
    expect(competition.competition).toMatchObject({
      resultSource: "ea-clubs",
      manualPlayerStatsEnabled: false,
    });
    await assignOrganizationPlanForTest(modules, {
      organizationId: asOrganizationId(organizationId),
      actorId: asActorId(organizer),
    });
    const createPath = `/v1/organizations/${organizationId}/competitions`;
    const send = (path: string, method: "POST" | "PATCH", body: unknown) =>
      app.request(path, {
        method,
        headers: serviceHeaders(organizer),
        body: JSON.stringify(body),
      });

    const refused = await send(createPath, "POST", {
      ...onboardingCompetition,
      manualPlayerStatsEnabled: true,
    });
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({
      code: "competitions.invalid_manual_player_stats",
    });

    const created = await send(createPath, "POST", {
      ...onboardingCompetition,
      name: "Copa Manual",
      resultSource: "manual",
      manualPlayerStatsEnabled: true,
    });
    expect(created.status).toBe(201);
    const manual = getCompetitionDraftResponseSchema.parse(await created.json()).competition;
    expect(manual).toMatchObject({ resultSource: "manual", manualPlayerStatsEnabled: true });

    const listed = await app.request(createPath, { headers: serviceHeaders(organizer) });
    const { competitions } = listOrganizationCompetitionsResponseSchema.parse(await listed.json());
    expect(new Map(competitions.map((item) => [item.id, item.resultSource]))).toEqual(
      new Map([
        [competition.competition.id, "ea-clubs"],
        [manual.id, "manual"],
      ]),
    );

    const edited = await send(`${createPath}/${manual.id}`, "PATCH", {
      ...onboardingCompetition,
      rules: LEAGUE_RULES,
      resultSource: "ea-clubs",
    });
    expect(edited.status).toBe(200);
    expect(await edited.json()).toMatchObject({
      competition: { resultSource: "ea-clubs", manualPlayerStatsEnabled: false },
    });
  });

  it("competitions: opens registration, freezes structure, lists it in explore and closes back to draft", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-registration-organizer";
    const outsider = "actor-registration-outsider";
    const created = await createOrganizationCompetitionFixture(app, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        name: "Registration Org",
        competition: onboardingCompetition,
        gameAccount: null,
      }),
    });
    const body = created;
    const base = `/v1/organizations/${body.organizationId}/competitions/${body.competition.competition.id}`;

    const configured = await app.request(base, {
      method: "PATCH",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        ...onboardingCompetition,
        rules: LEAGUE_RULES,
        teams: { min: 2, max: 2 },
        schedule: { startsOn: "2026-10-12", endsOn: "2026-12-20" },
      }),
    });
    expect(configured.status).toBe(200);
    expect(await configured.json()).toMatchObject({
      competition: {
        teams: { min: 2, max: 2 },
        schedule: { startsOn: "2026-10-12", endsOn: "2026-12-20" },
        cover: { kind: "preset", preset: "cup" },
      },
    });

    const forbiddenOpen = await app.request(`${base}/registration/open`, {
      method: "POST",
      headers: serviceHeaders(outsider),
    });
    expect(forbiddenOpen.status).toBe(403);

    const opened = await app.request(`${base}/registration/open`, {
      method: "POST",
      headers: serviceHeaders(organizer),
    });
    expect(opened.status).toBe(200);
    expect(await opened.json()).toMatchObject({ competition: { status: "registration" } });

    const frozen = await app.request(base, {
      method: "PATCH",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        ...onboardingCompetition,
        name: "Cambio tardío",
        rules: LEAGUE_RULES,
      }),
    });
    expect(frozen.status).toBe(409);

    const added = await app.request(`${base}/participants`, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({ kind: "new-team", name: "Gamma", creationKey: "registration-gamma" }),
    });
    expect(added.status).toBe(201);

    const explore = await app.request("/v1/competitions/explore?status=registration", {
      headers: serviceHeaders(outsider),
    });
    expect(await explore.json()).toMatchObject({
      total: 1,
      items: [
        {
          competition: {
            status: "registration",
            teams: { min: 2, max: 2 },
            schedule: { startsOn: "2026-10-12", endsOn: "2026-12-20" },
          },
          approvedTeamCount: 1,
        },
      ],
    });

    const competitionId = body.competition.competition.id;
    const applicant = "actor-registration-applicant";
    const applyPath = `/v1/competitions/explore/${competitionId}/application`;
    const applyBody = JSON.stringify({
      teamName: "Los Postulantes",
      creationKey: "apply-key-0001",
    });
    const applied = await app.request(applyPath, {
      method: "POST",
      headers: serviceHeaders(applicant),
      body: applyBody,
    });
    expect(applied.status).toBe(201);
    const application = (await applied.json()) as { entryId: string; status: string };
    expect(application).toMatchObject({ status: "pending", teamName: "Los Postulantes" });

    const stolen = await app.request(applyPath, {
      method: "POST",
      headers: serviceHeaders(outsider),
      body: applyBody,
    });
    expect(stolen.status).toBe(409);
    expect(await stolen.json()).toMatchObject({ code: "teams.creation_key_conflict" });

    const retried = await app.request(applyPath, {
      method: "POST",
      headers: serviceHeaders(applicant),
      body: applyBody,
    });
    expect(retried.status).toBe(201);
    expect(await retried.json()).toMatchObject({ entryId: application.entryId });

    const duplicate = await app.request(applyPath, {
      method: "POST",
      headers: serviceHeaders(applicant),
      body: JSON.stringify({ teamName: "Otro equipo", creationKey: "apply-key-0002" }),
    });
    expect(duplicate.status).toBe(409);

    const pending = await app.request(applyPath, { headers: serviceHeaders(applicant) });
    expect(await pending.json()).toMatchObject({ application: { status: "pending" } });
    const none = await app.request(applyPath, { headers: serviceHeaders(outsider) });
    expect(await none.json()).toEqual({ application: null });

    const approved = await app.request(`${base}/entries/${application.entryId}/approve`, {
      method: "POST",
      headers: serviceHeaders(organizer),
    });
    expect(approved.status).toBe(200);
    const afterApproval = await app.request(applyPath, { headers: serviceHeaders(applicant) });
    expect(await afterApproval.json()).toMatchObject({ application: { status: "approved" } });
    const full = await app.request(applyPath, {
      method: "POST",
      headers: serviceHeaders("actor-registration-late-full"),
      body: JSON.stringify({ teamName: "Sin cupo", creationKey: "apply-key-full" }),
    });
    expect(full.status).toBe(409);
    expect(await full.json()).toMatchObject({ code: "competitions.capacity_reached" });

    const applicantCompetitions = await app.request("/v1/competitions/mine", {
      headers: serviceHeaders(applicant),
    });
    expect(await applicantCompetitions.json()).toMatchObject({
      competitions: [{ competition: { id: competitionId }, role: "captain" }],
    });

    const outsiderCompetitions = await app.request("/v1/competitions/mine", {
      headers: serviceHeaders(outsider),
    });
    expect(await outsiderCompetitions.json()).toEqual({ competitions: [] });

    const closed = await app.request(`${base}/registration/close`, {
      method: "POST",
      headers: serviceHeaders(organizer),
    });
    expect(closed.status).toBe(200);
    expect(await closed.json()).toMatchObject({ competition: { status: "draft" } });

    const lateApply = await app.request(applyPath, {
      method: "POST",
      headers: serviceHeaders("actor-registration-late"),
      body: JSON.stringify({ teamName: "Tarde", creationKey: "apply-key-late" }),
    });
    expect(lateApply.status).toBe(404);
  });

  it("competitions: unlists a competition from explore and keeps its direct link", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-listing-organizer";
    const outsider = "actor-listing-outsider";
    const created = await createOrganizationCompetitionFixture(app, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        name: "Listing Org",
        competition: onboardingCompetition,
        gameAccount: null,
      }),
    });
    const competitionId = created.competition.competition.id;
    const base = `/v1/organizations/${created.organizationId}/competitions/${competitionId}`;
    expect(created.competition.competition.exploreListing).toBe("listed");
    await app.request(base, {
      method: "PATCH",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({ ...onboardingCompetition, rules: LEAGUE_RULES }),
    });
    await app.request(`${base}/registration/open`, {
      method: "POST",
      headers: serviceHeaders(organizer),
    });
    const listing = (exploreListing: unknown, actor = organizer) =>
      app.request(`${base}/explore-listing`, {
        method: "PUT",
        headers: serviceHeaders(actor),
        body: JSON.stringify({ exploreListing }),
      });
    const openTotal = async () => {
      const page = await app.request("/v1/competitions/explore?status=registration", {
        headers: serviceHeaders(outsider),
      });
      return ((await page.json()) as { total: number }).total;
    };

    const forbidden = await listing("unlisted", outsider);
    expect(forbidden.status).toBe(403);
    expect(await forbidden.json()).toMatchObject({ code: "authorization.forbidden" });
    expect(await openTotal()).toBe(1);

    expect((await listing("hidden")).status).toBe(400);

    const unlisted = await listing("unlisted");
    expect(unlisted.status).toBe(200);
    expect(await unlisted.json()).toMatchObject({
      competition: { status: "registration", exploreListing: "unlisted" },
    });
    expect((await listing("unlisted")).status).toBe(200);
    expect(await openTotal()).toBe(0);

    const direct = await app.request(`/v1/competitions/explore/${competitionId}`, {
      headers: serviceHeaders(outsider),
    });
    expect(direct.status).toBe(200);
    expect(await direct.json()).toMatchObject({ competition: { exploreListing: "unlisted" } });

    expect((await listing("listed")).status).toBe(200);
    expect(await openTotal()).toBe(1);
  });

  it("competitions: lists open listed competitions to a signed-out visitor through the service secret", async () => {
    const { app, modules } = buildAppWithModules(stubFetch);
    const organizer = "actor-open-organizer";
    const created = await createOrganizationCompetitionFixture(app, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        name: "Open Org",
        competition: onboardingCompetition,
        gameAccount: null,
      }),
    });
    const { organizationId } = created;
    await assignOrganizationPlanForTest(modules, {
      organizationId: asOrganizationId(organizationId),
      actorId: asActorId(organizer),
    });
    const createOpen = async (name: string) => {
      const id =
        name === onboardingCompetition.name
          ? created.competition.competition.id
          : (
              (await (
                await app.request(`/v1/organizations/${organizationId}/competitions`, {
                  method: "POST",
                  headers: serviceHeaders(organizer),
                  body: JSON.stringify({ ...onboardingCompetition, name }),
                })
              ).json()) as { competition: { id: string } }
            ).competition.id;
      const base = `/v1/organizations/${organizationId}/competitions/${id}`;
      await app.request(base, {
        method: "PATCH",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({ ...onboardingCompetition, name, rules: LEAGUE_RULES }),
      });
      await app.request(`${base}/registration/open`, {
        method: "POST",
        headers: serviceHeaders(organizer),
      });
      return base;
    };
    await createOpen(onboardingCompetition.name);
    const hidden = await createOpen("Copa Oculta");
    await app.request(`${hidden}/explore-listing`, {
      method: "PUT",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({ exploreListing: "unlisted" }),
    });
    const draft = await app.request(`/v1/organizations/${organizationId}/competitions`, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({ ...onboardingCompetition, name: "Borrador" }),
    });
    expect(draft.status).toBe(201);
    const path = "/v1/internal/competitions/explore/open";
    const service = { Authorization: `Bearer ${INTERNAL_JOB_SECRET}` };

    expect((await app.request(path)).status).toBe(401);

    const open = await app.request(`${path}?status=draft`, { headers: service });
    expect(open.status).toBe(200);
    const body = (await open.json()) as {
      items: { competition: { name: string; status: string; exploreListing: string } }[];
    };
    expect(body.items[0]).toMatchObject({
      organization: { id: expect.any(String), name: expect.any(String) },
    });
    expect(body.items[0]).not.toHaveProperty("organization.slug");
    expect(body.items[0]).not.toHaveProperty("organization.logo");
    expect(body.items.map((item) => item.competition)).toEqual([
      expect.objectContaining({
        name: onboardingCompetition.name,
        status: "registration",
        exploreListing: "listed",
      }),
    ]);

    const otherPlatform = onboardingCompetition.platform === "pc" ? "xbox" : "pc";
    const filtered = await app.request(`${path}?platform=${otherPlatform}`, { headers: service });
    expect(await filtered.json()).toEqual({ items: [] });
    const named = await app.request(`${path}?q=${encodeURIComponent(onboardingCompetition.name)}`, {
      headers: service,
    });
    expect(
      ((await named.json()) as typeof body).items.map((item) => item.competition.name),
    ).toEqual([onboardingCompetition.name]);
    const unnamed = await app.request(`${path}?q=zzz-sin-coincidencias`, { headers: service });
    expect(await unnamed.json()).toEqual({ items: [] });
    expect((await app.request(`${path}?limit=7`, { headers: service })).status).toBe(400);
  });

  it("competitions: resumes draft, manages approved participants, publishes and locks structure", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-setup-organizer";
    const outsider = "actor-setup-outsider";
    const created = await createOrganizationCompetitionFixture(app, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        name: "Setup Org",
        competition: onboardingCompetition,
        gameAccount: null,
      }),
    });
    const body = created;
    const organizationId = body.organizationId;
    const competitionId = body.competition.competition.id;

    const patchDraft = await app.request(
      `/v1/organizations/${organizationId}/competitions/${competitionId}`,
      {
        method: "PATCH",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({
          ...onboardingCompetition,
          name: "Liga reanudada",
          rules: LEAGUE_RULES,
        }),
      },
    );
    expect(patchDraft.status).toBe(200);
    expect(await patchDraft.json()).toMatchObject({
      competition: { name: "Liga reanudada", status: "draft" },
      rules: { maxRosterSize: 16 },
    });

    const participantIds: string[] = [];
    for (const [name, creationKey] of [
      ["Alpha", "setup-alpha"],
      ["Beta", "setup-beta"],
    ] as const) {
      const added = await app.request(
        `/v1/organizations/${organizationId}/competitions/${competitionId}/participants`,
        {
          method: "POST",
          headers: serviceHeaders(organizer),
          body: JSON.stringify({ kind: "new-team", name, creationKey }),
        },
      );
      expect(added.status).toBe(201);
      const entry = await parseResponse(addCompetitionParticipantResponseSchema, added);
      expect(entry.status).toBe("approved");
      participantIds.push(entry.id);
    }

    const teams = await app.request(`/v1/organizations/${organizationId}/teams`, {
      headers: serviceHeaders(organizer),
    });
    expect(await teams.json()).toMatchObject({ teams: [{ name: "Alpha" }, { name: "Beta" }] });
    const hiddenParticipants = await app.request(
      `/v1/organizations/${organizationId}/competitions/${competitionId}/participants`,
      { headers: serviceHeaders(outsider) },
    );
    expect(hiddenParticipants.status).toBe(404);
    expect(await hiddenParticipants.json()).toMatchObject({ code: "competitions.not_found" });

    const published = await app.request(
      `/v1/organizations/${organizationId}/competitions/${competitionId}/publish`,
      { method: "POST", headers: serviceHeaders(organizer) },
    );
    expect(published.status).toBe(200);
    expect(await published.json()).toMatchObject({ competition: { status: "published" } });

    const removeAfterPublish = await app.request(
      `/v1/organizations/${organizationId}/competitions/${competitionId}/participants/${participantIds[0]}`,
      { method: "DELETE", headers: serviceHeaders(organizer) },
    );
    expect(removeAfterPublish.status).toBe(409);
    expect(await removeAfterPublish.json()).toMatchObject({ code: "competitions.not_editable" });

    const outsiderExplore = await app.request("/v1/competitions/explore", {
      headers: serviceHeaders(outsider),
    });
    expect(outsiderExplore.status).toBe(200);
    const page = await outsiderExplore.json();
    expect(page).toHaveProperty("items.0.organization", { id: organizationId, name: "Setup Org" });
    expect(page).toMatchObject({
      total: 1,
      items: [
        {
          competition: { id: competitionId, name: "Liga reanudada", status: "published" },
          organization: { name: "Setup Org" },
          approvedTeamCount: 2,
        },
      ],
      nextCursor: null,
    });

    const filteredEmpty = await app.request("/v1/competitions/explore?q=inexistente", {
      headers: serviceHeaders(outsider),
    });
    expect(await filteredEmpty.json()).toMatchObject({ items: [], total: 0, nextCursor: null });

    const detailPath = `/v1/competitions/explore/${competitionId}`;
    expect((await app.request(detailPath)).status).toBe(401);
    const detail = await app.request(detailPath, { headers: serviceHeaders(outsider) });
    expect(detail.status).toBe(200);
    const discovered = await detail.json();
    expect(discovered).toMatchObject({
      competition: { id: competitionId },
      approvedTeamCount: 2,
    });
    expect(discovered).toHaveProperty("organization", {
      id: organizationId,
      name: created.name,
      slug: created.slug,
      logo: created.logo,
    });
    expect(discovered).not.toHaveProperty("rules");
    const { organization } = getExploreCompetitionResponseSchema.parse(discovered);
    const rules = await app.request(
      `/v1/public/organizations/${organization.slug}/competitions/${competitionId}/rules`,
    );
    expect(rules.status).toBe(200);
    expect(await rules.json()).toMatchObject({ rules: { format: "league" } });
  });

  it("competitions: explore hides drafts from other actors", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-explore-organizer";
    const outsider = "actor-explore-outsider";
    const created = await createOrganizationCompetitionFixture(app, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        name: "Draft Org",
        competition: onboardingCompetition,
        gameAccount: null,
      }),
    });
    const body = created;

    const explore = await app.request("/v1/competitions/explore", {
      headers: serviceHeaders(outsider),
    });
    expect(await explore.json()).toMatchObject({ items: [], total: 0 });

    const hidden = await app.request(
      `/v1/competitions/explore/${body.competition.competition.id}`,
      { headers: serviceHeaders(outsider) },
    );
    expect(hidden.status).toBe(404);
    expect(await hidden.json()).toMatchObject({ code: "competitions.not_discoverable" });
  });

  it("competitions: stores ranking eligibility on the draft and keeps it when a later edit omits it", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-eligibility-organizer";
    const created = await createOrganizationCompetitionFixture(app, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        name: "Eligibility Org",
        competition: onboardingCompetition,
        gameAccount: null,
      }),
    });
    const body = created;
    expect(body.competition.rules.rankingEligibility).toBeNull();
    const path = `/v1/organizations/${body.organizationId}/competitions/${body.competition.competition.id}`;
    const rankingEligibility = { minimumMatches: 1, minimumTeamMinutesRatio: 0.25 };

    const saved = await app.request(path, {
      method: "PATCH",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        ...onboardingCompetition,
        rules: { ...LEAGUE_RULES, rankingEligibility },
      }),
    });
    const savedBody = await parseResponse(updateCompetitionDraftResponseSchema, saved);
    expect(savedBody.rules.rankingEligibility).toEqual(rankingEligibility);

    const kept = await app.request(path, {
      method: "PATCH",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        ...onboardingCompetition,
        name: "Liga con mínimos",
        rules: LEAGUE_RULES,
      }),
    });
    const keptBody = await parseResponse(updateCompetitionDraftResponseSchema, kept);
    expect(keptBody.rules.rankingEligibility).toEqual(rankingEligibility);

    const cleared = await app.request(path, {
      method: "PATCH",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        ...onboardingCompetition,
        rules: { ...LEAGUE_RULES, rankingEligibility: null },
      }),
    });
    const clearedBody = await parseResponse(updateCompetitionDraftResponseSchema, cleared);
    expect(clearedBody.rules.rankingEligibility).toBeNull();

    const read = await app.request(path, { headers: serviceHeaders(organizer) });
    const readBody = await parseResponse(getCompetitionDraftResponseSchema, read);
    expect(readBody.rules.rankingEligibility).toBeNull();
  });
  it.each([
    {
      status: 409,
      rejection: new InvitationInvalid({
        code: "organizations.invitation_invalid",
        message: "Another actor claimed the invitation first",
      }),
    },
    {
      status: 409,
      rejection: new InvitationExhausted({
        code: "organizations.invitation_exhausted",
        message: "Another actor took the last redemption",
      }),
    },
    {
      status: 400,
      rejection: new InvitationRevoked({
        code: "organizations.invitation_revoked",
        message: "Revoked after the inspection",
      }),
    },
    {
      status: 400,
      rejection: new InvitationExpired({
        code: "organizations.invitation_expired",
        message: "Expired after the inspection",
      }),
    },
  ])(
    "competitions: a claim rejected with $rejection.code grants no competition membership",
    async ({ status, rejection }) => {
      const { app, modules } = buildAppWithModules(stubFetch);
      const organizer = "actor-claim-rejected-organizer";
      const player = "actor-claim-rejected-player";
      const { organizationId, competition } = await createOrganizationCompetitionFixture(app, {
        method: "POST",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({
          name: "Liga Canje",
          competition: onboardingCompetition,
          gameAccount: null,
        }),
      });
      const invitation = await app.request(
        `/v1/organizations/${organizationId}/competitions/${competition.competition.id}/invitations`,
        {
          method: "POST",
          headers: serviceHeaders(organizer),
          body: JSON.stringify({ role: "player" }),
        },
      );
      const { token } = await parseResponse(createInvitationResponseSchema, invitation);
      // The token passes inspection, then loses the claim (race, revocation or expiry).
      vi.spyOn(modules.organizations.acceptInvitation, "execute").mockResolvedValueOnce(
        err(rejection),
      );

      const accepted = await app.request("/v1/competitions/invitations/accept", {
        method: "POST",
        headers: serviceHeaders(player),
        body: JSON.stringify({ token }),
      });

      expect(accepted.status).toBe(status);
      expect(await accepted.json()).toMatchObject({ code: rejection.code });
      const competitions = await parseResponse(
        listAccessibleCompetitionsResponseSchema,
        await app.request("/v1/competitions/mine", { headers: serviceHeaders(player) }),
      );
      expect(competitions.competitions).toEqual([]);
      const memberships = await parseResponse(
        listMyMembershipsResponseSchema,
        await app.request("/v1/organizations/mine", { headers: serviceHeaders(player) }),
      );
      expect(memberships.memberships).toEqual([]);
    },
  );

  it("competitions: returns aggregate counts, opt-in include=participants gated per competition, and opt-in cursor pagination on teams & participants (#406)", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-agg-organizer";
    const member = "actor-agg-member";
    const created = await createOrganizationCompetitionFixture(app, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        name: "Aggregate Org",
        competition: onboardingCompetition,
        gameAccount: null,
      }),
    });
    const { organizationId } = created;
    const competitionId = created.competition.competition.id;
    for (const [name, creationKey] of [
      ["Gamma FC", "agg-gamma"],
      ["Alpha FC", "agg-alpha"],
      ["Beta FC", "agg-beta"],
    ] as const) {
      const added = await app.request(
        `/v1/organizations/${organizationId}/competitions/${competitionId}/participants`,
        {
          method: "POST",
          headers: serviceHeaders(organizer),
          body: JSON.stringify({ kind: "new-team", name, creationKey }),
        },
      );
      expect(added.status).toBe(201);
    }

    // Without include: counts are returned, participantsByCompetition is omitted.
    const plainRes = await app.request(`/v1/organizations/${organizationId}/competitions`, {
      headers: serviceHeaders(organizer),
    });
    expect(plainRes.status).toBe(200);
    const plain = await parseResponse(listOrganizationCompetitionsResponseSchema, plainRes);
    expect(plain.organizationTeamsCount).toBe(3);
    expect(plain.competitions[0]).toMatchObject({
      id: competitionId,
      approvedTeamsCount: 3,
      pendingTeamsCount: 0,
    });
    expect(plain.participantsByCompetition).toBeUndefined();

    // With include=participants: organizer gets participantsByCompetition.
    const withParticipantsRes = await app.request(
      `/v1/organizations/${organizationId}/competitions?include=participants`,
      { headers: serviceHeaders(organizer) },
    );
    expect(withParticipantsRes.status).toBe(200);
    const withParticipants = await parseResponse(
      listOrganizationCompetitionsResponseSchema,
      withParticipantsRes,
    );
    expect(withParticipants.participantsByCompetition).toEqual([
      expect.objectContaining({
        competitionId,
        status: "ready",
        participants: expect.arrayContaining([
          expect.objectContaining({ status: "approved", competitionId }),
        ]),
      }),
    ]);
    const readyEntry = withParticipants.participantsByCompetition?.find(
      (item) => item.competitionId === competitionId && item.status === "ready",
    );
    expect(readyEntry && readyEntry.status === "ready" ? readyEntry.participants : []).toHaveLength(
      3,
    );

    // Org staff with an explicit deny on competitions.participants.read can list competitions
    // (200) while participantsByCompetition marks that competition forbidden without leaking rows.
    const invite = await app.request(`/v1/organizations/${organizationId}/invitations`, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({ role: "staff" }),
    });
    const { token } = await parseResponse(createInvitationResponseSchema, invite);
    await app.request("/v1/organizations/invitations/accept", {
      method: "POST",
      headers: serviceHeaders(member),
      body: JSON.stringify({ token }),
    });
    const denyParticipants = await app.request("/v1/authorization/grants", {
      method: "PUT",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        targetActorId: member,
        organizationId,
        competitionId,
        permission: "competitions.participants.read",
        effect: "deny",
        scopeType: "competition",
        scopeId: competitionId,
      }),
    });
    expect(denyParticipants.status).toBe(200);
    const memberRes = await app.request(
      `/v1/organizations/${organizationId}/competitions?include=participants`,
      { headers: serviceHeaders(member) },
    );
    expect(memberRes.status).toBe(200);
    const memberBody = await parseResponse(listOrganizationCompetitionsResponseSchema, memberRes);
    expect(memberBody.participantsByCompetition).toEqual([{ competitionId, status: "forbidden" }]);

    // Opt-in cursor pagination on teams (deterministic name ASC, id ASC) and legacy omission of nextCursor.
    const legacyTeams = await parseResponse(
      listOrganizationTeamsResponseSchema,
      await app.request(`/v1/organizations/${organizationId}/teams`, {
        headers: serviceHeaders(organizer),
      }),
    );
    expect(legacyTeams.teams.map((t) => t.name)).toEqual(["Alpha FC", "Beta FC", "Gamma FC"]);
    expect(legacyTeams.nextCursor).toBeUndefined();

    const teamsPage1 = await parseResponse(
      listOrganizationTeamsResponseSchema,
      await app.request(`/v1/organizations/${organizationId}/teams?limit=2`, {
        headers: serviceHeaders(organizer),
      }),
    );
    expect(teamsPage1.teams.map((t) => t.name)).toEqual(["Alpha FC", "Beta FC"]);
    expect(typeof teamsPage1.nextCursor).toBe("string");

    const teamsPage2 = await parseResponse(
      listOrganizationTeamsResponseSchema,
      await app.request(
        `/v1/organizations/${organizationId}/teams?limit=2&cursor=${encodeURIComponent(teamsPage1.nextCursor!)}`,
        { headers: serviceHeaders(organizer) },
      ),
    );
    expect(teamsPage2.teams.map((t) => t.name)).toEqual(["Gamma FC"]);
    expect(teamsPage2.nextCursor).toBeNull();

    expect(
      (
        await app.request(
          `/v1/organizations/${organizationId}/teams?limit=2&cursor=not-a-valid-cursor`,
          { headers: serviceHeaders(organizer) },
        )
      ).status,
    ).toBe(400);

    // Opt-in cursor pagination on competition participants.
    const participantsPage1 = await parseResponse(
      listCompetitionParticipantsResponseSchema,
      await app.request(
        `/v1/organizations/${organizationId}/competitions/${competitionId}/participants?limit=2`,
        { headers: serviceHeaders(organizer) },
      ),
    );
    expect(participantsPage1.participants).toHaveLength(2);
    expect(typeof participantsPage1.nextCursor).toBe("string");

    const participantsPage2 = await parseResponse(
      listCompetitionParticipantsResponseSchema,
      await app.request(
        `/v1/organizations/${organizationId}/competitions/${competitionId}/participants?limit=2&cursor=${encodeURIComponent(participantsPage1.nextCursor!)}`,
        { headers: serviceHeaders(organizer) },
      ),
    );
    expect(participantsPage2.participants).toHaveLength(1);
    expect(participantsPage2.nextCursor).toBeNull();
  });

  it("competitions: hides draft, published, missing and mismatched competition reads behind identical 404s while keeping internal diagnostics (#561)", async () => {
    const logEntries: CorrelationLogEntry[] = [];
    const { app, modules } = buildAppWithModules(stubFetch, logEntries);
    const ownerA = "actor-isolation-owner-a";
    const ownerB = "actor-isolation-owner-b";
    const staffB = "actor-isolation-staff-b";

    const orgA = await createOrganizationCompetitionFixture(app, {
      method: "POST",
      headers: serviceHeaders(ownerA),
      body: JSON.stringify({
        name: "Org A Isolation",
        competition: { ...onboardingCompetition, name: "Copa Org A" },
        gameAccount: null,
      }),
    });
    const orgB = await createOrganizationCompetitionFixture(app, {
      method: "POST",
      headers: serviceHeaders(ownerB),
      body: JSON.stringify({
        name: "Org B Isolation",
        competition: { ...onboardingCompetition, name: "Borrador Privado B" },
        gameAccount: null,
      }),
    });
    const draftBId = orgB.competition.competition.id;
    const draftAId = orgA.competition.competition.id;

    // Allow Org B to hold a second active competition so we test both draft and published states.
    await assignOrganizationPlanForTest(modules, {
      organizationId: asOrganizationId(orgB.organizationId),
      actorId: asActorId(ownerB),
    });
    const secondDraft = await app.request(`/v1/organizations/${orgB.organizationId}/competitions`, {
      method: "POST",
      headers: serviceHeaders(ownerB),
      body: JSON.stringify({ ...onboardingCompetition, name: "Liga Publicada B" }),
    });
    expect(secondDraft.status).toBe(201);
    const publishedBId = getCompetitionDraftResponseSchema.parse(await secondDraft.json())
      .competition.id;
    for (const [name, creationKey] of [
      ["Norte FC", "iso-norte"],
      ["Sur FC", "iso-sur"],
    ] as const) {
      const added = await app.request(
        `/v1/organizations/${orgB.organizationId}/competitions/${publishedBId}/participants`,
        {
          method: "POST",
          headers: serviceHeaders(ownerB),
          body: JSON.stringify({ kind: "new-team", name, creationKey }),
        },
      );
      expect(added.status).toBe(201);
    }
    const publishedRes = await app.request(
      `/v1/organizations/${orgB.organizationId}/competitions/${publishedBId}/publish`,
      { method: "POST", headers: serviceHeaders(ownerB) },
    );
    expect(publishedRes.status).toBe(200);

    // Unauthenticated reads still fail with 401 before reaching the route handler.
    const unauthenticated = await app.request(
      `/v1/organizations/${orgB.organizationId}/competitions/${draftBId}`,
    );
    expect(unauthenticated.status).toBe(401);

    const missingId = "00000000-0000-4000-8000-000000000999";
    const readHidden = async (
      actor: string,
      path: string,
      requestId: string,
    ): Promise<{ status: number; rawBody: unknown; requestId: string }> => {
      const res = await app.request(path, {
        headers: { ...serviceHeaders(actor), [REQUEST_ID_HEADER]: requestId },
      });
      const rawBody: unknown = await res.json();
      return { status: res.status, rawBody, requestId };
    };

    const reqDraft = "11111111-1111-4111-8111-111111111101";
    const reqPublished = "11111111-1111-4111-8111-111111111102";
    const reqMissing = "11111111-1111-4111-8111-111111111103";
    const reqMismatch = "11111111-1111-4111-8111-111111111104";
    const reqStaffDeny = "11111111-1111-4111-8111-111111111105";
    const reqParticipantsDraft = "11111111-1111-4111-8111-111111111106";
    const reqParticipantsMissing = "11111111-1111-4111-8111-111111111107";
    const reqParticipantsPublished = "11111111-1111-4111-8111-111111111108";
    const reqParticipantsMismatch = "11111111-1111-4111-8111-111111111109";
    const reqTeamMgmtDraft = "11111111-1111-4111-8111-111111111111";
    const reqTeamMgmtMissing = "11111111-1111-4111-8111-111111111112";
    const reqCandidatesDraft = "11111111-1111-4111-8111-111111111113";
    const reqCandidatesMissing = "11111111-1111-4111-8111-111111111114";

    const detailPath = (competitionId: string) =>
      `/v1/organizations/${orgB.organizationId}/competitions/${competitionId}`;
    const participantsPath = (competitionId: string) => `${detailPath(competitionId)}/participants`;
    const teamManagementPath = (competitionId: string) =>
      `${detailPath(competitionId)}/team-management`;
    const candidatesPath = (competitionId: string) =>
      `${detailPath(competitionId)}/entry-invitations/candidates?q=abc`;

    const detailRouteTemplate = "/v1/organizations/:organizationId/competitions/:competitionId";
    const participantsRouteTemplate =
      "/v1/organizations/:organizationId/competitions/:competitionId/participants";
    const teamManagementRouteTemplate =
      "/v1/organizations/:organizationId/competitions/:competitionId/team-management";
    const candidatesRouteTemplate =
      "/v1/organizations/:organizationId/competitions/:competitionId/entry-invitations/candidates";

    const hiddenOutcomes = [
      {
        outcome: await readHidden(ownerA, detailPath(draftBId), reqDraft),
        expectedLog: { permission: "competitions.read", reason: "no-assignment" },
        routeTemplate: detailRouteTemplate,
        rawIds: [orgB.organizationId, draftBId],
      },
      {
        outcome: await readHidden(ownerA, detailPath(publishedBId), reqPublished),
        expectedLog: { permission: "competitions.read", reason: "no-assignment" },
        routeTemplate: detailRouteTemplate,
        rawIds: [orgB.organizationId, publishedBId],
      },
      {
        outcome: await readHidden(ownerA, detailPath(missingId), reqMissing),
        expectedLog: { permission: "competitions.read", reason: "scope-not-found" },
        routeTemplate: detailRouteTemplate,
        rawIds: [orgB.organizationId, missingId],
      },
      {
        outcome: await readHidden(ownerA, detailPath(draftAId), reqMismatch),
        expectedLog: { permission: "competitions.read", reason: "scope-not-found" },
        routeTemplate: detailRouteTemplate,
        rawIds: [orgB.organizationId, draftAId],
      },
      {
        outcome: await readHidden(ownerA, participantsPath(draftBId), reqParticipantsDraft),
        expectedLog: {
          permission: "competitions.participants.read",
          reason: "no-assignment",
          visibilityReason: "no-assignment",
        },
        routeTemplate: participantsRouteTemplate,
        rawIds: [orgB.organizationId, draftBId],
      },
      {
        outcome: await readHidden(ownerA, participantsPath(publishedBId), reqParticipantsPublished),
        expectedLog: {
          permission: "competitions.participants.read",
          reason: "no-assignment",
          visibilityReason: "no-assignment",
        },
        routeTemplate: participantsRouteTemplate,
        rawIds: [orgB.organizationId, publishedBId],
      },
      {
        outcome: await readHidden(ownerA, participantsPath(missingId), reqParticipantsMissing),
        expectedLog: {
          permission: "competitions.participants.read",
          reason: "scope-not-found",
        },
        routeTemplate: participantsRouteTemplate,
        rawIds: [orgB.organizationId, missingId],
      },
      {
        outcome: await readHidden(ownerA, participantsPath(draftAId), reqParticipantsMismatch),
        expectedLog: {
          permission: "competitions.participants.read",
          reason: "scope-not-found",
        },
        routeTemplate: participantsRouteTemplate,
        rawIds: [orgB.organizationId, draftAId],
      },
      {
        outcome: await readHidden(ownerA, teamManagementPath(draftBId), reqTeamMgmtDraft),
        expectedLog: {
          permission: "competitions.participants.read",
          reason: "no-assignment",
          visibilityReason: "no-assignment",
        },
        routeTemplate: teamManagementRouteTemplate,
        rawIds: [orgB.organizationId, draftBId],
      },
      {
        outcome: await readHidden(ownerA, teamManagementPath(missingId), reqTeamMgmtMissing),
        expectedLog: {
          permission: "competitions.participants.read",
          reason: "scope-not-found",
        },
        routeTemplate: teamManagementRouteTemplate,
        rawIds: [orgB.organizationId, missingId],
      },
      {
        outcome: await readHidden(ownerA, candidatesPath(draftBId), reqCandidatesDraft),
        expectedLog: {
          permission: "competitions.invitations.manage",
          reason: "no-assignment",
          visibilityReason: "no-assignment",
        },
        routeTemplate: candidatesRouteTemplate,
        rawIds: [orgB.organizationId, draftBId],
      },
      {
        outcome: await readHidden(ownerA, candidatesPath(missingId), reqCandidatesMissing),
        expectedLog: {
          permission: "competitions.invitations.manage",
          reason: "scope-not-found",
        },
        routeTemplate: candidatesRouteTemplate,
        rawIds: [orgB.organizationId, missingId],
      },
    ] as const;

    const hiddenReasonFor = (requestId: string) =>
      logEntries.find(
        (entry) => entry.event === "competitions.read.hidden" && entry.requestId === requestId,
      );

    // Assert exact raw JSON shape (no schema stripping) and all correlated log events free of raw IDs.
    for (const { outcome, expectedLog, routeTemplate, rawIds } of hiddenOutcomes) {
      expect(outcome.status).toBe(404);
      expect(outcome.rawBody).toEqual({
        code: "competitions.not_found",
        messageKey: "errors.competitions.not_found",
        requestId: outcome.requestId,
      });
      expect(hiddenReasonFor(outcome.requestId)).toEqual({
        event: "competitions.read.hidden",
        requestId: outcome.requestId,
        ...expectedLog,
      });
      const requestLogs = logEntries.filter((entry) => entry.requestId === outcome.requestId);
      expect(requestLogs).toContainEqual(
        expect.objectContaining({
          event: "http.request.completed",
          requestId: outcome.requestId,
          path: routeTemplate,
          route: routeTemplate,
          status: 404,
        }),
      );
      const serializedLogs = JSON.stringify(requestLogs);
      for (const rawId of rawIds) {
        expect(serializedLogs).not.toContain(rawId);
      }
    }

    // Staff can read authorized competitions; an explicit competition deny hides only that one.
    const staffInvite = await app.request(`/v1/organizations/${orgB.organizationId}/invitations`, {
      method: "POST",
      headers: serviceHeaders(ownerB),
      body: JSON.stringify({ role: "staff" }),
    });
    const { token: staffToken } = await parseResponse(createInvitationResponseSchema, staffInvite);
    expect(
      (
        await app.request("/v1/organizations/invitations/accept", {
          method: "POST",
          headers: serviceHeaders(staffB),
          body: JSON.stringify({ token: staffToken }),
        })
      ).status,
    ).toBe(200);

    expect(
      (await app.request(detailPath(draftBId), { headers: serviceHeaders(staffB) })).status,
    ).toBe(200);
    expect(
      (await app.request(participantsPath(publishedBId), { headers: serviceHeaders(staffB) }))
        .status,
    ).toBe(200);

    expect(
      (
        await app.request("/v1/authorization/grants", {
          method: "PUT",
          headers: serviceHeaders(ownerB),
          body: JSON.stringify({
            targetActorId: staffB,
            organizationId: orgB.organizationId,
            competitionId: draftBId,
            permission: "competitions.read",
            effect: "deny",
            scopeType: "competition",
            scopeId: draftBId,
          }),
        })
      ).status,
    ).toBe(200);

    const deniedStaff = await readHidden(staffB, detailPath(draftBId), reqStaffDeny);
    expect(deniedStaff.status).toBe(404);
    expect(deniedStaff.rawBody).toEqual({
      code: "competitions.not_found",
      messageKey: "errors.competitions.not_found",
      requestId: reqStaffDeny,
    });
    expect(hiddenReasonFor(reqStaffDeny)).toEqual({
      event: "competitions.read.hidden",
      requestId: reqStaffDeny,
      permission: "competitions.read",
      reason: "denied",
    });

    // A member with only an explicit participants.read allow grant (no competitions.read) still
    // reads participants with 200 while detail GET stays hidden behind 404.
    const memberB = "actor-isolation-member-b";
    const memberInvite = await app.request(`/v1/organizations/${orgB.organizationId}/invitations`, {
      method: "POST",
      headers: serviceHeaders(ownerB),
      body: JSON.stringify({ role: "member" }),
    });
    const { token: memberToken } = await parseResponse(
      createInvitationResponseSchema,
      memberInvite,
    );
    expect(
      (
        await app.request("/v1/organizations/invitations/accept", {
          method: "POST",
          headers: serviceHeaders(memberB),
          body: JSON.stringify({ token: memberToken }),
        })
      ).status,
    ).toBe(200);
    expect(
      (await app.request(participantsPath(draftBId), { headers: serviceHeaders(memberB) })).status,
    ).toBe(404);
    expect(
      (
        await app.request("/v1/authorization/grants", {
          method: "PUT",
          headers: serviceHeaders(ownerB),
          body: JSON.stringify({
            targetActorId: memberB,
            organizationId: orgB.organizationId,
            competitionId: draftBId,
            permission: "competitions.participants.read",
            effect: "allow",
            scopeType: "competition",
            scopeId: draftBId,
          }),
        })
      ).status,
    ).toBe(200);
    expect(
      (await app.request(participantsPath(draftBId), { headers: serviceHeaders(memberB) })).status,
    ).toBe(200);
    expect(
      (await app.request(detailPath(draftBId), { headers: serviceHeaders(memberB) })).status,
    ).toBe(404);

    // Explicit participants.read deny with no competitions.read assignment returns concealed 404
    // while preserving both the original denial and the visibility reason in correlated logs.
    expect(
      (
        await app.request("/v1/authorization/grants", {
          method: "PUT",
          headers: serviceHeaders(ownerB),
          body: JSON.stringify({
            targetActorId: memberB,
            organizationId: orgB.organizationId,
            competitionId: draftBId,
            permission: "competitions.participants.read",
            effect: "deny",
            scopeType: "competition",
            scopeId: draftBId,
          }),
        })
      ).status,
    ).toBe(200);
    const reqMemberParticipantsDeny = "11111111-1111-4111-8111-111111111110";
    const deniedMemberParticipants = await readHidden(
      memberB,
      participantsPath(draftBId),
      reqMemberParticipantsDeny,
    );
    expect(deniedMemberParticipants.status).toBe(404);
    expect(deniedMemberParticipants.rawBody).toEqual({
      code: "competitions.not_found",
      messageKey: "errors.competitions.not_found",
      requestId: reqMemberParticipantsDeny,
    });
    expect(hiddenReasonFor(reqMemberParticipantsDeny)).toEqual({
      event: "competitions.read.hidden",
      requestId: reqMemberParticipantsDeny,
      permission: "competitions.participants.read",
      reason: "denied",
      visibilityReason: "no-assignment",
    });

    // Staff who can still read a competition but lose participants.read receive 403 on participants.
    expect(
      (
        await app.request("/v1/authorization/grants", {
          method: "PUT",
          headers: serviceHeaders(ownerB),
          body: JSON.stringify({
            targetActorId: staffB,
            organizationId: orgB.organizationId,
            competitionId: publishedBId,
            permission: "competitions.participants.read",
            effect: "deny",
            scopeType: "competition",
            scopeId: publishedBId,
          }),
        })
      ).status,
    ).toBe(200);
    expect(
      (await app.request(detailPath(publishedBId), { headers: serviceHeaders(staffB) })).status,
    ).toBe(200);
    const staffDeniedParticipants = await app.request(participantsPath(publishedBId), {
      headers: serviceHeaders(staffB),
    });
    expect(staffDeniedParticipants.status).toBe(403);
    expect(await staffDeniedParticipants.json()).toMatchObject({
      code: "authorization.forbidden",
      messageKey: "errors.authorization.forbidden",
    });

    // The same competition-visible staff without participants.read / invitations.manage still gets
    // 403 on team-management and entry-invitations/candidates, while the owner gets 200 on both.
    const staffDeniedTeamMgmt = await app.request(teamManagementPath(publishedBId), {
      headers: serviceHeaders(staffB),
    });
    expect(staffDeniedTeamMgmt.status).toBe(403);
    expect(await staffDeniedTeamMgmt.json()).toMatchObject({
      code: "authorization.forbidden",
      messageKey: "errors.authorization.forbidden",
    });
    expect(
      (
        await app.request("/v1/authorization/grants", {
          method: "PUT",
          headers: serviceHeaders(ownerB),
          body: JSON.stringify({
            targetActorId: staffB,
            organizationId: orgB.organizationId,
            competitionId: publishedBId,
            permission: "competitions.invitations.manage",
            effect: "deny",
            scopeType: "competition",
            scopeId: publishedBId,
          }),
        })
      ).status,
    ).toBe(200);
    const staffDeniedCandidates = await app.request(candidatesPath(publishedBId), {
      headers: serviceHeaders(staffB),
    });
    expect(staffDeniedCandidates.status).toBe(403);
    expect(await staffDeniedCandidates.json()).toMatchObject({
      code: "authorization.forbidden",
      messageKey: "errors.authorization.forbidden",
    });
    expect(
      (await app.request(teamManagementPath(draftBId), { headers: serviceHeaders(ownerB) })).status,
    ).toBe(200);
    expect(
      (await app.request(candidatesPath(draftBId), { headers: serviceHeaders(ownerB) })).status,
    ).toBe(200);

    // Cross-organization write attempts are still denied and the owner's draft stays intact.
    expect(
      (
        await app.request(
          `/v1/organizations/${orgB.organizationId}/competitions/${draftBId}/pause`,
          { method: "POST", headers: serviceHeaders(ownerA) },
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await app.request(`/v1/organizations/${orgB.organizationId}/competitions/${draftBId}`, {
          method: "PATCH",
          headers: serviceHeaders(ownerA),
          body: JSON.stringify({
            ...onboardingCompetition,
            name: "Alterada",
            rules: LEAGUE_RULES,
          }),
        })
      ).status,
    ).toBe(403);

    const ownerReread = await app.request(
      `/v1/organizations/${orgB.organizationId}/competitions/${draftBId}`,
      { headers: serviceHeaders(ownerB) },
    );
    expect(ownerReread.status).toBe(200);
    expect(
      getCompetitionDraftResponseSchema.parse(await ownerReread.json()).competition,
    ).toMatchObject({ id: draftBId, name: "Borrador Privado B", status: "draft" });

    // Public portal access to the published competition stays open, while the private draft stays 404.
    expect(
      (
        await app.request(
          `/v1/public/organizations/${orgB.slug}/competitions/${publishedBId}/rules`,
        )
      ).status,
    ).toBe(200);
    expect(
      (await app.request(`/v1/public/organizations/${orgB.slug}/competitions/${draftBId}/rules`))
        .status,
    ).toBe(404);
  });
});
