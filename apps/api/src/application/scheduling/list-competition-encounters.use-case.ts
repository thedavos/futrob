import { COMPETITION_PERMISSION, type Competition } from "@futrob/competitions";
import type { AdministrativeResultKind, OfficialResult } from "@futrob/results";
import {
  ENCOUNTER_PERMISSION,
  type FixturePlan,
  type FixtureRoundId,
  type FixtureStage,
  type FixtureStageId,
  type SeriesResolutionMode,
} from "@futrob/scheduling";
import type {
  ActorId,
  AuthorizationBatchPort,
  AuthorizationPort,
  ClockPort,
  CompetitionId,
  EncounterId,
  OrganizationId,
  TeamId,
} from "@futrob/shared-kernel";
import { compareTime } from "@futrob/shared-kernel";
import type { Team } from "@futrob/teams";
import {
  officialEncounterScores,
  type OfficialResultScoreSource,
  type OrientedEncounterScore,
} from "./official-encounter-scores.ts";
import { pairedEncounters, type PairedEncounter } from "./paired-encounters.ts";

export type CompetitionEncounterStatus = "scheduled" | "awaiting_result" | "official";

export type CompetitionEncounter = {
  readonly encounterId: EncounterId;
  readonly round: {
    readonly id: FixtureRoundId;
    readonly number: number;
    /** Rounds in the round's stage. */
    readonly total: number;
    readonly stage: {
      readonly id: FixtureStageId;
      readonly kind: FixtureStage["kind"];
      readonly order: number;
    };
  };
  readonly scheduledStartAt: Date;
  readonly officialMatchCount: 1 | 2;
  readonly resolutionMode: SeriesResolutionMode | null;
  readonly home: { readonly teamId: TeamId; readonly name: string };
  readonly away: { readonly teamId: TeamId; readonly name: string };
  readonly status: CompetitionEncounterStatus;
  readonly score: readonly OrientedEncounterScore[] | null;
  /** Kind of administrative result when the official result is one (#356). */
  readonly administrativeKind: AdministrativeResultKind | null;
};

export type CompetitionEncounters = {
  readonly competition: {
    readonly id: CompetitionId;
    readonly name: string;
    readonly timeZone: string;
  };
  readonly encounters: readonly CompetitionEncounter[];
};

export type ListCompetitionEncountersDependencies = {
  readonly authorization: Pick<AuthorizationPort, "decide"> & AuthorizationBatchPort;
  readonly clock: ClockPort;
  readonly competitions: {
    findById(
      organizationId: OrganizationId,
      competitionId: CompetitionId,
    ): Promise<{ readonly competition: Competition } | null>;
  };
  readonly fixturePlans: {
    listActive(
      organizationId: OrganizationId,
      competitionId: CompetitionId,
    ): Promise<FixturePlan[]>;
  };
  readonly teams: {
    findByIds(organizationId: OrganizationId, teamIds: readonly TeamId[]): Promise<readonly Team[]>;
  };
  readonly officialResults: {
    listScoresByCompetition(
      competitionId: CompetitionId,
      organizationId?: OrganizationId,
    ): Promise<
      readonly (OfficialResultScoreSource &
        Partial<Pick<OfficialResult, "administrativeDecision">>)[]
    >;
  };
};

/**
 * The Encounters of the competition's active fixture with both Teams known that the
 * actor may read. Every Encounter is decided on its own scope, so a specific deny
 * hides it even from staff, in one batched decision. Null hides a missing or
 * unreadable competition.
 */
export class ListCompetitionEncountersUseCase {
  constructor(private readonly deps: ListCompetitionEncountersDependencies) {}

  async execute(input: {
    readonly actorId: ActorId;
    readonly organizationId: OrganizationId;
    readonly competitionId: CompetitionId;
  }): Promise<CompetitionEncounters | null> {
    const draft = await this.deps.competitions.findById(input.organizationId, input.competitionId);
    if (!draft) return null;
    const scope = { organizationId: input.organizationId, competitionId: input.competitionId };

    const plans = await this.deps.fixturePlans.listActive(
      input.organizationId,
      input.competitionId,
    );
    const paired = plans.flatMap(pairedEncounters);
    const decisions = await this.deps.authorization.decideEach({
      actorId: input.actorId,
      permission: ENCOUNTER_PERMISSION.read,
      scopes: paired.map((entry) => ({ ...scope, encounterId: entry.encounter.id })),
    });
    const readable = paired.filter((_, index) => decisions[index]?.allowed === true);
    if (readable.length === 0) {
      const competitionRead = await this.deps.authorization.decide({
        actorId: input.actorId,
        permission: COMPETITION_PERMISSION.read,
        scope,
      });
      if (!competitionRead.allowed) return null;
    }

    const [names, results] = await Promise.all([
      this.teamNames(input.organizationId, readable),
      this.deps.officialResults.listScoresByCompetition(input.competitionId, input.organizationId),
    ]);
    const official = new Map<EncounterId, (typeof results)[number]>();
    for (const result of results) {
      if (result.status !== "approved") continue;
      const current = official.get(result.encounterId);
      if (!current || current.revision < result.revision) official.set(result.encounterId, result);
    }
    const scores = officialEncounterScores(readable, results);
    const now = this.deps.clock.now();

    const encounters = readable.flatMap(
      ({ encounter, homeTeamId, awayTeamId, round, stage }): CompetitionEncounter[] => {
        const home = names.get(homeTeamId);
        const away = names.get(awayTeamId);
        if (!home || !away) return [];
        const isOfficial = official.has(encounter.id);
        return [
          {
            encounterId: encounter.id,
            round: {
              id: round.id,
              number: round.number,
              total: stage.rounds.length,
              stage: { id: stage.id, kind: stage.kind, order: stage.order },
            },
            scheduledStartAt: encounter.scheduledStartAt,
            officialMatchCount: encounter.officialMatchCount,
            resolutionMode: encounter.series?.resolutionMode ?? null,
            home: { teamId: homeTeamId, name: home },
            away: { teamId: awayTeamId, name: away },
            status: isOfficial
              ? "official"
              : encounter.scheduledStartAt.getTime() <= now.getTime()
                ? "awaiting_result"
                : "scheduled",
            score: isOfficial ? (scores.get(encounter.id) ?? null) : null,
            administrativeKind: official.get(encounter.id)?.administrativeDecision?.kind ?? null,
          },
        ];
      },
    );

    return {
      competition: {
        id: input.competitionId,
        name: draft.competition.name,
        timeZone: draft.competition.timeZone,
      },
      encounters: encounters.sort(
        (a, b) =>
          compareTime(a.scheduledStartAt, b.scheduledStartAt) ||
          a.round.stage.order - b.round.stage.order ||
          a.round.number - b.round.number ||
          (a.encounterId < b.encounterId ? -1 : a.encounterId > b.encounterId ? 1 : 0),
      ),
    };
  }

  private async teamNames(
    organizationId: OrganizationId,
    paired: readonly PairedEncounter[],
  ): Promise<Map<TeamId, string>> {
    const ids = [...new Set(paired.flatMap((entry) => [entry.homeTeamId, entry.awayTeamId]))];
    if (ids.length === 0) return new Map();
    const teams = await this.deps.teams.findByIds(organizationId, ids);
    return new Map(teams.map((team) => [team.id, team.name]));
  }
}
