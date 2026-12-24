import { CANDIDATE_WINDOW_HALF_HOURS } from "@futrob/results";
import {
  PROVIDER_SYNC_MATCH_TYPES,
  PROVIDER_SYNC_MAX_RESULT_COUNT,
  providerSyncDedupeKey,
  providerSyncStillCovered,
  type DueProviderSyncTarget,
  type DueProviderSyncTargetFeed,
  type ProviderSyncJobRepository,
} from "@futrob/game-data";
import { asCompetitionId, asOrganizationId, compareTime } from "@futrob/shared-kernel";
import type {
  CompetitionRef,
  CompetitionResultSource,
  CompetitionResultSourceReader,
} from "@futrob/competitions";
import type { OfficialMatchStatus } from "@futrob/scheduling";
import type { Pool } from "pg";
import { z } from "zod";
import { pgTextSchema } from "@/adapters/persistence/pg-scalar.ts";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";

const HALF_WINDOW_MS = CANDIDATE_WINDOW_HALF_HOURS * 60 * 60 * 1000;

function isOpenSlotStatus(status: string): status is OfficialMatchStatus {
  return status === "scheduled" || status === "awaiting_selection";
}

export interface DueProviderSyncSlot {
  readonly organizationId: string;
  readonly resultSource: CompetitionResultSource;
  readonly providerKey: string;
  readonly externalClubId: string;
  readonly platform: string;
  readonly gameEdition: string;
  readonly status: string;
  readonly scheduledStartAt: Date;
}

export function dueProviderSyncTargetsFromSlots(input: {
  readonly now: Date;
  readonly slots: readonly DueProviderSyncSlot[];
  readonly limit: number;
}): readonly DueProviderSyncTarget[] {
  const groups = new Map<
    string,
    { readonly slot: DueProviderSyncSlot; readonly distanceMs: number }
  >();
  for (const slot of input.slots) {
    if (slot.resultSource !== "ea-clubs" || slot.providerKey !== "ea-clubs") continue;
    if (!isOpenSlotStatus(slot.status)) continue;
    const externalClubId = slot.externalClubId.trim();
    const platform = slot.platform.trim();
    const gameEdition = slot.gameEdition.trim();
    if (!externalClubId || !platform || !gameEdition) continue;
    const distanceMs = Math.abs(slot.scheduledStartAt.getTime() - input.now.getTime());
    if (distanceMs > HALF_WINDOW_MS) continue;
    const key = [
      slot.organizationId,
      externalClubId,
      platform.toLowerCase(),
      gameEdition.toLowerCase(),
    ].join(":");
    const current = groups.get(key);
    if (!current || distanceMs < current.distanceMs) {
      groups.set(key, {
        distanceMs,
        slot: { ...slot, externalClubId, platform, gameEdition },
      });
    }
  }

  const ordered = [...groups.values()].sort((left, right) => {
    const byDistance = left.distanceMs - right.distanceMs;
    if (byDistance !== 0) return byDistance;
    const byOrg = left.slot.organizationId.localeCompare(right.slot.organizationId);
    if (byOrg !== 0) return byOrg;
    return left.slot.externalClubId.localeCompare(right.slot.externalClubId);
  });

  const targets: DueProviderSyncTarget[] = [];
  for (const group of ordered) {
    for (const matchType of PROVIDER_SYNC_MATCH_TYPES) {
      targets.push({
        organizationId: group.slot.organizationId,
        providerKey: "ea-clubs",
        externalClubId: group.slot.externalClubId,
        platform: group.slot.platform,
        gameEdition: group.slot.gameEdition,
        matchType,
        maxResultCount: PROVIDER_SYNC_MAX_RESULT_COUNT,
      });
      if (targets.length >= input.limit) return targets;
    }
  }
  return targets;
}

const competitionRowSchema = z.object({
  organization_id: pgTextSchema,
  competition_id: pgTextSchema,
});

const targetRowSchema = z.object({
  organization_id: pgTextSchema,
  external_club_id: pgTextSchema,
  platform: pgTextSchema,
  game_edition: pgTextSchema,
  match_type: pgTextSchema,
});

export function dueProviderSyncTargetFeedFromSlots(
  readSlots: () => Promise<readonly DueProviderSyncSlot[]>,
  jobs: Pick<ProviderSyncJobRepository, "findLatest">,
): DueProviderSyncTargetFeed {
  return {
    async list(input) {
      const targets = dueProviderSyncTargetsFromSlots({
        now: input.now,
        slots: await readSlots(),
        limit: Infinity,
      });
      const excluded = new Set(input.excludeOrganizationIds);
      const uncovered = [];
      for (const target of targets) {
        if (excluded.has(target.organizationId)) continue;
        const latest = await jobs.findLatest({
          organizationId: target.organizationId,
          dedupeKey: providerSyncDedupeKey({ providerKey: target.providerKey, sync: target }),
        });
        if (providerSyncStillCovered(latest, input.now, input.cooldownMs)) continue;
        uncovered.push({
          target,
          completedAt:
            latest?.status === "succeeded" || latest?.status === "dead" ? latest.completedAt : null,
        });
      }
      uncovered.sort((left, right) => {
        if (left.completedAt === null) return right.completedAt === null ? 0 : -1;
        if (right.completedAt === null) return 1;
        return compareTime(left.completedAt, right.completedAt);
      });
      return uncovered.slice(0, input.limit).map(({ target }) => target);
    },
  };
}

export class PostgresDueProviderSyncTargetFeed implements DueProviderSyncTargetFeed {
  constructor(
    private readonly pool: Pool,
    private readonly resultSources: CompetitionResultSourceReader,
  ) {}

  async list(
    input: Parameters<DueProviderSyncTargetFeed["list"]>[0],
  ): Promise<readonly DueProviderSyncTarget[]> {
    const from = new Date(input.now.getTime() - HALF_WINDOW_MS);
    const to = new Date(input.now.getTime() + HALF_WINDOW_MS);
    // Only EA competitions reach the target query, so manual ones never use up its LIMIT.
    const competitions = await this.openCompetitions({
      from,
      to,
      excludeOrganizationIds: input.excludeOrganizationIds,
    });
    const sources = await this.resultSources.findResultSources(competitions);
    const competitionIds = competitions
      .map((ref) => ref.competitionId)
      .filter((competitionId) => sources.get(competitionId) === "ea-clubs");
    if (competitionIds.length === 0) return [];
    const result = await getPgExecutor(this.pool).query(
      `WITH clubs AS (
         SELECT match.organization_id, trim(connection.external_club_id) AS external_club_id,
                lower(trim(connection.platform)) AS platform,
                lower(trim(connection.game_edition)) AS game_edition,
                min(abs(extract(epoch FROM (match.scheduled_start_at - $1::timestamptz)))) AS distance
         FROM official_matches AS match
         INNER JOIN encounter_schedule_snapshots AS encounter
           ON encounter.encounter_id = match.encounter_id
          AND encounter.organization_id = match.organization_id
         INNER JOIN teams AS team
           ON team.organization_id = match.organization_id
          AND (team.id = encounter.home_team_id OR team.id = encounter.away_team_id)
         INNER JOIN team_external_club_connections AS connection ON connection.team_id = team.id
         WHERE match.status IN ('scheduled', 'awaiting_selection')
           AND match.competition_id = ANY($9::text[])
           AND connection.provider_key = 'ea-clubs'
           AND match.scheduled_start_at >= $2 AND match.scheduled_start_at <= $3
           AND trim(connection.external_club_id) <> ''
           AND trim(connection.platform) <> '' AND trim(connection.game_edition) <> ''
           AND NOT (match.organization_id = ANY($8::text[]))
         GROUP BY match.organization_id, trim(connection.external_club_id),
                  lower(trim(connection.platform)), lower(trim(connection.game_edition))
       )
       SELECT club.*, mode.match_type
       FROM clubs AS club
       CROSS JOIN unnest($4::text[]) WITH ORDINALITY AS mode(match_type, position)
       LEFT JOIN LATERAL (
         SELECT status, completed_at FROM provider_sync_jobs
         WHERE organization_id = club.organization_id
           AND dedupe_key = concat_ws(':', 'recent-matches', 'ea-clubs', club.external_club_id,
                 club.platform, club.game_edition, lower(mode.match_type), $5::text)
         ORDER BY created_at DESC, id DESC LIMIT 1
       ) AS latest ON true
       WHERE latest.status IS NULL
          OR (latest.status IN ('succeeded', 'dead') AND latest.completed_at <= $6)
       ORDER BY latest.completed_at ASC NULLS FIRST, club.distance, club.organization_id,
                club.external_club_id, club.platform, club.game_edition, mode.position
       LIMIT $7`,
      [
        input.now.toISOString(),
        from.toISOString(),
        to.toISOString(),
        [...PROVIDER_SYNC_MATCH_TYPES],
        String(PROVIDER_SYNC_MAX_RESULT_COUNT),
        new Date(input.now.getTime() - input.cooldownMs).toISOString(),
        input.limit,
        [...input.excludeOrganizationIds],
        competitionIds,
      ],
    );
    return result.rows.map((row) => {
      const parsed = targetRowSchema.parse(row);
      return {
        organizationId: parsed.organization_id,
        providerKey: "ea-clubs",
        externalClubId: parsed.external_club_id,
        platform: parsed.platform,
        gameEdition: parsed.game_edition,
        matchType: parsed.match_type,
        maxResultCount: PROVIDER_SYNC_MAX_RESULT_COUNT,
      };
    });
  }

  /** Competitions with an open slot inside the window. */
  private async openCompetitions(input: {
    readonly from: Date;
    readonly to: Date;
    readonly excludeOrganizationIds: readonly string[];
  }): Promise<readonly CompetitionRef[]> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT DISTINCT organization_id, competition_id
       FROM official_matches
       WHERE status IN ('scheduled', 'awaiting_selection')
         AND scheduled_start_at >= $1 AND scheduled_start_at <= $2
         AND NOT (organization_id = ANY($3::text[]))`,
      [input.from.toISOString(), input.to.toISOString(), [...input.excludeOrganizationIds]],
    );
    return result.rows.map((row) => {
      const parsed = competitionRowSchema.parse(row);
      return {
        organizationId: asOrganizationId(parsed.organization_id),
        competitionId: asCompetitionId(parsed.competition_id),
      };
    });
  }
}
