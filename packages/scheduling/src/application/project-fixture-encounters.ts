import type { ClockPort, EncounterId } from "@futrob/shared-kernel";
import type { EncounterScheduleSnapshot } from "../domain/entities/encounter-schedule-snapshot.ts";
import type { FixtureEncounter, FixturePlan } from "../domain/entities/fixture-plan.ts";
import type { OfficialMatch } from "../domain/entities/official-match.ts";
import type { EncounterScheduleRepository } from "../domain/ports/encounter-schedule.repository.ts";
import type { OfficialMatchRepository } from "../domain/ports/official-match.repository.ts";
import { planEncounters } from "../domain/policies/edit-fixture-encounter.ts";

export function concreteEncounters(plan: FixturePlan): FixtureEncounter[] {
  return [...planEncounters(plan)].filter(
    (encounter) => encounter.home.kind === "team" && encounter.away.kind === "team",
  );
}

function encounterSnapshot(
  plan: FixturePlan,
  encounter: FixtureEncounter,
): EncounterScheduleSnapshot | null {
  if (encounter.home.kind !== "team" || encounter.away.kind !== "team") return null;
  return {
    encounterId: encounter.id,
    organizationId: plan.organizationId,
    competitionId: plan.competitionId,
    homeTeamId: encounter.home.teamId,
    awayTeamId: encounter.away.teamId,
    scheduledStartAt: encounter.scheduledStartAt,
    officialMatchCount: encounter.officialMatchCount,
    stageId: encounter.stageId,
  };
}

function encounterMatches(
  plan: FixturePlan,
  encounter: FixtureEncounter,
  createdAt: Date,
): OfficialMatch[] {
  return (encounter.series?.officialMatches ?? []).map((match) => ({
    ...match,
    encounterId: encounter.id,
    organizationId: plan.organizationId,
    competitionId: plan.competitionId,
    status: "scheduled",
    scheduledStartAt: encounter.scheduledStartAt,
    createdAt,
  }));
}

export async function projectFixtureEncounter(
  deps: {
    readonly clock: ClockPort;
    readonly encounters: EncounterScheduleRepository;
    readonly matches: OfficialMatchRepository;
  },
  plan: FixturePlan,
  encounter: FixtureEncounter,
): Promise<void> {
  const snapshot = encounterSnapshot(plan, encounter);
  if (!snapshot) return;
  await deps.encounters.upsert(snapshot);
  if (!encounter.series) return;
  await deps.matches.upsertMany(encounterMatches(plan, encounter, deps.clock.now()));
}

/** Two writes for the whole plan; the matches reference their Encounter's snapshot. */
export async function projectFixturePlan(
  deps: {
    readonly clock: ClockPort;
    readonly encounters: EncounterScheduleRepository;
    readonly matches: OfficialMatchRepository;
  },
  plan: FixturePlan,
): Promise<void> {
  const encounters = concreteEncounters(plan);
  const createdAt = deps.clock.now();
  await deps.encounters.upsertMany(
    encounters.flatMap((encounter) => encounterSnapshot(plan, encounter) ?? []),
  );
  await deps.matches.upsertMany(
    encounters.flatMap((encounter) => encounterMatches(plan, encounter, createdAt)),
  );
}

export async function unprojectFixturePlan(
  deps: {
    readonly encounters: EncounterScheduleRepository;
    readonly matches: OfficialMatchRepository;
  },
  plan: FixturePlan,
): Promise<void> {
  const encounterIds: EncounterId[] = concreteEncounters(plan).map((encounter) => encounter.id);
  await Promise.all([
    deps.encounters.deleteByEncounterIds(encounterIds),
    deps.matches.voidByEncounterIds(encounterIds),
  ]);
}
