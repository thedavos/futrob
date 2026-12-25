import type { CompetitionEntry } from "@futrob/competitions";
import {
  TEAM_PERMISSION,
  TeamAuthorizationForbidden,
  TeamNotFound,
  type CompetitionRosterMembership,
  type CompetitionRosterState,
  type ExternalClubConnection,
  type PlayerGameAccount,
  type Team,
} from "@futrob/teams";
import {
  err,
  ok,
  type ActorId,
  type AuthorizationBatchPort,
  type AuthorizationPort,
  type CompetitionId,
  type GamePlatform,
  type OrganizationId,
  type Page,
  type PageRequest,
  type Result,
  type TeamId,
} from "@futrob/shared-kernel";

export type TeamRosterManagementDependencies = {
  readonly authorization: AuthorizationPort & AuthorizationBatchPort;
  readonly entries: {
    list(
      organizationId: OrganizationId,
      competitionId: CompetitionId,
    ): Promise<readonly CompetitionEntry[]>;
    find(
      organizationId: OrganizationId,
      competitionId: CompetitionId,
      teamId: TeamId,
    ): Promise<CompetitionEntry | null>;
  };
  readonly teams: {
    find(organizationId: OrganizationId, teamId: TeamId): Promise<Team | null>;
    findByIds(organizationId: OrganizationId, teamIds: readonly TeamId[]): Promise<readonly Team[]>;
  };
  readonly rosters: {
    list(
      organizationId: OrganizationId,
      competitionId: CompetitionId,
      teamId: TeamId,
    ): Promise<readonly CompetitionRosterMembership[]>;
    countByTeams(
      organizationId: OrganizationId,
      competitionId: CompetitionId,
      teamIds: readonly TeamId[],
    ): Promise<ReadonlyMap<TeamId, number>>;
  };
  readonly rosterStates: {
    get(
      organizationId: OrganizationId,
      competitionId: CompetitionId,
      teamId: TeamId,
    ): Promise<CompetitionRosterState | null>;
    findByTeams(
      organizationId: OrganizationId,
      competitionId: CompetitionId,
      teamIds: readonly TeamId[],
    ): Promise<ReadonlyMap<TeamId, CompetitionRosterState>>;
  };
  readonly externalClubs: {
    get(teamId: TeamId): Promise<ExternalClubConnection | null>;
    findByTeams(
      organizationId: OrganizationId,
      teamIds: readonly TeamId[],
    ): Promise<ReadonlyMap<TeamId, ExternalClubConnection>>;
  };
  readonly capacity: {
    getMaxRosterSize(competitionId: CompetitionId): Promise<number>;
  };
  readonly accounts: {
    /** Oldest account first within each profile. */
    listByProfiles(playerProfileIds: readonly string[]): Promise<readonly PlayerGameAccount[]>;
  };
};

export type TeamRosterManagementSummary = {
  readonly team: Team;
  readonly entry: CompetitionEntry;
  readonly roster: {
    readonly state: "open" | "closed";
    readonly memberCount: number;
    readonly maxSize: number;
    readonly lockedAt: Date | null;
  };
  readonly externalClub: ExternalClubConnection | null;
};

export type TeamRosterMemberPresentation = {
  readonly displayName: string | null;
  readonly avatarUrl: string | null;
  readonly gameAccount: { readonly platform: GamePlatform; readonly gameEdition: string } | null;
};

export type TeamRosterManagementDetail = TeamRosterManagementSummary & {
  readonly members: readonly {
    readonly membership: CompetitionRosterMembership;
    readonly presentation: TeamRosterMemberPresentation;
  }[];
};

type Scope = {
  readonly actorId: ActorId;
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
};

type VisibleTeam = {
  readonly team: Team;
  readonly entry: CompetitionEntry;
};

export class ListTeamRosterManagementUseCase {
  constructor(private readonly deps: TeamRosterManagementDependencies) {}

  /**
   * Access filters the whole competition before the cursor, so pages and cursors only ever
   * span teams the actor may read. Roster details load together, for the resulting page alone.
   */
  async execute(input: Scope & PageRequest): Promise<Page<TeamRosterManagementSummary>> {
    const visible = await this.visibleTeams(input);
    const start = findCursorStart(visible, input.cursor);
    const page = visible.slice(start, start + input.limit);
    const items = page.length > 0 ? await this.buildSummaries(input, page) : [];
    const hasNext = start + page.length < visible.length;

    return {
      items,
      nextCursor: hasNext && page.length > 0 ? encodeCursor(page.at(-1)!.team.id) : undefined,
    };
  }

  /** One batched decision and one Team read for every entry, sorted for the cursor. */
  private async visibleTeams(input: Scope): Promise<readonly VisibleTeam[]> {
    const entries = await this.deps.entries.list(input.organizationId, input.competitionId);
    const teamIds = [...new Set(entries.map((entry) => entry.teamId))];
    if (teamIds.length === 0) return [];
    const [teams, decisions] = await Promise.all([
      this.deps.teams.findByIds(input.organizationId, teamIds),
      this.deps.authorization.decideEach({
        actorId: input.actorId,
        permission: TEAM_PERMISSION.rosterRead,
        scopes: teamIds.map((teamId) => ({
          organizationId: input.organizationId,
          competitionId: input.competitionId,
          teamId,
        })),
      }),
    ]);
    const readable = new Set(
      teamIds.filter((_teamId, index) => decisions[index]?.allowed === true),
    );
    const teamsById = new Map(
      teams
        .filter((team) => team.organizationId === input.organizationId)
        .map((team) => [team.id, team] as const),
    );
    return entries
      .flatMap((entry): VisibleTeam[] => {
        const team = teamsById.get(entry.teamId);
        return team && readable.has(team.id) ? [{ team, entry }] : [];
      })
      .sort(compareVisibleTeams);
  }

  private async buildSummaries(
    input: Scope,
    page: readonly VisibleTeam[],
  ): Promise<readonly TeamRosterManagementSummary[]> {
    const teamIds = page.map(({ team }) => team.id);
    const [maxSize, memberCounts, states, externalClubs] = await Promise.all([
      this.deps.capacity.getMaxRosterSize(input.competitionId),
      this.deps.rosters.countByTeams(input.organizationId, input.competitionId, teamIds),
      this.deps.rosterStates.findByTeams(input.organizationId, input.competitionId, teamIds),
      this.deps.externalClubs.findByTeams(input.organizationId, teamIds),
    ]);
    return page.map(({ team, entry }) =>
      summary(
        team,
        entry,
        memberCounts.get(team.id) ?? 0,
        maxSize,
        states.get(team.id) ?? null,
        externalClubs.get(team.id) ?? null,
      ),
    );
  }
}

export class GetTeamRosterManagementUseCase {
  constructor(private readonly deps: TeamRosterManagementDependencies) {}

  async execute(
    input: Scope & { readonly teamId: TeamId },
  ): Promise<Result<TeamRosterManagementDetail, TeamAuthorizationForbidden | TeamNotFound>> {
    const decision = await this.deps.authorization.decide({
      actorId: input.actorId,
      permission: TEAM_PERMISSION.rosterRead,
      scope: {
        organizationId: input.organizationId,
        competitionId: input.competitionId,
        teamId: input.teamId,
      },
    });
    if (!decision.allowed) {
      return err(
        new TeamAuthorizationForbidden({
          code: "authorization.forbidden",
          message: "Cannot read this Team roster",
          permission: TEAM_PERMISSION.rosterRead,
        }),
      );
    }

    const [team, entry] = await Promise.all([
      this.deps.teams.find(input.organizationId, input.teamId),
      this.deps.entries.find(input.organizationId, input.competitionId, input.teamId),
    ]);
    if (!team || !entry) {
      return err(new TeamNotFound({ code: "teams.not_found", message: "Team not found" }));
    }

    const [memberships, state, externalClub, maxSize] = await Promise.all([
      this.deps.rosters.list(input.organizationId, input.competitionId, input.teamId),
      this.deps.rosterStates.get(input.organizationId, input.competitionId, input.teamId),
      this.deps.externalClubs.get(input.teamId),
      this.deps.capacity.getMaxRosterSize(input.competitionId),
    ]);
    const accounts = await this.deps.accounts.listByProfiles(
      memberships.map((membership) => membership.playerProfileId),
    );
    const accountsByProfile = new Map<string, PlayerGameAccount[]>();
    for (const account of accounts) {
      const owned = accountsByProfile.get(account.playerProfileId);
      if (owned) owned.push(account);
      else accountsByProfile.set(account.playerProfileId, [account]);
    }
    const members = memberships.map((membership) => {
      // Without a chosen account, the player's oldest one. Never another player's account.
      const account = accountsByProfile
        .get(membership.playerProfileId)
        ?.find(
          (candidate) => !membership.gameAccountId || candidate.id === membership.gameAccountId,
        );
      return {
        membership,
        presentation: {
          displayName: account?.identifier ?? null,
          avatarUrl: null,
          gameAccount: account
            ? { platform: account.platform, gameEdition: account.gameEdition }
            : null,
        },
      };
    });

    return ok({
      ...summary(team, entry, memberships.length, maxSize, state, externalClub),
      members,
    });
  }
}

function compareVisibleTeams(left: VisibleTeam, right: VisibleTeam): number {
  const byName = left.team.name.localeCompare(right.team.name, "es", {
    sensitivity: "base",
  });
  return byName || left.team.id.localeCompare(right.team.id);
}

function summary(
  team: Team,
  entry: CompetitionEntry,
  memberCount: number,
  maxSize: number,
  state: CompetitionRosterState | null,
  externalClub: ExternalClubConnection | null,
): TeamRosterManagementSummary {
  return {
    team,
    entry,
    roster: {
      state: state?.lockedAt ? "closed" : "open",
      memberCount,
      maxSize,
      lockedAt: state?.lockedAt ?? null,
    },
    externalClub,
  };
}

function encodeCursor(teamId: TeamId): string {
  return Buffer.from(teamId).toString("base64url");
}

function findCursorStart(rows: readonly VisibleTeam[], cursor: string | undefined): number {
  if (!cursor) return 0;
  const teamId = Buffer.from(cursor, "base64url").toString("utf8");
  const index = rows.findIndex((row) => row.team.id === teamId);
  return index < 0 ? rows.length : index + 1;
}
