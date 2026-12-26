import {
  asFixtureRoundId,
  asFixtureStageId,
  type FixtureAuditEntry,
  type FixtureAuditPort,
  type FixtureEncounter,
  type FixtureEncounterEditGuardPort,
  type FixturePlanRepository,
  type FixtureOccupancyGuardPort,
  type FixtureSeries,
  type OfficialEncounterScore,
  type OfficialEncounterScoreReaderPort,
  type OfficialMatch,
  type OfficialMatchRepository,
  type RescheduleScope,
  type ScheduleChangeRequestEditGuardPort,
} from "@futrob/scheduling";
import {
  encounterOrientedScore,
  type OfficialMatchSelectionRepository,
  type OfficialResultRepository,
} from "@futrob/results";
import { fixtureEncounterSchema, type FixtureEncounterDto } from "@futrob/api-contracts";
import {
  asActorId,
  asCompetitionId,
  asEncounterId,
  type EncounterId,
  type TeamId,
  asOfficialMatchSlotId,
  asOrganizationId,
} from "@futrob/shared-kernel";
import type { Pool } from "pg";
import { z } from "zod";
import { parseJsonColumn, type PgJsonInput } from "@/adapters/persistence/parse-json-column.ts";
import { pgTextSchema, pgTimestampSchema } from "@/adapters/persistence/pg-scalar.ts";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";
import { toParticipantSlot } from "@/adapters/scheduling/fixture-plan-rows.ts";

const fixtureAuditRowSchema = z.object({
  action: z.enum(["edit", "tie_resolved", "tie_cleared"]),
  organization_id: pgTextSchema,
  competition_id: pgTextSchema,
  fixture_plan_id: pgTextSchema,
  encounter_id: pgTextSchema,
  actor_id: pgTextSchema,
  request_id: pgTextSchema,
  reason: pgTextSchema,
  occurred_at: pgTimestampSchema,
  before_state: z.custom<PgJsonInput>((value) => value !== undefined),
  after_state: z.custom<PgJsonInput>((value) => value !== undefined),
});

export class InMemoryFixtureAuditPort implements FixtureAuditPort {
  readonly rows: FixtureAuditEntry[] = [];

  async findByRequestId(
    organizationId: FixtureAuditEntry["organizationId"],
    competitionId: FixtureAuditEntry["competitionId"],
    requestId: string,
  ): Promise<FixtureAuditEntry | null> {
    return (
      this.rows.find(
        (row) =>
          row.organizationId === organizationId &&
          row.competitionId === competitionId &&
          row.requestId === requestId,
      ) ?? null
    );
  }

  async append(entry: FixtureAuditEntry): Promise<void> {
    if (
      this.rows.some(
        (row) =>
          row.organizationId === entry.organizationId &&
          row.competitionId === entry.competitionId &&
          row.requestId === entry.requestId,
      )
    ) {
      return;
    }
    this.rows.push(entry);
  }
}

export class PostgresFixtureAuditPort implements FixtureAuditPort {
  constructor(private readonly pool: Pool) {}

  async findByRequestId(
    organizationId: FixtureAuditEntry["organizationId"],
    competitionId: FixtureAuditEntry["competitionId"],
    requestId: string,
  ): Promise<FixtureAuditEntry | null> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT action, organization_id, competition_id, fixture_plan_id, encounter_id, actor_id,
              request_id, reason, occurred_at, before_state, after_state
       FROM fixture_encounter_audit
       WHERE organization_id = $1 AND competition_id = $2 AND request_id = $3`,
      [organizationId, competitionId, requestId],
    );
    const row = result.rows[0];
    if (!row) return null;
    const parsed = fixtureAuditRowSchema.parse(row);
    return {
      action: parsed.action,
      organizationId: asOrganizationId(parsed.organization_id),
      competitionId: asCompetitionId(parsed.competition_id),
      fixturePlanId: parsed.fixture_plan_id,
      encounterId: asEncounterId(parsed.encounter_id),
      actorId: asActorId(parsed.actor_id),
      requestId: parsed.request_id,
      reason: parsed.reason,
      occurredAt: parsed.occurred_at,
      before: fixtureEncounter(parsed.before_state),
      after: fixtureEncounter(parsed.after_state),
    };
  }

  async append(entry: FixtureAuditEntry): Promise<void> {
    await getPgExecutor(this.pool).query(
      `INSERT INTO fixture_encounter_audit (
         organization_id, competition_id, fixture_plan_id, encounter_id, actor_id,
         request_id, reason, occurred_at, before_state, after_state, action
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11)
       ON CONFLICT (organization_id, competition_id, request_id) DO NOTHING`,
      [
        entry.organizationId,
        entry.competitionId,
        entry.fixturePlanId,
        entry.encounterId,
        entry.actorId,
        entry.requestId,
        entry.reason,
        entry.occurredAt.toISOString(),
        JSON.stringify(entry.before),
        JSON.stringify(entry.after),
        entry.action,
      ],
    );
  }
}

type ParsedFixtureEncounter = FixtureEncounterDto;

function fixtureSeries(series: NonNullable<ParsedFixtureEncounter["series"]>): FixtureSeries {
  return {
    id: series.id,
    resolutionMode: series.resolutionMode,
    officialMatches: series.officialMatches.map((match) => ({
      id: asOfficialMatchSlotId(match.id),
      slot: match.slot,
    })),
  };
}

function fixtureEncounter(value: PgJsonInput): FixtureEncounter {
  const parsed = parseJsonColumn(fixtureEncounterSchema, value);
  const encounter: FixtureEncounter = {
    id: asEncounterId(parsed.id),
    stageId: asFixtureStageId(parsed.stageId),
    roundId: asFixtureRoundId(parsed.roundId),
    order: parsed.order,
    home: toParticipantSlot(parsed.home),
    away: toParticipantSlot(parsed.away),
    scheduledStartAt: new Date(parsed.scheduledStartAt),
    officialMatchCount: parsed.officialMatchCount,
    series: parsed.series ? fixtureSeries(parsed.series) : null,
  };
  const placed = parsed.groupId ? { ...encounter, groupId: parsed.groupId } : encounter;
  return parsed.closedWithoutResult ? { ...placed, closedWithoutResult: true } : placed;
}

export class OfficialResultFixtureEditGuard
  implements FixtureEncounterEditGuardPort, ScheduleChangeRequestEditGuardPort
{
  constructor(
    private readonly matches: Pick<OfficialMatchRepository, "listByEncounter">,
    private readonly results: Pick<OfficialResultRepository, "findApprovedByEncounter">,
    private readonly selections: Pick<OfficialMatchSelectionRepository, "findLatestByEncounter">,
  ) {}

  async canEdit(input: Parameters<FixtureEncounterEditGuardPort["canEdit"]>[0]): Promise<boolean> {
    return this.canRequestScheduleChange({ ...input, scope: { type: "entire_encounter" } });
  }

  async canRequestScheduleChange(
    input: Parameters<ScheduleChangeRequestEditGuardPort["canRequestScheduleChange"]>[0],
  ): Promise<boolean> {
    const { scope, ...encounter } = input;
    return (await this.editableScopes({ ...encounter, scopes: [scope] })).length > 0;
  }

  async editableScopes(
    input: Parameters<ScheduleChangeRequestEditGuardPort["editableScopes"]>[0],
  ): Promise<readonly RescheduleScope[]> {
    const [matches, approvedResult, selection] = await Promise.all([
      this.matches.listByEncounter(input.encounterId),
      this.results.findApprovedByEncounter(input.encounterId),
      this.selections.findLatestByEncounter(input.encounterId),
    ]);
    if (approvedResult) return [];
    if (selection && selection.status !== "voided") return [];
    return input.scopes.filter((scope) => isEditableScope(scope, matches));
  }
}

function isEditableScope(scope: RescheduleScope, matches: readonly OfficialMatch[]): boolean {
  switch (scope.type) {
    case "entire_encounter":
      return matches.every(isEditableOfficialMatch);
    case "official_match": {
      const match = matches.find((row) => row.slot === scope.officialSlot);
      return match == null || isEditableOfficialMatch(match);
    }
    default: {
      const exhaustiveScope: never = scope;
      void exhaustiveScope;
      return false;
    }
  }
}

function isEditableOfficialMatch(match: OfficialMatch): boolean {
  return (
    match.status !== "completed" &&
    match.status !== "voided" &&
    match.status !== "selected" &&
    match.status !== "awaiting_selection"
  );
}

export class OfficialResultOccupancyGuard implements FixtureOccupancyGuardPort {
  constructor(
    private readonly results: Pick<OfficialResultRepository, "findApprovedByEncounter">,
  ) {}

  async hasApprovedOfficialResult(
    encounterIds: Parameters<FixtureOccupancyGuardPort["hasApprovedOfficialResult"]>[0],
  ): Promise<boolean> {
    const approved = await Promise.all(
      encounterIds.map((encounterId) => this.results.findApprovedByEncounter(encounterId)),
    );
    return approved.some((result) => result !== null);
  }
}

/** Bridges the latest approved revision of each Encounter's OfficialResult into scheduling. */
/**
 * Approved scores oriented to the Encounter's home Team, as the port promises. A provider
 * match may list the Encounter's away club as its home side; the Teams frozen on each slot at
 * approval say which way round it was. A slot that froze no Teams keeps the provider order.
 */
export class OfficialResultScoreReader implements OfficialEncounterScoreReaderPort {
  constructor(
    private readonly results: Pick<OfficialResultRepository, "listByCompetition">,
    private readonly plans: Pick<FixturePlanRepository, "listActive">,
  ) {}

  async listApproved(
    input: Parameters<OfficialEncounterScoreReaderPort["listApproved"]>[0],
  ): Promise<ReadonlyMap<EncounterId, OfficialEncounterScore>> {
    const [results, plans] = await Promise.all([
      this.results.listByCompetition(input.competitionId, input.organizationId),
      this.plans.listActive(input.organizationId, input.competitionId),
    ]);
    const teams = encounterTeams(plans);
    const scores = new Map<EncounterId, OfficialEncounterScore>();
    for (const result of results) {
      if (result.status !== "approved") continue;
      const current = scores.get(result.encounterId);
      if (current && current.revision > result.revision) continue;
      const encounter = teams.get(result.encounterId);
      scores.set(result.encounterId, {
        officialResultId: result.id,
        revision: result.revision,
        slots: result.slots.map(
          (slot) =>
            (encounter && slot.homeTeamId && slot.awayTeamId
              ? encounterOrientedScore(slot, encounter)
              : null) ?? {
              officialSlot: slot.officialSlot,
              homeGoals: slot.homeGoals,
              awayGoals: slot.awayGoals,
            },
        ),
      });
    }
    return scores;
  }
}

function encounterTeams(
  plans: readonly Awaited<ReturnType<FixturePlanRepository["listActive"]>>[number][],
): ReadonlyMap<EncounterId, { readonly homeTeamId: TeamId; readonly awayTeamId: TeamId }> {
  const teams = new Map<
    EncounterId,
    { readonly homeTeamId: TeamId; readonly awayTeamId: TeamId }
  >();
  for (const encounter of plans.flatMap((plan) =>
    plan.stages.flatMap((stage) => stage.rounds.flatMap((round) => round.encounters)),
  )) {
    if (encounter.home.kind === "team" && encounter.away.kind === "team") {
      teams.set(encounter.id, {
        homeTeamId: encounter.home.teamId,
        awayTeamId: encounter.away.teamId,
      });
    }
  }
  return teams;
}
