import type {
  PublicBracketReaderPort,
  PublicCalendarReaderPort,
  PublicCompetitionScope,
  PublicPlayerDirectoryPort,
  PublicRankingsReaderPort,
  PublicRulesReaderPort,
  PublicStandingsReaderPort,
  PublicTeamDirectoryPort,
} from "@futrob/public-portal";
import type { FixturePlanRepository } from "@futrob/scheduling";
import { SingleFlight } from "@/utils/single-flight.ts";

export interface PublicCompetitionReaders {
  readonly standings: PublicStandingsReaderPort;
  readonly calendar: PublicCalendarReaderPort;
  readonly bracket: PublicBracketReaderPort;
  readonly rankings: PublicRankingsReaderPort;
  readonly rules: PublicRulesReaderPort;
  readonly teams: PublicTeamDirectoryPort;
  readonly players: PublicPlayerDirectoryPort;
}

/**
 * Coalesces concurrent identical reads of one competition within this process (#409), keyed by
 * organization, competition, section and parameters. These ports are called only after
 * `resolvePublishedCompetition`, which is left out on purpose: every request still checks the
 * publication itself, so withdrawing a competition is never hidden by a read in flight.
 *
 * A request that joins gets data read from the moment that load started, at most one load older
 * than its own gate. The fixture plan may be two loads older, because that load can itself have
 * joined a plan read in flight (`singleFlightFixturePlans`). Nothing outlives the loads; a
 * failure reaches the callers waiting for it and the next request reads again.
 */
export function singleFlightPublicReaders(
  readers: PublicCompetitionReaders,
): PublicCompetitionReaders {
  const { standings, calendar, bracket, rankings, rules, teams, players } = readers;
  const standingsReads = new SectionFlight<Awaited<ReturnType<typeof standings.read>>>("standings");
  const calendarReads = new SectionFlight<Awaited<ReturnType<typeof calendar.list>>>("calendar");
  const bracketReads = new SectionFlight<Awaited<ReturnType<typeof bracket.read>>>("bracket");
  const rankingReads = new SectionFlight<Awaited<ReturnType<typeof rankings.read>>>("rankings");
  const rulesReads = new SectionFlight<Awaited<ReturnType<typeof rules.read>>>("rules");
  const identityReads = new SectionFlight<Awaited<ReturnType<typeof teams.identitiesOf>>>(
    "team-identities",
  );
  const participantReads = new SectionFlight<Awaited<ReturnType<typeof teams.listParticipants>>>(
    "participants",
  );
  const teamReads = new SectionFlight<Awaited<ReturnType<typeof teams.findByRef>>>("team");
  const nameReads = new SectionFlight<Awaited<ReturnType<typeof players.namesOf>>>("player-names");
  const rosterReads = new SectionFlight<Awaited<ReturnType<typeof players.rosterNamesOf>>>(
    "roster-names",
  );

  return {
    standings: {
      read: (scope) => standingsReads.run(scope, [], () => standings.read(scope)),
    },
    calendar: {
      list: (scope, options) =>
        calendarReads.run(scope, [options?.share ?? false, options?.fixtures ?? false], () =>
          calendar.list(scope, options),
        ),
    },
    bracket: { read: (scope) => bracketReads.run(scope, [], () => bracket.read(scope)) },
    rankings: {
      read: (scope, kind) => rankingReads.run(scope, [kind], () => rankings.read(scope, kind)),
    },
    rules: { read: (scope) => rulesReads.run(scope, [], () => rules.read(scope)) },
    teams: {
      identitiesOf: (scope, teamIds, options) =>
        identityReads.run(scope, [options?.crests ?? false, [...new Set(teamIds)].sort()], () =>
          teams.identitiesOf(scope, teamIds, options),
        ),
      listParticipants: (scope) =>
        participantReads.run(scope, [], () => teams.listParticipants(scope)),
      findByRef: (scope, ref) => teamReads.run(scope, [ref], () => teams.findByRef(scope, ref)),
    },
    players: {
      namesOf: (scope, wanted) =>
        nameReads.run(
          scope,
          wanted.map(({ playerProfileId, teamId }) => [playerProfileId, teamId]),
          () => players.namesOf(scope, wanted),
        ),
      rosterNamesOf: (scope, teamId) =>
        rosterReads.run(scope, [teamId], () => players.rosterNamesOf(scope, teamId)),
    },
  };
}

/**
 * Shares one read of the current plans among the table, calendar and bracket of a public page.
 * Only for readers behind the publication gate: private reads and the projection keep the
 * unshared repository. Callers get the same plans and must not mutate them.
 */
export function singleFlightFixturePlans(
  plans: Pick<FixturePlanRepository, "listActive">,
): Pick<FixturePlanRepository, "listActive"> {
  const planReads = new SingleFlight<Awaited<ReturnType<typeof plans.listActive>>>();
  return {
    listActive: (organizationId, competitionId) =>
      planReads.run(JSON.stringify([organizationId, competitionId]), () =>
        plans.listActive(organizationId, competitionId),
      ),
  };
}

type KeyPart = string | boolean | null | readonly KeyPart[];

class SectionFlight<T> {
  private readonly flight = new SingleFlight<T>();

  constructor(private readonly section: string) {}

  run(
    scope: PublicCompetitionScope,
    parameters: readonly KeyPart[],
    load: () => Promise<T>,
  ): Promise<T> {
    // JSON keeps the parts apart: no id can be written so that two keys collide.
    const key = JSON.stringify([
      scope.organizationId,
      scope.competitionId,
      this.section,
      parameters,
    ]);
    return this.flight.run(key, load);
  }
}
