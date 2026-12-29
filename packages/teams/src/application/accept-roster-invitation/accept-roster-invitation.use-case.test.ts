import { describe, expect, it } from "vite-plus/test";
import { unwrapErr } from "@futrob/test-support";
import { asActorId, asCompetitionId, asOrganizationId, asTeamId } from "@futrob/shared-kernel";
import type { CompetitionRosterMembership } from "../../domain/entities/competition-roster-membership.ts";
import type { CompetitionRosterState } from "../../domain/entities/competition-roster-state.ts";
import type { PlayerGameAccount } from "../../domain/entities/player-game-account.ts";
import type { PlayerProfile } from "../../domain/entities/player-profile.ts";
import type { Team } from "../../domain/entities/team.ts";
import { ROSTER_INVITATION_STATUS } from "../../domain/entities/roster-invitation.ts";
import {
  RosterInvitationExpired,
  RosterInvitationForbidden,
  RosterInvitationInvalid,
  RosterInvitationRevoked,
} from "../../domain/errors/roster-invitation.errors.ts";
import {
  RosterCompetitionConflict,
  RosterFull,
  RosterLocked,
} from "../../domain/errors/team.errors.ts";
import type { CompetitionRosterMembershipRepository } from "../../domain/ports/competition-roster-membership.repository.ts";
import type { CompetitionRosterStateRepository } from "../../domain/ports/competition-roster-state.repository.ts";
import type { PlayerGameAccountRepository } from "../../domain/ports/player-game-account.repository.ts";
import type { PlayerProfileRepository } from "../../domain/ports/player-profile.repository.ts";
import type { RosterCapacityPort } from "../../domain/ports/roster-capacity.port.ts";
import type {
  RosterMutationPort,
  RosterMutationScope,
} from "../../domain/ports/roster-mutation.port.ts";
import type { TeamRepository } from "../../domain/ports/team.repository.ts";
import { EnsurePlayerProfileUseCase } from "../ensure-player-profile/ensure-player-profile.use-case.ts";
import { createRosterInvitationTestHarness } from "../roster-invitation-test-harness.ts";
import { AcceptRosterInvitationUseCase } from "./accept-roster-invitation.use-case.ts";
import { CreateRosterInvitationUseCase } from "../create-roster-invitation/create-roster-invitation.use-case.ts";
import { TEAM_PERMISSION } from "../../domain/policies/team-permissions.ts";
import { CloseRosterUseCase } from "../close-roster/close-roster.use-case.ts";

class Teams implements TeamRepository {
  rows: Team[] = [];
  async findById(organizationId: Team["organizationId"], teamId: Team["id"]) {
    return (
      this.rows.find((row) => row.id === teamId && row.organizationId === organizationId) ?? null
    );
  }
  async findByIds(organizationId: Team["organizationId"], teamIds: readonly Team["id"][]) {
    const wanted = new Set(teamIds);
    return this.rows.filter((row) => row.organizationId === organizationId && wanted.has(row.id));
  }
  async findByCreationKey() {
    return null;
  }
  async save(team: Team) {
    this.rows.push(team);
    return team;
  }
}

class Rosters implements CompetitionRosterMembershipRepository {
  rows: CompetitionRosterMembership[] = [];
  async findById(id: string) {
    return this.rows.find((row) => row.id === id) ?? null;
  }
  async findByIdInScope(
    organizationId: CompetitionRosterMembership["organizationId"],
    competitionId: CompetitionRosterMembership["competitionId"],
    teamId: CompetitionRosterMembership["teamId"],
    id: string,
  ) {
    return (
      this.rows.find(
        (row) =>
          row.id === id &&
          row.organizationId === organizationId &&
          row.competitionId === competitionId &&
          row.teamId === teamId,
      ) ?? null
    );
  }
  async findByPlayerAndCompetition(
    playerProfileId: string,
    competitionId: CompetitionRosterMembership["competitionId"],
  ) {
    return (
      this.rows.find(
        (row) => row.playerProfileId === playerProfileId && row.competitionId === competitionId,
      ) ?? null
    );
  }
  async findByTeamPlayerCompetition(
    teamId: CompetitionRosterMembership["teamId"],
    playerProfileId: string,
    competitionId: CompetitionRosterMembership["competitionId"],
  ) {
    return (
      this.rows.find(
        (row) =>
          row.teamId === teamId &&
          row.playerProfileId === playerProfileId &&
          row.competitionId === competitionId,
      ) ?? null
    );
  }
  async listByPlayerProfile() {
    return [];
  }
  async listByCompetitionAndPlayers(
    organizationId: CompetitionRosterMembership["organizationId"],
    competitionId: CompetitionRosterMembership["competitionId"],
    playerProfileIds: readonly string[],
  ) {
    const wanted = new Set(playerProfileIds);
    return this.rows.filter(
      (row) =>
        row.organizationId === organizationId &&
        row.competitionId === competitionId &&
        wanted.has(row.playerProfileId),
    );
  }
  async listByTeam(
    organizationId: CompetitionRosterMembership["organizationId"],
    competitionId: CompetitionRosterMembership["competitionId"],
    teamId: CompetitionRosterMembership["teamId"],
  ) {
    return this.rows.filter(
      (row) =>
        row.organizationId === organizationId &&
        row.competitionId === competitionId &&
        row.teamId === teamId,
    );
  }
  async add(membership: CompetitionRosterMembership) {
    const existing = await this.findByPlayerAndCompetition(
      membership.playerProfileId,
      membership.competitionId,
    );
    if (existing && existing.teamId !== membership.teamId) return null;
    if (existing) return existing;
    this.rows.push(membership);
    return membership;
  }
  async update(membership: CompetitionRosterMembership) {
    const index = this.rows.findIndex((row) => row.id === membership.id);
    if (index >= 0) this.rows[index] = membership;
    return membership;
  }
}

class RosterStates implements CompetitionRosterStateRepository {
  rows = new Map<string, CompetitionRosterState>();
  key(state: CompetitionRosterState) {
    return `${state.organizationId}:${state.competitionId}:${state.teamId}`;
  }
  async get(
    organizationId: CompetitionRosterState["organizationId"],
    competitionId: CompetitionRosterState["competitionId"],
    teamId: CompetitionRosterState["teamId"],
  ) {
    return (
      this.rows.get(this.key({ organizationId, competitionId, teamId, lockedAt: null })) ?? null
    );
  }
  async save(state: CompetitionRosterState) {
    this.rows.set(this.key(state), state);
    return state;
  }
}

class Capacity implements RosterCapacityPort {
  constructor(private readonly maxSize = 11) {}
  async getMaxRosterSize() {
    return this.maxSize;
  }
}

class Profiles implements PlayerProfileRepository {
  rows: PlayerProfile[] = [];
  async findById(playerProfileId: string) {
    return this.rows.find((row) => row.id === playerProfileId) ?? null;
  }
  async findByActor(actorId: PlayerProfile["actorId"]) {
    return this.rows.find((row) => row.actorId === actorId) ?? null;
  }
  async saveIfAbsent(profile: PlayerProfile) {
    const existing = await this.findByActor(profile.actorId);
    if (existing) return existing;
    this.rows.push(profile);
    return profile;
  }
}

class SerialRosterMutations implements RosterMutationPort {
  private tail = Promise.resolve();

  async runExclusive<T>(_scope: RosterMutationScope, operation: () => Promise<T>): Promise<T> {
    const previous = this.tail;
    let release: () => void = () => undefined;
    this.tail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await operation();
    } finally {
      release();
    }
  }
}

function buildHarness(options?: { maxSize?: number }) {
  const harness = createRosterInvitationTestHarness();
  const teams = new Teams();
  const rosters = new Rosters();
  const rosterStates = new RosterStates();
  const capacity = new Capacity(options?.maxSize ?? 11);
  const profiles = new Profiles();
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
  const accounts: PlayerGameAccountRepository = {
    findById: async () => null,
    findByIds: async () => [],
    listByProfile: async () => [],
    findByNormalizedIdentifier: async () => [],
    saveIfAbsent: async (account: PlayerGameAccount) => account,
    updateDeclaredIdentity: async () => null,
    setProviderExternalPlayerId: async () => null,
    findByCorrelation: async () => [],
  };
  const createInvitation = new CreateRosterInvitationUseCase({
    teams,
    invitations: harness.invitations,
    profiles,
    accounts,
    tokens: harness.tokens,
    authorization,
    entryGate: { canMutateRoster: async () => true },
    ...shared,
  });
  const acceptInvitation = new AcceptRosterInvitationUseCase({
    teams,
    rosters,
    rosterStates,
    capacity,
    entryGate: { canMutateRoster: async () => true },
    profiles,
    invitations: harness.invitations,
    tokens: harness.tokens,
    ensurePlayerProfile,
    accounts,
    ids: harness.ids,
    clock: harness.clock,
    mutations,
    authorization,
  });

  return {
    ...harness,
    teams,
    rosters,
    rosterStates,
    profiles,
    authorization,
    denied,
    mutations,
    createInvitation,
    acceptInvitation,
  };
}

async function seedTeam(ctx: ReturnType<typeof buildHarness>) {
  const orgId = asOrganizationId("org-1");
  const teamId = asTeamId("team-1");
  ctx.teams.rows.push({
    id: teamId,
    organizationId: orgId,
    name: "FC Alpha",
    createdAt: ctx.clock.now(),
    createdByActorId: asActorId("staff-1"),
    creationKey: null,
  });
  return { orgId, teamId, competitionId: asCompetitionId("comp-1") };
}

function wireMultiSlotGuard(ctx: ReturnType<typeof buildHarness>) {
  ctx.invitations.rosterMemberCount = (invitation) =>
    ctx.rosters.rows.filter(
      (row) =>
        row.organizationId === invitation.organizationId &&
        row.competitionId === invitation.competitionId &&
        row.teamId === invitation.teamId,
    ).length;
}

describe("AcceptRosterInvitationUseCase", () => {
  it("accepts an invitation and is idempotent on double accept", async () => {
    const ctx = buildHarness();
    const { orgId, teamId, competitionId } = await seedTeam(ctx);
    const staff = ctx.actor("staff-1");
    const player = ctx.actor("player-1");

    const invite = await ctx.createInvitation.execute({
      organizationId: orgId,
      competitionId,
      teamId,
      invitedByActorId: staff,
      role: "player",
    });
    expect(invite.isOk()).toBe(true);
    if (!invite.isOk()) return;

    const first = await ctx.acceptInvitation.execute({
      token: invite.value.token,
      actorId: player,
    });
    const second = await ctx.acceptInvitation.execute({
      token: invite.value.token,
      actorId: player,
    });

    expect(first.isOk()).toBe(true);
    expect(second.isOk()).toBe(true);
    if (!first.isOk() || !second.isOk()) return;
    expect(second.value).toEqual(first.value);
    expect(ctx.rosters.rows).toHaveLength(1);
  });

  it("rejects expired invitations", async () => {
    const ctx = buildHarness();
    const { orgId, teamId, competitionId } = await seedTeam(ctx);

    const invite = await ctx.createInvitation.execute({
      organizationId: orgId,
      competitionId,
      teamId,
      invitedByActorId: ctx.actor("staff-1"),
      expiresInMs: 1_000,
    });
    expect(invite.isOk()).toBe(true);
    if (!invite.isOk()) return;

    ctx.clock.advanceMs(2_000);
    const result = await ctx.acceptInvitation.execute({
      token: invite.value.token,
      actorId: ctx.actor("late"),
    });

    expect(result.isOk()).toBe(false);
    if (result.isOk()) return;
    expect(RosterInvitationExpired.is(result.error)).toBe(true);
  });

  it("rejects revoked invitations", async () => {
    const ctx = buildHarness();
    const { orgId, teamId, competitionId } = await seedTeam(ctx);

    const invite = await ctx.createInvitation.execute({
      organizationId: orgId,
      competitionId,
      teamId,
      invitedByActorId: ctx.actor("staff-1"),
    });
    expect(invite.isOk()).toBe(true);
    if (!invite.isOk()) return;

    const stored = await ctx.invitations.findByTokenHash(ctx.tokens.hashToken(invite.value.token));
    expect(stored).not.toBeNull();
    if (!stored) return;
    await ctx.invitations.create({ ...stored, status: ROSTER_INVITATION_STATUS.revoked });

    const result = await ctx.acceptInvitation.execute({
      token: invite.value.token,
      actorId: ctx.actor("revoked-user"),
    });

    expect(result.isOk()).toBe(false);
    if (result.isOk()) return;
    expect(RosterInvitationRevoked.is(result.error)).toBe(true);
  });

  it("lets only the invited player accept the link of a directed invitation", async () => {
    const ctx = buildHarness();
    const { orgId, teamId, competitionId } = await seedTeam(ctx);
    const invitee = ctx.actor("invitee");
    const invite = await ctx.createInvitation.execute({
      organizationId: orgId,
      competitionId,
      teamId,
      invitedByActorId: ctx.actor("staff-1"),
      role: "captain",
    });
    expect(invite.isOk()).toBe(true);
    if (!invite.isOk()) return;
    const stored = await ctx.invitations.findByTokenHash(ctx.tokens.hashToken(invite.value.token));
    if (!stored) throw new Error("The invitation was not stored");
    await ctx.invitations.create({ ...stored, inviteeActorId: invitee });

    const stranger = await ctx.acceptInvitation.execute({
      token: invite.value.token,
      actorId: ctx.actor("stranger"),
    });

    expect(RosterInvitationForbidden.is(unwrapErr(stranger))).toBe(true);
    expect(ctx.rosters.rows).toHaveLength(0);

    const accepted = await ctx.acceptInvitation.execute({
      token: invite.value.token,
      actorId: invitee,
    });
    expect(accepted.isOk() && accepted.value.role).toBe("captain");
  });

  it("rejects a second distinct actor after the invitation was accepted", async () => {
    const ctx = buildHarness();
    const { orgId, teamId, competitionId } = await seedTeam(ctx);
    const winner = ctx.actor("winner");
    const loser = ctx.actor("loser");

    const invite = await ctx.createInvitation.execute({
      organizationId: orgId,
      competitionId,
      teamId,
      invitedByActorId: ctx.actor("staff-1"),
    });
    expect(invite.isOk()).toBe(true);
    if (!invite.isOk()) return;

    const first = await ctx.acceptInvitation.execute({
      token: invite.value.token,
      actorId: winner,
    });
    const second = await ctx.acceptInvitation.execute({
      token: invite.value.token,
      actorId: loser,
    });

    expect(first.isOk()).toBe(true);
    expect(RosterInvitationInvalid.is(unwrapErr(second))).toBe(true);
    expect(ctx.rosters.rows).toHaveLength(1);
  });

  it("only one of two concurrent distinct actors wins the claim", async () => {
    const ctx = buildHarness();
    const { orgId, teamId, competitionId } = await seedTeam(ctx);
    const actorA = ctx.actor("actor-a");
    const actorB = ctx.actor("actor-b");

    const invite = await ctx.createInvitation.execute({
      organizationId: orgId,
      competitionId,
      teamId,
      invitedByActorId: ctx.actor("staff-1"),
    });
    expect(invite.isOk()).toBe(true);
    if (!invite.isOk()) return;

    const [resultA, resultB] = await Promise.all([
      ctx.acceptInvitation.execute({ token: invite.value.token, actorId: actorA }),
      ctx.acceptInvitation.execute({ token: invite.value.token, actorId: actorB }),
    ]);

    const winners = [resultA, resultB].filter((r) => r.isOk());
    const losers = [resultA, resultB].filter((r) => !r.isOk());
    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(1);
    const concurrentLoser = losers[0];
    if (concurrentLoser === undefined) throw new Error("expected a losing claim");
    expect(RosterInvitationInvalid.is(unwrapErr(concurrentLoser))).toBe(true);
    expect(ctx.rosters.rows).toHaveLength(1);
  });

  it("rejects acceptance when roster is locked before claim", async () => {
    const ctx = buildHarness();
    const { orgId, teamId, competitionId } = await seedTeam(ctx);
    await ctx.rosterStates.save({
      organizationId: orgId,
      competitionId,
      teamId,
      lockedAt: ctx.clock.now(),
    });

    const invite = await ctx.createInvitation.execute({
      organizationId: orgId,
      competitionId,
      teamId,
      invitedByActorId: ctx.actor("staff-1"),
    });
    expect(invite.isOk()).toBe(true);
    if (!invite.isOk()) return;

    const result = await ctx.acceptInvitation.execute({
      token: invite.value.token,
      actorId: ctx.actor("player-1"),
    });

    expect(result.isOk()).toBe(false);
    if (result.isOk()) return;
    expect(RosterLocked.is(result.error)).toBe(true);
  });

  it("rejects acceptance when roster is full before claim", async () => {
    const ctx = buildHarness({ maxSize: 1 });
    const { orgId, teamId, competitionId } = await seedTeam(ctx);
    ctx.rosters.rows.push({
      id: "membership-1",
      organizationId: orgId,
      competitionId,
      teamId,
      playerProfileId: "profile-existing",
      gameAccountId: null,
      role: "player",
      createdAt: ctx.clock.now(),
    });

    const invite = await ctx.createInvitation.execute({
      organizationId: orgId,
      competitionId,
      teamId,
      invitedByActorId: ctx.actor("staff-1"),
    });
    expect(invite.isOk()).toBe(true);
    if (!invite.isOk()) return;

    const result = await ctx.acceptInvitation.execute({
      token: invite.value.token,
      actorId: ctx.actor("player-1"),
    });

    expect(result.isOk()).toBe(false);
    if (result.isOk()) return;
    expect(RosterFull.is(result.error)).toBe(true);
  });
});

describe("AcceptRosterInvitationUseCase multi policy", () => {
  async function seedTeam(ctx: ReturnType<typeof buildHarness>) {
    const orgId = asOrganizationId("org-1");
    const teamId = asTeamId("team-1");
    ctx.teams.rows.push({
      id: teamId,
      organizationId: orgId,
      name: "FC Alpha",
      createdAt: ctx.clock.now(),
      createdByActorId: asActorId("staff-1"),
      creationKey: null,
    });
    wireMultiSlotGuard(ctx);
    return { orgId, teamId, competitionId: asCompetitionId("comp-1") };
  }

  it("accepts multiple actors until the roster is full", async () => {
    const ctx = buildHarness({ maxSize: 2 });
    const { orgId, teamId, competitionId } = await seedTeam(ctx);

    const invite = await ctx.createInvitation.execute({
      organizationId: orgId,
      competitionId,
      teamId,
      invitedByActorId: ctx.actor("staff-1"),
      redeemPolicy: "multi",
    });
    expect(invite.isOk()).toBe(true);
    if (!invite.isOk()) return;

    const first = await ctx.acceptInvitation.execute({
      token: invite.value.token,
      actorId: ctx.actor("player-1"),
    });
    const second = await ctx.acceptInvitation.execute({
      token: invite.value.token,
      actorId: ctx.actor("player-2"),
    });
    const third = await ctx.acceptInvitation.execute({
      token: invite.value.token,
      actorId: ctx.actor("player-3"),
    });

    expect(first.isOk()).toBe(true);
    expect(second.isOk()).toBe(true);
    expect(third.isOk()).toBe(false);
    if (third.isOk()) return;
    expect(RosterFull.is(third.error)).toBe(true);
    expect(ctx.rosters.rows).toHaveLength(2);

    const stored = await ctx.invitations.findByTokenHash(ctx.tokens.hashToken(invite.value.token));
    expect(stored?.status).toBe(ROSTER_INVITATION_STATUS.pending);
    expect(stored?.redeemPolicy).toBe("multi");
  });

  it("is idempotent for the same actor on multi invitations", async () => {
    const ctx = buildHarness();
    const { orgId, teamId, competitionId } = await seedTeam(ctx);

    const invite = await ctx.createInvitation.execute({
      organizationId: orgId,
      competitionId,
      teamId,
      invitedByActorId: ctx.actor("staff-1"),
      redeemPolicy: "multi",
    });
    expect(invite.isOk()).toBe(true);
    if (!invite.isOk()) return;

    const player = ctx.actor("player-1");
    const first = await ctx.acceptInvitation.execute({
      token: invite.value.token,
      actorId: player,
    });
    const second = await ctx.acceptInvitation.execute({
      token: invite.value.token,
      actorId: player,
    });

    expect(first.isOk()).toBe(true);
    expect(second.isOk()).toBe(true);
    if (!first.isOk() || !second.isOk()) return;
    expect(second.value).toEqual(first.value);
    expect(ctx.rosters.rows).toHaveLength(1);
  });

  it("only one of two invitation tokens wins the last roster slot under concurrency", async () => {
    const ctx = buildHarness({ maxSize: 1 });
    const { orgId, teamId, competitionId } = await seedTeam(ctx);
    const actorA = ctx.actor("actor-a");
    const actorB = ctx.actor("actor-b");

    const invitations = await Promise.all(
      [actorA, actorB].map((actor) =>
        ctx.createInvitation.execute({
          organizationId: orgId,
          competitionId,
          teamId,
          invitedByActorId: ctx.actor("staff-1"),
          redeemPolicy: "multi",
          role: actor === actorA ? "captain" : "player",
        }),
      ),
    );
    expect(invitations.every((invitation) => invitation.isOk())).toBe(true);
    if (invitations.some((invitation) => !invitation.isOk())) return;
    const [inviteA, inviteB] = invitations;
    if (!inviteA?.isOk() || !inviteB?.isOk()) return;

    const [resultA, resultB] = await Promise.all([
      ctx.acceptInvitation.execute({ token: inviteA.value.token, actorId: actorA }),
      ctx.acceptInvitation.execute({ token: inviteB.value.token, actorId: actorB }),
    ]);

    const winners = [resultA, resultB].filter((r) => r.isOk());
    const losers = [resultA, resultB].filter((r) => !r.isOk());
    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(1);
    const fullRosterLoser = losers[0];
    if (fullRosterLoser === undefined) throw new Error("expected a losing claim");
    expect(RosterFull.is(unwrapErr(fullRosterLoser))).toBe(true);
    expect(ctx.rosters.rows).toHaveLength(1);
  });

  it("keeps the losing token pending when one actor accepts invitations to two Teams", async () => {
    const ctx = buildHarness();
    const first = await seedTeam(ctx);
    const secondTeamId = asTeamId("team-2");
    ctx.teams.rows.push({
      id: secondTeamId,
      organizationId: first.orgId,
      name: "FC Beta",
      createdAt: ctx.clock.now(),
      createdByActorId: ctx.actor("staff-1"),
      creationKey: null,
    });
    const invitations = await Promise.all(
      [first.teamId, secondTeamId].map((teamId) =>
        ctx.createInvitation.execute({
          organizationId: first.orgId,
          competitionId: first.competitionId,
          teamId,
          invitedByActorId: ctx.actor("staff-1"),
        }),
      ),
    );
    const [inviteA, inviteB] = invitations;
    if (!inviteA?.isOk() || !inviteB?.isOk()) {
      throw new Error("invitation setup failed");
    }
    const acceptedInvitations = [inviteA.value, inviteB.value];
    const actorId = ctx.actor("player-1");

    const results = await Promise.all(
      acceptedInvitations.map((invitation) =>
        ctx.acceptInvitation.execute({ token: invitation.token, actorId }),
      ),
    );

    expect(results.filter((result) => result.isOk())).toHaveLength(1);
    const rejected = results.find((result) => result.isErr());
    expect(rejected?.isErr() && RosterCompetitionConflict.is(rejected.error)).toBe(true);
    expect(ctx.rosters.rows).toHaveLength(1);
    const stored = await Promise.all(
      acceptedInvitations.map((invitation) =>
        ctx.invitations.findByTokenHash(ctx.tokens.hashToken(invitation.token)),
      ),
    );
    expect(stored.filter((invitation) => invitation?.status === "accepted")).toHaveLength(1);
    expect(stored.filter((invitation) => invitation?.status === "pending")).toHaveLength(1);
  });

  it("finishes an acceptance before a concurrent close of the same roster", async () => {
    const ctx = buildHarness();
    const { orgId, teamId, competitionId } = await seedTeam(ctx);
    const invitation = await ctx.createInvitation.execute({
      organizationId: orgId,
      competitionId,
      teamId,
      invitedByActorId: ctx.actor("staff-1"),
    });
    if (!invitation.isOk()) throw invitation.error;
    let releaseClaim: () => void = () => undefined;
    let reachedClaim: () => void = () => undefined;
    const claimReached = new Promise<void>((resolve) => {
      reachedClaim = resolve;
    });
    const continueClaim = new Promise<void>((resolve) => {
      releaseClaim = resolve;
    });
    ctx.invitations.beforeClaim = async () => {
      reachedClaim();
      await continueClaim;
    };
    const closeRoster = new CloseRosterUseCase({
      teams: ctx.teams,
      rosterStates: ctx.rosterStates,
      clock: ctx.clock,
      authorization: ctx.authorization,
      mutations: ctx.mutations,
      entryGate: { canMutateRoster: async () => true },
    });

    const accepting = ctx.acceptInvitation.execute({
      token: invitation.value.token,
      actorId: ctx.actor("player-1"),
    });
    await claimReached;
    const closing = closeRoster.execute({
      actorId: ctx.actor("staff-1"),
      organizationId: orgId,
      competitionId,
      teamId,
    });
    releaseClaim();
    const [accepted, closed] = await Promise.all([accepting, closing]);

    expect(accepted.isOk()).toBe(true);
    expect(closed.isOk()).toBe(true);
    expect(ctx.rosters.rows).toHaveLength(1);
    expect((await ctx.rosterStates.get(orgId, competitionId, teamId))?.lockedAt).not.toBeNull();
  });
});

describe("CreateRosterInvitationUseCase", () => {
  it("creates a pending invitation with a plain token", async () => {
    const ctx = buildHarness();
    const orgId = asOrganizationId("org-1");
    const teamId = asTeamId("team-1");
    ctx.teams.rows.push({
      id: teamId,
      organizationId: orgId,
      name: "FC Alpha",
      createdAt: ctx.clock.now(),
      createdByActorId: asActorId("staff-1"),
      creationKey: null,
    });

    const result = await ctx.createInvitation.execute({
      organizationId: orgId,
      competitionId: asCompetitionId("comp-1"),
      teamId,
      invitedByActorId: asActorId("staff-1"),
      role: "captain",
    });

    expect(result.isOk()).toBe(true);
    if (!result.isOk()) return;
    expect(result.value.token).toMatch(/^plain-token-/);
    expect(result.value.role).toBe("captain");
    expect(result.value.status).toBe(ROSTER_INVITATION_STATUS.pending);

    const stored = await ctx.invitations.findByTokenHash(ctx.tokens.hashToken(result.value.token));
    expect(stored?.redeemPolicy).toBe("single");
  });

  it("persists multi redeem policy when requested", async () => {
    const ctx = buildHarness();
    const orgId = asOrganizationId("org-1");
    const teamId = asTeamId("team-1");
    ctx.teams.rows.push({
      id: teamId,
      organizationId: orgId,
      name: "FC Alpha",
      createdAt: ctx.clock.now(),
      createdByActorId: asActorId("staff-1"),
      creationKey: null,
    });

    const result = await ctx.createInvitation.execute({
      organizationId: orgId,
      competitionId: asCompetitionId("comp-1"),
      teamId,
      invitedByActorId: asActorId("staff-1"),
      redeemPolicy: "multi",
    });

    expect(result.isOk()).toBe(true);
    if (!result.isOk()) return;

    const stored = await ctx.invitations.findByTokenHash(ctx.tokens.hashToken(result.value.token));
    expect(stored?.redeemPolicy).toBe("multi");
  });

  describe("role above player", () => {
    async function seedTeamWithViceCaptain(ctx: ReturnType<typeof buildHarness>) {
      const scope = await seedTeam(ctx);
      const viceCaptain = ctx.actor("vice-1");
      // A vice-captain can invite, but cannot change roles.
      ctx.denied.add(`${viceCaptain}:${TEAM_PERMISSION.rosterRolesManage}`);
      return { ...scope, viceCaptain };
    }

    it.each(["captain", "vice_captain"] as const)(
      "does not let an inviter without role management invite a %s",
      async (role) => {
        const ctx = buildHarness();
        const { orgId, teamId, competitionId, viceCaptain } = await seedTeamWithViceCaptain(ctx);

        const result = await ctx.createInvitation.execute({
          organizationId: orgId,
          competitionId,
          teamId,
          invitedByActorId: viceCaptain,
          role,
        });

        expect(result.isOk()).toBe(false);
        if (result.isOk()) return;
        expect(result.error.code).toBe("authorization.forbidden");
        expect(ctx.invitations.byHash.size).toBe(0);
      },
    );

    it("still lets an inviter without role management invite players", async () => {
      const ctx = buildHarness();
      const { orgId, teamId, competitionId, viceCaptain } = await seedTeamWithViceCaptain(ctx);

      const result = await ctx.createInvitation.execute({
        organizationId: orgId,
        competitionId,
        teamId,
        invitedByActorId: viceCaptain,
        role: "player",
      });

      expect(result.isOk()).toBe(true);
    });

    it("issues single-use links for roles above player even when multi is requested", async () => {
      const ctx = buildHarness();
      const { orgId, teamId, competitionId } = await seedTeam(ctx);

      const result = await ctx.createInvitation.execute({
        organizationId: orgId,
        competitionId,
        teamId,
        invitedByActorId: ctx.actor("staff-1"),
        role: "captain",
        redeemPolicy: "multi",
      });

      expect(result.isOk()).toBe(true);
      expect([...ctx.invitations.byHash.values()].map((row) => row.redeemPolicy)).toEqual([
        "single",
      ]);
    });

    it("refuses legacy multi-use links for roles above player", async () => {
      const ctx = buildHarness();
      const { orgId, teamId, competitionId } = await seedTeam(ctx);
      const invite = await ctx.createInvitation.execute({
        organizationId: orgId,
        competitionId,
        teamId,
        invitedByActorId: ctx.actor("staff-1"),
        role: "player",
        redeemPolicy: "multi",
      });
      expect(invite.isOk()).toBe(true);
      if (!invite.isOk()) return;
      // Simulate a link issued before elevated roles were forced to single use.
      const stored = [...ctx.invitations.byHash.values()][0]!;
      ctx.invitations.byHash.set(stored.tokenHash, { ...stored, role: "captain" });

      const result = await ctx.acceptInvitation.execute({
        token: invite.value.token,
        actorId: ctx.actor("someone"),
      });

      expect(result.isOk()).toBe(false);
      expect(ctx.rosters.rows).toHaveLength(0);
    });

    it("refuses to redeem an elevated invitation whose issuer cannot grant that role", async () => {
      const ctx = buildHarness();
      const { orgId, teamId, competitionId, viceCaptain } = await seedTeamWithViceCaptain(ctx);
      // Issued before the rule existed: the issuer was allowed at that time.
      ctx.denied.delete(`${viceCaptain}:${TEAM_PERMISSION.rosterRolesManage}`);
      const invite = await ctx.createInvitation.execute({
        organizationId: orgId,
        competitionId,
        teamId,
        invitedByActorId: viceCaptain,
        role: "captain",
      });
      expect(invite.isOk()).toBe(true);
      if (!invite.isOk()) return;
      ctx.denied.add(`${viceCaptain}:${TEAM_PERMISSION.rosterRolesManage}`);

      const result = await ctx.acceptInvitation.execute({
        token: invite.value.token,
        actorId: ctx.actor("takeover"),
      });

      expect(result.isOk()).toBe(false);
      if (result.isOk()) return;
      expect(unwrapErr(result)).toBeInstanceOf(RosterInvitationInvalid);
      expect(ctx.rosters.rows).toHaveLength(0);
    });
  });
});
