import type { Browser, WebApp } from "@e2e-dev/web";
import type { Screen } from "@e2e-dev/core";
import { expect, secrets } from "e2e";
import assert from "node:assert/strict";
import { randomUUID, randomInt } from "node:crypto";
import { DEFAULT_GAME_EDITION, type CompetitionMatchRulesDto } from "@futrob/api-contracts";
import { createFutrobClient } from "@futrob/sdk";
import { DemoEaWorld } from "../../apps/api/scripts/seed-demo/fake-ea.ts";
import { denied, register, fixtureSession, verifyMail } from "./session.ts";

const gameEdition = DEFAULT_GAME_EDITION;
const platform = "playstation";
const ea = { providerKey: "ea-clubs", platform: "common-gen5", gameEdition } as const;

export async function league(
  resolutionMode: CompetitionMatchRulesDto["resolutionMode"],
  { app, browser, screen }: { app: WebApp; browser: Browser; screen: Screen },
) {
  const run = randomUUID().slice(0, 8);
  const owner = await register("Organizador E2E");
  await verifyMail(owner);
  const org = await owner.client.identity.completeOrganizationOnboarding({
    name: "Copa " + run,
    timeZone: "UTC",
  });
  await owner.checkTransports();
  const orgId = org.organizationId;
  // Setup uses the CLI transport. The web BFF lists teams but doesn't expose POST /teams.
  const { actorId } = await owner.session();
  assert.ok(actorId);
  const admin = createFutrobClient({
    baseUrl: "http://localhost:8787/v1",
    getAccessToken: () => process.env.FUTROB_INTERNAL_JOB_SECRET,
    getExtraHeaders: () => ({ "X-Futrob-Actor-Id": actorId }),
  });
  assert.equal(org.role, "organizer");
  const draft = {
    name: "Liga " + run,
    gameEdition,
    platform,
    region: "america",
    timeZone: "UTC",
    format: "league",
  } as const;
  const { competition } = await admin.competitions.createDraft(orgId, draft);
  const id = competition.id;
  const ref = { organizationSlug: org.slug, competitionKey: id };
  const portal = createFutrobClient({ baseUrl: "http://localhost:8787/v1" }).publicPortal;
  await denied(portal.getCalendar(ref), [404]);
  const regularStage = {
    officialMatchesPerEncounter: 2,
    resolutionMode,
    winPoints: 3,
    drawPoints: 1,
    lossPoints: 0,
    allowRescheduling: true,
    maxReschedulesPerTeam: 3,
    minimumRescheduleNoticeHours: 24,
    rescheduleProposalExpiryHours: 12,
    rescheduleRequiresOpponentApproval: true,
    rescheduleRequiresOrganizerApproval: false,
  } as const;
  await admin.competitions.updateDraft(orgId, id, {
    ...draft,
    rules: { regularStage, knockoutStage: null, maxRosterSize: 12 },
  });
  const rules = await admin.competitions.getDraft(orgId, id);
  assert.equal(rules.rules.regularStage?.resolutionMode, resolutionMode);
  await denied(admin.competitions.publish(orgId, id), [400, 409, 422]);

  const password = process.env.FUTROB_E2E_STAFF_PASSWORD;
  assert.ok(password);
  const staff = await register("Staff E2E", password);
  const outsider = await register("Otra organización");
  await verifyMail(outsider);
  const invite = await admin.organizations.createCompetitionInvitation(orgId, id, {
    role: "staff",
    email: staff.email,
  });
  const invitation = { token: invite.token };
  await denied(staff.client.identity.inspectCompetitionInvitation(invitation), [400, 409]);
  await app.open("/login");
  await expect(screen.getByRole("region", "Notificaciones")).toBeAttached();
  await expect(screen.getByRole("button", "Iniciar sesión")).toBeEnabled();
  await screen.getByLabel("Correo electrónico").fill(staff.email);
  await screen.getByLabel("Contraseña").fill(secrets.get("signupPassword"));
  await screen.getByRole("button", "Iniciar sesión").tap();
  await screen.getByRole("button", /Usar una invitación/).tap();
  await screen.getByLabel("Código de invitación").fill(invite.token);
  await screen.getByRole("button", "Reenviar enlace").tap();
  await expect(screen.getByText(/Te enviamos otro enlace/)).toBeVisible();
  await verifyMail(staff, 2);
  await denied(
    outsider.client.identity.inspectCompetitionInvitation({ token: invite.token }),
    [400, 409],
  );
  const info = await staff.client.identity.inspectCompetitionInvitation(invitation);
  assert.equal(info.competitionId, id);
  await denied(
    outsider.client.identity.completeInvitationOnboarding(invitation),
    [400, 403, 404, 409, 422],
  );
  await screen.getByRole("button", "Revisar invitación").tap();
  await screen.getByRole("button", "Omitir por ahora").tap();
  await screen.getByRole("button", "Aceptar invitación").tap();
  await expect(browser).toHaveURL("/orgs/" + orgId + "/competitions/" + id);
  const accepted = await staff.client.identity.getOnboardingStatus();
  assert.equal(accepted.path, "invitation");
  assert.equal(accepted.completed, true);
  // Keep the staff SDK session for the later grant test. The browser becomes a spectator.
  assert.equal(
    await browser.evaluate(async () => {
      const result = await fetch("/api/auth/sign-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      return result.ok && (await (await fetch("/api/auth/get-session")).json()) === null;
    }),
    true,
  );
  await outsider.client.identity.completeOrganizationOnboarding({
    name: "Otra " + run,
    timeZone: "UTC",
  });
  await denied(outsider.client.competitions.getDraft(orgId, id), [403, 404]);

  const world = new DemoEaWorld();
  const base = randomInt(100000, 900000);
  async function enroll(index: number) {
    const gamertag = "P" + index + run;
    const captain = await fixtureSession("Capitán " + index);
    const player = await captain.client.identity.completePlayerOnboarding({
      gameAccount: { identifier: gamertag, platform, gameEdition },
    });
    assert.ok(player.gameAccount);
    const name = "Club " + index + " " + run;
    const team = await admin.teams.createTeam(orgId, { name });
    const entry = await admin.competitions.registerTeamEntry(orgId, id, { teamId: team.id });
    await admin.competitions.approveTeamEntry(orgId, id, entry.id);
    await admin.teams.addToRoster(orgId, id, team.id, {
      playerProfileId: player.profile.id,
      gameAccountId: player.gameAccount.id,
      role: "captain",
    });
    const club = world.addClub({
      number: base + index,
      name,
      squad: [{ gamertag, position: "forward" }],
    });
    await admin.teams.connectExternalClub(orgId, id, team.id, {
      ...ea,
      externalClubId: club.clubId,
      externalClubName: name,
    });
    return { id: team.id, name, clubId: club.clubId, client: captain.client };
  }
  const teams = [await enroll(1), await enroll(2)];
  await admin.competitions.openRegistration(orgId, id);
  await denied(portal.getCalendar(ref), [404]);
  await admin.competitions.closeRegistration(orgId, id);
  await admin.competitions.publish(orgId, id);
  const kickoff = new Date();
  kickoff.setUTCHours(kickoff.getUTCHours() - 3, 0, 0, 0);
  const params = {
    generationVersion: 1,
    startsAt: kickoff.toISOString(),
    roundIntervalDays: 7,
    homeAndAway: false,
    seed: teams.map((t) => t.id),
  };
  const preview = await admin.encounters.previewFixture(orgId, id, params);
  assert.equal(preview.teams.length, 2);
  assert.equal((await admin.encounters.getCurrentFixture(orgId, id)).fixture, null);
  const plan = await admin.encounters.generateFixture(orgId, id, params);
  const rounds = plan.stages.flatMap((s) => s.rounds);
  assert.equal(rounds.length, 1);
  assert.equal(rounds[0].encounters.length, 1);
  const match = rounds[0].encounters[0];
  assert.equal(match.officialMatchCount, 2);
  assert.ok(match.home.kind === "team" && match.away.kind === "team");
  const homeId = match.home.teamId;
  const [home, away] = teams[0].id === homeId ? teams : [teams[1], teams[0]];
  assert.equal(away.id, match.away.teamId);
  const encounter = match.id;
  for (const team of teams) {
    const linked = await admin.teams.getExternalClub(orgId, id, team.id);
    assert.equal(linked?.externalClubId, team.clubId);
    const list = await team.client.encounters.listByCompetition(orgId, id);
    assert.equal(list.encounters[0].encounterId, encounter);
  }
  await denied(outsider.client.results.listEncounterCandidates(encounter), [403, 404]);
  // Joining as a player must not confer the captain’s permissions.
  const roster = await admin.teams.rosterInvitations.create(orgId, id, teams[0].id, {
    role: "player",
  });
  const member = await outsider.client.teams.rosterInvitations.accept({ token: roster.token });
  assert.equal(member.teamId, teams[0].id);

  await denied(outsider.client.results.listEncounterCandidates(encounter), [403, 404]);
  return { admin, staff, home, away, world, orgId, id, encounter, portal, ref, base, kickoff };
}
