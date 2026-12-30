import { describe, expect, it } from "vite-plus/test";
import { unwrapErr } from "@futrob/test-support";
import {
  asActorId,
  asCompetitionId,
  asOrganizationId,
  asTeamId,
  type GamePlatform,
} from "@futrob/shared-kernel";
import type { PlayerProfile } from "../../domain/entities/player-profile.ts";
import { TEAM_PERMISSION } from "../../domain/policies/team-permissions.ts";
import { ROSTER_INVITATION_STATUS } from "../../domain/entities/roster-invitation.ts";
import {
  RosterInvitationExpired,
  RosterInvitationForbidden,
  RosterInvitationInvalid,
  RosterInvitationNotFound,
  RosterInviteeAmbiguous,
  RosterInviteeNotFound,
} from "../../domain/errors/roster-invitation.errors.ts";
import { EnsurePlayerProfileUseCase } from "../ensure-player-profile/ensure-player-profile.use-case.ts";
import { createRosterInvitationTestHarness } from "../roster-invitation-test-harness.ts";
import { CreateRosterInvitationUseCase } from "../create-roster-invitation/create-roster-invitation.use-case.ts";
import { RespondToRosterInvitationUseCase } from "./respond-to-roster-invitation.use-case.ts";
import {
  Teams,
  Rosters,
  RosterStates,
  Capacity,
  Profiles,
  Accounts,
  SerialRosterMutations,
} from "../team-repositories.test-helper.ts";

function buildHarness(options?: { maxSize?: number }) {
  const harness = createRosterInvitationTestHarness();
  const teams = new Teams();
  const rosters = new Rosters();
  const rosterStates = new RosterStates();
  const capacity = new Capacity(options?.maxSize ?? 11);
  const profiles = new Profiles();
  const accounts = new Accounts();
  const mutations = new SerialRosterMutations();
  const shared = { clock: harness.clock, ids: harness.ids };
  /** `${actorId}:${permission}` pairs the fake authorization refuses; everything else is allowed. */
  const denied = new Set<string>();
  const authorization: import("@futrob/shared-kernel").AuthorizationPort = {
    decide: async (request) => {
      const allowed = !denied.has(`${request.actorId}:${request.permission}`);
      return { ...request, allowed, reason: allowed ? "allowed" : "denied" };
    },
    getEffectiveAccess: async (input) => ({ ...input, roles: [], permissions: [] }),
  };
  const ensurePlayerProfile = new EnsurePlayerProfileUseCase({ profiles, ...shared });
  const createInvitation = new CreateRosterInvitationUseCase({
    teams,
    invitations: harness.invitations,
    profiles,
    accounts,
    tokens: harness.tokens,
    authorization,
    entryGate: { canMutateRoster: async () => true },
    competitionPlatforms: { findPlatform: async () => "playstation" },
    ...shared,
  });
  const respond = new RespondToRosterInvitationUseCase({
    teams,
    rosters,
    rosterStates,
    capacity,
    entryGate: { canMutateRoster: async () => true },
    invitations: harness.invitations,
    accounts,
    ensurePlayerProfile,
    mutations,
    authorization,
    ...shared,
  });

  return {
    ...harness,
    teams,
    rosters,
    rosterStates,
    profiles,
    accounts,
    denied,
    createInvitation,
    respond,
  };
}

type Harness = ReturnType<typeof buildHarness>;

function seedTeam(ctx: Harness) {
  const orgId = asOrganizationId("org-1");
  const teamId = asTeamId("team-1");
  ctx.teams.rows.push({
    id: teamId,
    organizationId: orgId,
    name: "Sirius FC",
    createdAt: ctx.clock.now(),
    createdByActorId: asActorId("captain-1"),
    creationKey: null,
  });
  return { orgId, teamId, competitionId: asCompetitionId("comp-1") };
}

function seedPlayerAccount(
  ctx: Harness,
  actor: string,
  identifier: string,
  platform: GamePlatform = "playstation",
) {
  const actorId = asActorId(actor);
  const profile: PlayerProfile = {
    id: `profile-${actor}`,
    actorId,
    createdAt: ctx.clock.now(),
  };
  ctx.profiles.rows.push(profile);
  ctx.accounts.rows.push({
    id: `account-${actor}`,
    playerProfileId: profile.id,
    identifier,
    normalizedIdentifier: identifier.toLocaleLowerCase("en-US"),
    providerExternalPlayerId: null,
    platform,
    gameEdition: "FC26",
    createdAt: ctx.clock.now(),
  });
  return actorId;
}

async function seedDirectedInvitation(
  ctx: Harness,
  options?: { expiresInMs?: number; role?: "player" | "captain" | "vice_captain" },
) {
  const { orgId, teamId, competitionId } = seedTeam(ctx);
  const captain = seedPlayerAccount(ctx, "captain-1", "CapiAlex");
  const invitee = seedPlayerAccount(ctx, "player-1", "davos282");
  const created = await ctx.createInvitation.execute({
    organizationId: orgId,
    competitionId,
    teamId,
    invitedByActorId: captain,
    invitedByDisplayName: "Alex Rojas",
    inviteeIdentifier: "Davos282",
    message: "Nos gustaría contar contigo en el equipo",
    expiresInMs: options?.expiresInMs,
    role: options?.role,
  });
  if (!created.isOk()) throw created.error;
  return {
    orgId,
    teamId,
    competitionId,
    captain,
    invitee,
    invitationId: created.value.invitationId,
  };
}

describe("CreateRosterInvitationUseCase directed invitations", () => {
  it("resolves the invitee by game identifier and snapshots the inviter identity", async () => {
    const ctx = buildHarness();
    const { invitationId, invitee } = await seedDirectedInvitation(ctx);

    const stored = await ctx.invitations.findById(invitationId);
    expect(stored?.inviteeActorId).toBe(invitee);
    expect(stored?.inviteeIdentifier).toBe("Davos282");
    expect(stored?.invitedByDisplayName).toBe("Alex Rojas");
    expect(stored?.invitedByGamertag).toBe("CapiAlex");
    expect(stored?.message).toBe("Nos gustaría contar contigo en el equipo");
    expect(stored?.redeemPolicy).toBe("single");
  });

  it("rejects an invitee identifier that matches no registered account", async () => {
    const ctx = buildHarness();
    const { orgId, teamId, competitionId } = seedTeam(ctx);
    const captain = seedPlayerAccount(ctx, "captain-1", "CapiAlex");

    const created = await ctx.createInvitation.execute({
      organizationId: orgId,
      competitionId,
      teamId,
      invitedByActorId: captain,
      inviteeIdentifier: "ghost-player",
    });

    expect(RosterInviteeNotFound.is(unwrapErr(created))).toBe(true);
  });

  it("picks the player on the competition's platform when the identifier is repeated", async () => {
    const ctx = buildHarness();
    const { orgId, teamId, competitionId } = seedTeam(ctx);
    const captain = seedPlayerAccount(ctx, "captain-1", "CapiAlex");
    seedPlayerAccount(ctx, "older-xbox", "Leo10", "xbox");
    const invitee = seedPlayerAccount(ctx, "newer-playstation", "leo10");

    const created = await ctx.createInvitation.execute({
      organizationId: orgId,
      competitionId,
      teamId,
      invitedByActorId: captain,
      inviteeIdentifier: "Leo10",
    });

    if (!created.isOk()) throw created.error;
    const stored = await ctx.invitations.findById(created.value.invitationId);
    expect(stored?.inviteeActorId).toBe(invitee);
  });

  it.each([
    ["on the competition's platform", ["playstation", "playstation"]],
    ["on other platforms", ["xbox", "pc"]],
  ] as const)("refuses to guess between several players %s", async (_case, platforms) => {
    const ctx = buildHarness();
    const { orgId, teamId, competitionId } = seedTeam(ctx);
    const captain = seedPlayerAccount(ctx, "captain-1", "CapiAlex");
    platforms.forEach((platform, index) => {
      seedPlayerAccount(ctx, `player-${index}`, "Leo10", platform);
    });

    const created = await ctx.createInvitation.execute({
      organizationId: orgId,
      competitionId,
      teamId,
      invitedByActorId: captain,
      inviteeIdentifier: "Leo10",
    });

    expect(RosterInviteeAmbiguous.is(unwrapErr(created))).toBe(true);
    expect(ctx.invitations.byHash.size).toBe(0);
  });

  it("keeps link invitations undirected when no invitee is given", async () => {
    const ctx = buildHarness();
    const { orgId, teamId, competitionId } = seedTeam(ctx);
    const captain = seedPlayerAccount(ctx, "captain-1", "CapiAlex");

    const created = await ctx.createInvitation.execute({
      organizationId: orgId,
      competitionId,
      teamId,
      invitedByActorId: captain,
    });

    expect(created.isOk()).toBe(true);
    if (!created.isOk()) return;
    const stored = await ctx.invitations.findById(created.value.invitationId);
    expect(stored?.inviteeActorId).toBeNull();
    expect(stored?.invitedByGamertag).toBe("CapiAlex");
  });
});

describe("RespondToRosterInvitationUseCase", () => {
  it("accepts a directed invitation and adds the invitee to the roster", async () => {
    const ctx = buildHarness();
    const { invitationId, invitee } = await seedDirectedInvitation(ctx);

    const result = await ctx.respond.execute({
      invitationId,
      actorId: invitee,
      action: "accept",
    });

    expect(result.isOk()).toBe(true);
    if (!result.isOk()) return;
    expect(result.value.kind).toBe("accepted");
    expect(ctx.rosters.rows).toHaveLength(1);
    const stored = await ctx.invitations.findById(invitationId);
    expect(stored?.status).toBe(ROSTER_INVITATION_STATUS.accepted);
    expect(stored?.acceptedByActorId).toBe(invitee);
    expect(stored?.respondedAt).not.toBeNull();
  });

  it("declines a directed invitation without touching the roster and is idempotent", async () => {
    const ctx = buildHarness();
    const { invitationId, invitee } = await seedDirectedInvitation(ctx);

    const first = await ctx.respond.execute({
      invitationId,
      actorId: invitee,
      action: "decline",
    });
    const second = await ctx.respond.execute({
      invitationId,
      actorId: invitee,
      action: "decline",
    });

    expect(first.isOk()).toBe(true);
    expect(second.isOk()).toBe(true);
    expect(ctx.rosters.rows).toHaveLength(0);
    const stored = await ctx.invitations.findById(invitationId);
    expect(stored?.status).toBe(ROSTER_INVITATION_STATUS.declined);
    expect(stored?.respondedAt).not.toBeNull();
  });

  it("forbids responding when the actor is not the directed invitee", async () => {
    const ctx = buildHarness();
    const { invitationId } = await seedDirectedInvitation(ctx);
    const stranger = seedPlayerAccount(ctx, "stranger-1", "otherguy");

    const result = await ctx.respond.execute({
      invitationId,
      actorId: stranger,
      action: "accept",
    });

    expect(RosterInvitationForbidden.is(unwrapErr(result))).toBe(true);
  });

  it("forbids responding by id to an undirected link invitation", async () => {
    const ctx = buildHarness();
    const { orgId, teamId, competitionId } = seedTeam(ctx);
    const captain = seedPlayerAccount(ctx, "captain-1", "CapiAlex");
    const created = await ctx.createInvitation.execute({
      organizationId: orgId,
      competitionId,
      teamId,
      invitedByActorId: captain,
    });
    if (!created.isOk()) throw created.error;

    const result = await ctx.respond.execute({
      invitationId: created.value.invitationId,
      actorId: seedPlayerAccount(ctx, "player-1", "davos282"),
      action: "accept",
    });

    expect(RosterInvitationForbidden.is(unwrapErr(result))).toBe(true);
  });

  it("rejects responses to an expired invitation", async () => {
    const ctx = buildHarness();
    const { invitationId, invitee } = await seedDirectedInvitation(ctx, { expiresInMs: 1_000 });
    ctx.clock.advanceMs(2_000);

    const result = await ctx.respond.execute({
      invitationId,
      actorId: invitee,
      action: "accept",
    });

    expect(RosterInvitationExpired.is(unwrapErr(result))).toBe(true);
  });

  it("is idempotent when the invitee accepts twice", async () => {
    const ctx = buildHarness();
    const { invitationId, invitee } = await seedDirectedInvitation(ctx);

    const first = await ctx.respond.execute({ invitationId, actorId: invitee, action: "accept" });
    const second = await ctx.respond.execute({ invitationId, actorId: invitee, action: "accept" });

    expect(first.isOk()).toBe(true);
    expect(second.isOk()).toBe(true);
    expect(ctx.rosters.rows).toHaveLength(1);
  });

  it("rejects declining an invitation that was already accepted", async () => {
    const ctx = buildHarness();
    const { invitationId, invitee } = await seedDirectedInvitation(ctx);
    await ctx.respond.execute({ invitationId, actorId: invitee, action: "accept" });

    const result = await ctx.respond.execute({
      invitationId,
      actorId: invitee,
      action: "decline",
    });

    expect(RosterInvitationInvalid.is(unwrapErr(result))).toBe(true);
  });

  it("returns not found for an unknown invitation id", async () => {
    const ctx = buildHarness();
    const invitee = seedPlayerAccount(ctx, "player-1", "davos282");

    const result = await ctx.respond.execute({
      invitationId: "missing",
      actorId: invitee,
      action: "accept",
    });

    expect(RosterInvitationNotFound.is(unwrapErr(result))).toBe(true);
  });
});

describe("RespondToRosterInvitationUseCase with roles above player", () => {
  it("makes the invitee captain when the issuer can still grant the role", async () => {
    const ctx = buildHarness();
    const { invitationId, invitee } = await seedDirectedInvitation(ctx, { role: "captain" });

    const result = await ctx.respond.execute({ invitationId, actorId: invitee, action: "accept" });

    expect(result.isOk()).toBe(true);
    expect(ctx.rosters.rows.map((row) => row.role)).toEqual(["captain"]);
  });

  it("refuses to promote when the issuer lost the right to grant the role", async () => {
    const ctx = buildHarness();
    const { invitationId, invitee, captain } = await seedDirectedInvitation(ctx, {
      role: "captain",
    });
    ctx.denied.add(`${captain}:${TEAM_PERMISSION.rosterRolesManage}`);

    const result = await ctx.respond.execute({ invitationId, actorId: invitee, action: "accept" });

    expect(result.isOk()).toBe(false);
    if (result.isOk()) return;
    expect(unwrapErr(result)).toBeInstanceOf(RosterInvitationInvalid);
    expect(ctx.rosters.rows).toHaveLength(0);
    expect((await ctx.invitations.findById(invitationId))?.status).toBe(
      ROSTER_INVITATION_STATUS.pending,
    );
  });

  it("still lets a player invitation through when the issuer cannot manage roles", async () => {
    const ctx = buildHarness();
    const { invitationId, invitee, captain } = await seedDirectedInvitation(ctx);
    ctx.denied.add(`${captain}:${TEAM_PERMISSION.rosterRolesManage}`);

    const result = await ctx.respond.execute({ invitationId, actorId: invitee, action: "accept" });

    expect(result.isOk()).toBe(true);
  });
});
