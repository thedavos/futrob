import type {
  CompetitionMembershipRepository,
  CompetitionMembershipRole,
  CompetitionRepository,
  CompetitionEntryRepository,
} from "@futrob/competitions";
import type { ActorId } from "@futrob/shared-kernel";
import type {
  CompetitionRosterMembershipRepository,
  PlayerProfileRepository,
  RosterMembershipRole,
} from "@futrob/teams";

export interface ActorAccessibleCompetition {
  readonly competition: NonNullable<
    Awaited<ReturnType<CompetitionRepository["findById"]>>
  >["competition"];
  readonly role: CompetitionMembershipRole | RosterMembershipRole;
}

/** Cross-BC query use case: competition membership OR roster participation grants discovery. */
export class ListActorAccessibleCompetitionsUseCase {
  constructor(
    private readonly deps: {
      readonly competitions: CompetitionRepository;
      readonly competitionMemberships: CompetitionMembershipRepository;
      readonly profiles: PlayerProfileRepository;
      readonly rosters: CompetitionRosterMembershipRepository;
      readonly entries: Required<Pick<CompetitionEntryRepository, "listByCompetitionTeams">>;
    },
  ) {}

  async execute(input: {
    readonly actorId: ActorId;
  }): Promise<readonly ActorAccessibleCompetition[]> {
    const direct = await this.deps.competitionMemberships.listByActor(input.actorId);
    const profile = await this.deps.profiles.findByActor(input.actorId);
    const rosterMemberships = profile
      ? await this.deps.rosters.listByPlayerProfile(profile.id)
      : [];

    const access = new Map<
      string,
      {
        readonly organizationId: (typeof direct)[number]["organizationId"];
        readonly competitionId: (typeof direct)[number]["competitionId"];
        readonly role: CompetitionMembershipRole | RosterMembershipRole;
      }
    >();
    const entries =
      rosterMemberships.length === 0
        ? []
        : await this.deps.entries.listByCompetitionTeams(rosterMemberships);
    const approved = new Set(
      entries.filter((entry) => entry.status === "approved").map(competitionTeamKey),
    );
    for (const membership of rosterMemberships) {
      if (approved.has(competitionTeamKey(membership))) {
        access.set(membership.competitionId, membership);
      }
    }
    for (const membership of direct) {
      access.set(membership.competitionId, membership);
    }

    if (access.size === 0) return [];
    // Batch rows come back unordered: the access map keeps the order of the response.
    const drafts = await this.deps.competitions.findByIds([...access.values()]);
    return [...access.values()].flatMap((membership) => {
      const draft = drafts.get(membership.competitionId);
      return draft ? [{ competition: draft.competition, role: membership.role }] : [];
    });
  }
}

function competitionTeamKey(ref: {
  readonly organizationId: string;
  readonly competitionId: string;
  readonly teamId: string;
}): string {
  return `${ref.organizationId}\0${ref.competitionId}\0${ref.teamId}`;
}
