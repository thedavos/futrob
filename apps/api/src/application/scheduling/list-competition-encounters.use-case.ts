import { COMPETITION_PERMISSION, type Competition } from "@futrob/competitions";
import type { AdministrativeResultKind, OfficialResult } from "@futrob/results";
import {
  ENCOUNTER_PERMISSION,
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
import type { Team } from "@futrob/teams";
import {
  officialEncounterScores,
  type OfficialResultScoreSource,
  type OrientedEncounterScore,
} from "./official-encounter-scores.ts";
import {
  keyOfPaired,
  orderedPairedEncounters,
  type CompetitionEncounterCursorKey,
  type PairedEncounter,
  type PairedEncounterReader,
} from "./paired-encounters.ts";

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

export type { CompetitionEncounterCursorKey } from "./paired-encounters.ts";

export type CompetitionEncounters = {
  readonly competition: {
    readonly id: CompetitionId;
    readonly name: string;
    readonly timeZone: string;
  };
  readonly encounters: readonly CompetitionEncounter[];
  /** Present when paginated: true when another readable encounter follows this page. */
  readonly hasMore?: boolean;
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
  readonly fixturePlans: PairedEncounterReader;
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
    listScoresByEncounters?(
      competitionId: CompetitionId,
      encounterIds: readonly EncounterId[],
      organizationId?: OrganizationId,
    ): Promise<
      readonly (OfficialResultScoreSource &
        Partial<Pick<OfficialResult, "administrativeDecision">>)[]
    >;
  };
};

/** Smallest batch of Encounter scopes decided at once while filling a page. */
export const MIN_ENCOUNTER_AUTHORIZATION_BATCH = 64;

/**
 * The Encounters of the competition's active fixture with both Teams known that the
 * actor may read. Every Encounter is decided on its own scope, so a specific deny
 * hides it even from staff. When paginated, the cursor is applied to the ordered fixture,
 * authorization runs in growing batches until the page and its look-ahead row are found,
 * and only the page's Teams and official scores are loaded (#406).
 */
export class ListCompetitionEncountersUseCase {
  constructor(private readonly deps: ListCompetitionEncountersDependencies) {}

  async execute(input: {
    readonly actorId: ActorId;
    readonly organizationId: OrganizationId;
    readonly competitionId: CompetitionId;
    readonly pagination?: {
      readonly limit: number;
      readonly after?: CompetitionEncounterCursorKey;
    };
  }): Promise<CompetitionEncounters | null> {
    const draft = await this.deps.competitions.findById(input.organizationId, input.competitionId);
    if (!draft) return null;
    const scope = { organizationId: input.organizationId, competitionId: input.competitionId };

    const pagination = input.pagination;
    let readable: PairedEncounter[];
    let hasMore: boolean | undefined;

    if (pagination) {
      // One look-ahead row tells whether another readable Encounter follows the page.
      const target = pagination.limit + 1;
      readable = [];
      let after = pagination.after;
      // Batches never shrink to the remaining gap: each decision batch reads grants once
      // (ADR-0017), so a captain who reads few Encounters still costs O(log n) batches.
      let batchSize = Math.max(target, MIN_ENCOUNTER_AUTHORIZATION_BATCH);
      while (readable.length < target) {
        const chunk = await this.deps.fixturePlans.listActivePairedEncounters({
          ...scope,
          after,
          limit: batchSize,
        });
        if (chunk.length === 0) break;
        const decisions = await this.deps.authorization.decideEach({
          actorId: input.actorId,
          permission: ENCOUNTER_PERMISSION.read,
          scopes: chunk.map((entry) => ({ ...scope, encounterId: entry.encounter.id })),
        });
        for (let i = 0; i < chunk.length; i += 1) {
          if (decisions[i]?.allowed === true) {
            readable.push(chunk[i]!);
          }
        }
        if (chunk.length < batchSize) break;
        // Advance past every decision, including a completely denied batch.
        after = keyOfPaired(chunk[chunk.length - 1]!);
        batchSize *= 2;
      }
      hasMore = readable.length > pagination.limit;
      readable = readable.slice(0, pagination.limit);
    } else {
      const plans = await this.deps.fixturePlans.listActive(
        input.organizationId,
        input.competitionId,
      );
      const candidates = orderedPairedEncounters(plans);
      const decisions =
        candidates.length > 0
          ? await this.deps.authorization.decideEach({
              actorId: input.actorId,
              permission: ENCOUNTER_PERMISSION.read,
              scopes: candidates.map((entry) => ({ ...scope, encounterId: entry.encounter.id })),
            })
          : [];
      readable = candidates.filter((_, index) => decisions[index]?.allowed === true);
    }

    if (readable.length === 0) {
      const competitionRead = await this.deps.authorization.decide({
        actorId: input.actorId,
        permission: COMPETITION_PERMISSION.read,
        scope,
      });
      if (!competitionRead.allowed) return null;
    }

    const encounterIds = readable.map((entry) => entry.encounter.id);
    const [names, results] = await Promise.all([
      this.teamNames(input.organizationId, readable),
      encounterIds.length === 0
        ? Promise.resolve([])
        : pagination && this.deps.officialResults.listScoresByEncounters
          ? this.deps.officialResults.listScoresByEncounters(
              input.competitionId,
              encounterIds,
              input.organizationId,
            )
          : this.deps.officialResults.listScoresByCompetition(
              input.competitionId,
              input.organizationId,
            ),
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
      ({
        encounter,
        homeTeamId,
        awayTeamId,
        roundId,
        roundNumber,
        totalRounds,
        stage,
        resolutionMode,
      }): CompetitionEncounter[] => {
        const home = names.get(homeTeamId);
        const away = names.get(awayTeamId);
        if (!home || !away) return [];
        const isOfficial = official.has(encounter.id);
        return [
          {
            encounterId: encounter.id,
            round: { id: roundId, number: roundNumber, total: totalRounds, stage },
            scheduledStartAt: encounter.scheduledStartAt,
            officialMatchCount: encounter.officialMatchCount,
            resolutionMode,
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

    const base = {
      competition: {
        id: input.competitionId,
        name: draft.competition.name,
        timeZone: draft.competition.timeZone,
      },
      encounters,
    };
    return hasMore !== undefined ? { ...base, hasMore } : base;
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
