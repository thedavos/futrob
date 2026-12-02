import { createOrganizationCompetitionFixture } from "@/http/organization-competition.fixture.ts";
import { describe, expect, it, vi } from "vite-plus/test";
import {
  addCompetitionParticipantResponseSchema,
  createInvitationResponseSchema,
  getCompetitionDraftResponseSchema,
  listAccessibleCompetitionsResponseSchema,
  listMyMembershipsResponseSchema,
  updateCompetitionDraftResponseSchema,
} from "@futrob/api-contracts";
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
    const createPath = `/api/v1/organizations/${organizationId}/competitions`;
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
    const base = `/api/v1/organizations/${body.organizationId}/competitions/${body.competition.competition.id}`;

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

    const explore = await app.request("/api/v1/competitions/explore?status=registration", {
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
    const applyPath = `/api/v1/competitions/explore/${competitionId}/application`;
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

    const applicantCompetitions = await app.request("/api/v1/competitions/mine", {
      headers: serviceHeaders(applicant),
    });
    expect(await applicantCompetitions.json()).toMatchObject({
      competitions: [{ competition: { id: competitionId }, role: "captain" }],
    });

    const outsiderCompetitions = await app.request("/api/v1/competitions/mine", {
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
    const base = `/api/v1/organizations/${created.organizationId}/competitions/${competitionId}`;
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
      const page = await app.request("/api/v1/competitions/explore?status=registration", {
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

    const direct = await app.request(`/api/v1/competitions/explore/${competitionId}`, {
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
                await app.request(`/api/v1/organizations/${organizationId}/competitions`, {
                  method: "POST",
                  headers: serviceHeaders(organizer),
                  body: JSON.stringify({ ...onboardingCompetition, name }),
                })
              ).json()) as { competition: { id: string } }
            ).competition.id;
      const base = `/api/v1/organizations/${organizationId}/competitions/${id}`;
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
    const draft = await app.request(`/api/v1/organizations/${organizationId}/competitions`, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({ ...onboardingCompetition, name: "Borrador" }),
    });
    expect(draft.status).toBe(201);
    const path = "/api/v1/internal/competitions/explore/open";
    const service = { Authorization: `Bearer ${INTERNAL_JOB_SECRET}` };

    expect((await app.request(path)).status).toBe(401);

    const open = await app.request(`${path}?status=draft`, { headers: service });
    expect(open.status).toBe(200);
    const body = (await open.json()) as {
      items: { competition: { name: string; status: string; exploreListing: string } }[];
    };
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
      `/api/v1/organizations/${organizationId}/competitions/${competitionId}`,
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
        `/api/v1/organizations/${organizationId}/competitions/${competitionId}/participants`,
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

    const teams = await app.request(`/api/v1/organizations/${organizationId}/teams`, {
      headers: serviceHeaders(organizer),
    });
    expect(await teams.json()).toMatchObject({ teams: [{ name: "Alpha" }, { name: "Beta" }] });
    const forbidden = await app.request(
      `/api/v1/organizations/${organizationId}/competitions/${competitionId}/participants`,
      { headers: serviceHeaders(outsider) },
    );
    expect(forbidden.status).toBe(403);

    const published = await app.request(
      `/api/v1/organizations/${organizationId}/competitions/${competitionId}/publish`,
      { method: "POST", headers: serviceHeaders(organizer) },
    );
    expect(published.status).toBe(200);
    expect(await published.json()).toMatchObject({ competition: { status: "published" } });

    const removeAfterPublish = await app.request(
      `/api/v1/organizations/${organizationId}/competitions/${competitionId}/participants/${participantIds[0]}`,
      { method: "DELETE", headers: serviceHeaders(organizer) },
    );
    expect(removeAfterPublish.status).toBe(409);
    expect(await removeAfterPublish.json()).toMatchObject({ code: "competitions.not_editable" });

    const outsiderExplore = await app.request("/api/v1/competitions/explore", {
      headers: serviceHeaders(outsider),
    });
    expect(outsiderExplore.status).toBe(200);
    expect(await outsiderExplore.json()).toMatchObject({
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

    const filteredEmpty = await app.request("/api/v1/competitions/explore?q=inexistente", {
      headers: serviceHeaders(outsider),
    });
    expect(await filteredEmpty.json()).toMatchObject({ items: [], total: 0, nextCursor: null });

    const detail = await app.request(`/api/v1/competitions/explore/${competitionId}`, {
      headers: serviceHeaders(outsider),
    });
    expect(detail.status).toBe(200);
    expect(await detail.json()).toMatchObject({
      competition: { id: competitionId },
      approvedTeamCount: 2,
    });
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

    const explore = await app.request("/api/v1/competitions/explore", {
      headers: serviceHeaders(outsider),
    });
    expect(await explore.json()).toMatchObject({ items: [], total: 0 });

    const hidden = await app.request(
      `/api/v1/competitions/explore/${body.competition.competition.id}`,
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
    const path = `/api/v1/organizations/${body.organizationId}/competitions/${body.competition.competition.id}`;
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
        `/api/v1/organizations/${organizationId}/competitions/${competition.competition.id}/invitations`,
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

      const accepted = await app.request("/api/v1/competitions/invitations/accept", {
        method: "POST",
        headers: serviceHeaders(player),
        body: JSON.stringify({ token }),
      });

      expect(accepted.status).toBe(status);
      expect(await accepted.json()).toMatchObject({ code: rejection.code });
      const competitions = await parseResponse(
        listAccessibleCompetitionsResponseSchema,
        await app.request("/api/v1/competitions/mine", { headers: serviceHeaders(player) }),
      );
      expect(competitions.competitions).toEqual([]);
      const memberships = await parseResponse(
        listMyMembershipsResponseSchema,
        await app.request("/api/v1/organizations/mine", { headers: serviceHeaders(player) }),
      );
      expect(memberships.memberships).toEqual([]);
    },
  );
});
