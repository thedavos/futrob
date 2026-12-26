import { describe, expect, it } from "vite-plus/test";
import {
  asActorId,
  asCompetitionId,
  asOrganizationId,
  asTeamId,
  type AuthorizationBatchPort,
  type AuthorizationDecision,
  type AuthorizationPort,
  type AuthorizationScope,
} from "@futrob/shared-kernel";
import type { CompetitionEntry } from "@futrob/competitions";
import {
  TeamAuthorizationForbidden,
  type CompetitionRosterMembership,
  type CompetitionRosterState,
  type ExternalClubConnection,
  type PlayerGameAccount,
  type Team,
} from "@futrob/teams";
import {
  GetTeamRosterManagementUseCase,
  ListTeamRosterManagementUseCase,
  type TeamRosterManagementDependencies,
} from "./team-roster-management.use-case.ts";

const organizationId = asOrganizationId("org-1");
const competitionId = asCompetitionId("competition-1");
const actorId = asActorId("actor-1");

function team(id: string, name: string, organization = organizationId): Team {
  return {
    id: asTeamId(id),
    organizationId: organization,
    name,
    createdAt: new Date("2026-08-11T12:00:00.000Z"),
    createdByActorId: actorId,
    creationKey: null,
  };
}

function entry(id: string, teamId: string): CompetitionEntry {
  return {
    id,
    organizationId,
    competitionId,
    teamId: asTeamId(teamId),
    status: "pending",
    createdAt: new Date("2026-08-11T12:00:00.000Z"),
    creationKey: null,
  };
}

function dependencies(input?: {
  readonly teams?: readonly Team[];
  readonly entries?: readonly CompetitionEntry[];
  readonly deniedTeamIds?: readonly string[];
  readonly memberships?: readonly CompetitionRosterMembership[];
  readonly state?: CompetitionRosterState | null;
  readonly connection?: ExternalClubConnection | null;
  readonly accounts?: readonly PlayerGameAccount[];
}): TeamRosterManagementDependencies {
  const teams = input?.teams ?? [team("team-1", "Barranco FC")];
  const entries = input?.entries ?? [entry("entry-1", "team-1")];
  const denied = new Set(input?.deniedTeamIds ?? []);
  const decision = (
    permission: AuthorizationDecision["permission"],
    scope: AuthorizationScope,
  ): AuthorizationDecision => ({
    allowed: scope.teamId ? !denied.has(scope.teamId) : true,
    permission,
    scope,
    reason: scope.teamId && denied.has(scope.teamId) ? "denied" : "allowed",
  });
  const authorization: AuthorizationPort & AuthorizationBatchPort = {
    async decide(request) {
      return decision(request.permission, request.scope);
    },
    async decideEach(request) {
      return request.scopes.map((scope) => decision(request.permission, scope));
    },
    async getEffectiveAccess(request) {
      return { actorId: request.actorId, scope: request.scope, roles: [], permissions: [] };
    },
  };
  return {
    authorization,
    entries: {
      list: async () => entries,
      find: async (organization, competition, teamId) =>
        entries.find(
          (candidate) =>
            candidate.organizationId === organization &&
            candidate.competitionId === competition &&
            candidate.teamId === teamId,
        ) ?? null,
    },
    teams: {
      find: async (organization, id) =>
        teams.find(
          (candidate) => candidate.organizationId === organization && candidate.id === id,
        ) ?? null,
      findByIds: async (organization, ids) =>
        teams.filter(
          (candidate) => candidate.organizationId === organization && ids.includes(candidate.id),
        ),
    },
    rosters: { list: async () => input?.memberships ?? [], countByTeams: async () => new Map() },
    rosterStates: { get: async () => input?.state ?? null, findByTeams: async () => new Map() },
    externalClubs: {
      get: async () => input?.connection ?? null,
      findByTeams: async () => new Map(),
    },
    capacity: { getMaxRosterSize: async () => 11 },
    accounts: {
      listByProfiles: async (profileIds) =>
        (input?.accounts ?? []).filter((account) => profileIds.includes(account.playerProfileId)),
    },
  };
}

describe("ListTeamRosterManagementUseCase", () => {
  it("sorts by normalized team name and pages with a stable cursor", async () => {
    const useCase = new ListTeamRosterManagementUseCase(
      dependencies({
        teams: [team("team-z", "Zorros"), team("team-a", "Águilas"), team("team-b", "Aguilas")],
        entries: [
          entry("entry-z", "team-z"),
          entry("entry-a", "team-a"),
          entry("entry-b", "team-b"),
        ],
      }),
    );

    const first = await useCase.execute({ actorId, organizationId, competitionId, limit: 2 });
    expect(first.items.map((item) => item.team.id)).toEqual(["team-a", "team-b"]);
    expect(first.nextCursor).toEqual(expect.any(String));

    const second = await useCase.execute({
      actorId,
      organizationId,
      competitionId,
      limit: 2,
      cursor: first.nextCursor,
    });
    expect(second.items.map((item) => item.team.id)).toEqual(["team-z"]);
    expect(second.nextCursor).toBeUndefined();
  });

  it("omits teams outside the tenant and teams the actor cannot read", async () => {
    const useCase = new ListTeamRosterManagementUseCase(
      dependencies({
        teams: [
          team("team-1", "Visible"),
          team("team-2", "Denied"),
          team("team-3", "Other tenant", asOrganizationId("org-2")),
        ],
        entries: [
          entry("entry-1", "team-1"),
          entry("entry-2", "team-2"),
          entry("entry-3", "team-3"),
        ],
        deniedTeamIds: ["team-2"],
      }),
    );

    const result = await useCase.execute({ actorId, organizationId, competitionId, limit: 25 });
    expect(result.items.map((item) => item.team.id)).toEqual(["team-1"]);
  });
});

describe("ListTeamRosterManagementUseCase reads", () => {
  it("decides every team in one batch and loads roster details only for the page", async () => {
    const deps = dependencies({
      teams: [
        team("team-a", "Águilas"),
        team("team-b", "Búhos"),
        team("team-c", "Cóndores"),
        team("team-d", "Delfines"),
      ],
      entries: [
        entry("entry-a", "team-a"),
        entry("entry-b", "team-b"),
        entry("entry-c", "team-c"),
        entry("entry-d", "team-d"),
      ],
      deniedTeamIds: ["team-b"],
    });
    const batches: (string | undefined)[][] = [];
    const detailed: Record<string, (readonly string[])[]> = { counts: [], states: [], clubs: [] };
    const lockedAt = new Date("2026-08-11T13:00:00.000Z");
    const decideEach = deps.authorization.decideEach.bind(deps.authorization);
    deps.authorization.decide = async () => {
      throw new Error("The list must decide its teams in one batch");
    };
    deps.authorization.decideEach = async (request) => {
      batches.push(request.scopes.map((scope) => scope.teamId));
      return decideEach(request);
    };
    deps.rosters.countByTeams = async (_organization, _competition, teamIds) => {
      detailed.counts!.push(teamIds);
      return new Map([[asTeamId("team-c"), 2]]);
    };
    deps.rosterStates.findByTeams = async (_organization, _competition, teamIds) => {
      detailed.states!.push(teamIds);
      const teamId = asTeamId("team-c");
      return new Map([[teamId, { organizationId, competitionId, teamId, lockedAt }]]);
    };
    deps.externalClubs.findByTeams = async (_organization, teamIds) => {
      detailed.clubs!.push(teamIds);
      return new Map();
    };
    deps.teams.find = async () => {
      throw new Error("The list must read its teams in one batch");
    };
    const useCase = new ListTeamRosterManagementUseCase(deps);

    const first = await useCase.execute({ actorId, organizationId, competitionId, limit: 2 });
    const second = await useCase.execute({
      actorId,
      organizationId,
      competitionId,
      limit: 2,
      cursor: first.nextCursor,
    });

    expect(batches).toEqual([
      ["team-a", "team-b", "team-c", "team-d"],
      ["team-a", "team-b", "team-c", "team-d"],
    ]);
    // The denied team never fills a page slot, so the cursor only spans readable teams.
    expect(first.items.map((item) => item.team.id)).toEqual(["team-a", "team-c"]);
    expect(second.items.map((item) => item.team.id)).toEqual(["team-d"]);
    expect(second.nextCursor).toBeUndefined();
    const pages = [["team-a", "team-c"], ["team-d"]];
    expect(detailed).toEqual({ counts: pages, states: pages, clubs: pages });
    // A team missing from the batches is an open, empty roster.
    expect(first.items.map((item) => item.roster)).toEqual([
      { state: "open", memberCount: 0, maxSize: 11, lockedAt: null },
      { state: "closed", memberCount: 2, maxSize: 11, lockedAt },
    ]);
  });

  it("returns an empty page without deciding when the competition has no entries", async () => {
    const deps = dependencies({ entries: [] });
    deps.authorization.decideEach = async () => {
      throw new Error("Nothing to decide");
    };
    const unread = async () => {
      throw new Error("An empty page has no roster details to read");
    };
    deps.capacity.getMaxRosterSize = unread;
    deps.rosters.countByTeams = unread;
    deps.rosterStates.findByTeams = unread;
    deps.externalClubs.findByTeams = unread;
    const useCase = new ListTeamRosterManagementUseCase(deps);

    await expect(
      useCase.execute({ actorId, organizationId, competitionId, limit: 25 }),
    ).resolves.toEqual({ items: [], nextCursor: undefined });
  });
});

describe("GetTeamRosterManagementUseCase", () => {
  it("returns explicit roster state, capacity, club, and server presentation", async () => {
    const membership: CompetitionRosterMembership = {
      id: "membership-1",
      organizationId,
      competitionId,
      teamId: asTeamId("team-1"),
      playerProfileId: "profile-1",
      gameAccountId: "account-1",
      role: "captain",
      createdAt: new Date("2026-08-11T12:00:00.000Z"),
    };
    const useCase = new GetTeamRosterManagementUseCase(
      dependencies({
        memberships: [membership],
        state: {
          organizationId,
          competitionId,
          teamId: asTeamId("team-1"),
          lockedAt: new Date("2026-08-11T13:00:00.000Z"),
        },
        connection: {
          teamId: asTeamId("team-1"),
          providerKey: "ea-clubs",
          externalClubId: "club-1",
          externalClubName: "Fera",
          platform: "common-gen5",
          gameEdition: "FC 26",
          crestAssetId: null,
        },
        accounts: [
          {
            id: "account-1",
            playerProfileId: "profile-1",
            identifier: "Capitana10",
            normalizedIdentifier: "capitana10",
            providerExternalPlayerId: null,
            platform: "playstation",
            gameEdition: "FC 26",
            createdAt: new Date("2026-08-11T12:00:00.000Z"),
          },
        ],
      }),
    );

    const result = await useCase.execute({
      actorId,
      organizationId,
      competitionId,
      teamId: asTeamId("team-1"),
    });

    expect(result.isOk()).toBe(true);
    if (!result.isOk()) return;
    expect(result.value.roster).toMatchObject({ state: "closed", memberCount: 1, maxSize: 11 });
    expect(result.value.members[0]?.presentation).toEqual({
      displayName: "Capitana10",
      avatarUrl: null,
      gameAccount: { platform: "playstation", gameEdition: "FC 26" },
    });
  });

  it("looks up the Team entry directly and leaves unnamed members without copy", async () => {
    const membership: CompetitionRosterMembership = {
      id: "membership-1",
      organizationId,
      competitionId,
      teamId: asTeamId("team-1"),
      playerProfileId: "profile-1",
      gameAccountId: null,
      role: "player",
      createdAt: new Date("2026-08-11T12:00:00.000Z"),
    };
    const deps = dependencies({ memberships: [membership] });
    deps.entries.list = async () => {
      throw new Error("Get must not list every competition entry");
    };
    const useCase = new GetTeamRosterManagementUseCase(deps);

    const result = await useCase.execute({
      actorId,
      organizationId,
      competitionId,
      teamId: asTeamId("team-1"),
    });

    expect(result.isOk()).toBe(true);
    if (!result.isOk()) return;
    expect(result.value.members[0]?.presentation.displayName).toBeNull();
  });

  it("presents each member with their own accounts from one batched read", async () => {
    const member = (profile: string, gameAccountId: string | null) => ({
      id: `membership-${profile}`,
      organizationId,
      competitionId,
      teamId: asTeamId("team-1"),
      playerProfileId: profile,
      gameAccountId,
      role: "player" as const,
      createdAt: new Date("2026-08-11T12:00:00.000Z"),
    });
    const account = (id: string, profile: string): PlayerGameAccount => ({
      id,
      playerProfileId: profile,
      identifier: id,
      normalizedIdentifier: id,
      providerExternalPlayerId: null,
      platform: "playstation",
      gameEdition: "FC 26",
      createdAt: new Date("2026-08-11T12:00:00.000Z"),
    });
    const deps = dependencies({
      memberships: [
        member("chosen", "chosen-new"),
        member("oldest", null),
        member("foreign", "chosen-old"),
      ],
      accounts: [
        account("chosen-old", "chosen"),
        account("oldest-old", "oldest"),
        account("foreign-old", "foreign"),
        account("chosen-new", "chosen"),
        account("oldest-new", "oldest"),
      ],
    });
    const reads: (readonly string[])[] = [];
    const listByProfiles = deps.accounts.listByProfiles.bind(deps.accounts);
    deps.accounts.listByProfiles = async (profileIds) => {
      reads.push(profileIds);
      return listByProfiles(profileIds);
    };

    const result = await new GetTeamRosterManagementUseCase(deps).execute({
      actorId,
      organizationId,
      competitionId,
      teamId: asTeamId("team-1"),
    });

    expect(reads).toEqual([["chosen", "oldest", "foreign"]]);
    expect(result.isOk()).toBe(true);
    if (!result.isOk()) return;
    expect(result.value.members.map((row) => row.presentation.displayName)).toEqual([
      "chosen-new",
      "oldest-old",
      null,
    ]);
  });

  it("fails closed without revealing whether a denied team exists", async () => {
    const useCase = new GetTeamRosterManagementUseCase(dependencies({ deniedTeamIds: ["team-1"] }));
    const result = await useCase.execute({
      actorId,
      organizationId,
      competitionId,
      teamId: asTeamId("team-1"),
    });
    expect(result.isOk()).toBe(false);
    if (result.isOk()) return;
    expect(TeamAuthorizationForbidden.is(result.error)).toBe(true);
  });
});
