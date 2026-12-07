import {
  err,
  ok,
  type ActorId,
  type AuthorizationPort,
  type ClockPort,
  type CompetitionId,
  type EventPublisherPort,
  type OrganizationId,
  type Result,
  type TeamId,
  type TransactionPort,
} from "@futrob/shared-kernel";
import type { FixtureGenerationSpec, FixturePlan } from "../domain/entities/fixture-plan.ts";
import {
  FixtureAuthorizationForbidden,
  FixtureGenerationConflict,
  FixtureSeedConflict,
  FixtureSourceNotFound,
  FixtureSourceNotPublished,
  FixtureSupersedeConflict,
  InvalidFixtureConfiguration,
  type GenerateCompetitionFixtureError,
} from "../domain/errors/fixture.errors.ts";
import type { EncounterMutationLockPort } from "../domain/ports/encounter-mutation-lock.port.ts";
import type { EncounterOpenSelectionPort } from "../domain/ports/encounter-open-selection.port.ts";
import type { EncounterScheduleRepository } from "../domain/ports/encounter-schedule.repository.ts";
import type { FixtureOccupancyGuardPort } from "../domain/ports/fixture-editing.ports.ts";
import type {
  CompetitionFixtureSourcePort,
  CompetitionFixtureSourceSnapshot,
  FixturePlanRepository,
} from "../domain/ports/fixture-plan.repository.ts";
import type { OfficialMatchRepository } from "../domain/ports/official-match.repository.ts";
import { planEncounters } from "../domain/policies/edit-fixture-encounter.ts";
import { generateFixturePlan } from "../domain/policies/generate-fixture-plan.ts";
import { defaultSwissRoundCount, maxSwissRoundCount } from "../domain/policies/pair-swiss-round.ts";
import { withOpeningAdvancement } from "../domain/policies/reconcile-fixture-advancement.ts";
import { ENCOUNTER_PERMISSION } from "../domain/policies/encounter-permissions.ts";
import { withLocks } from "./apply-fixture-advancement.ts";
import { encounterCreatedEvents } from "./encounter-created-events.ts";
import { projectFixturePlan, unprojectFixturePlan } from "./project-fixture-encounters.ts";

export interface GenerateCompetitionFixtureInput {
  readonly actorId: ActorId;
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
  readonly generationVersion: number;
  readonly startsAt: Date;
  readonly roundIntervalDays: number;
  readonly homeAndAway: boolean;
  readonly seed?: readonly TeamId[];
  readonly groups?: {
    readonly count: number;
    readonly qualifiersPerGroup: number;
  };
  readonly playoffs?: {
    readonly teamCount: number;
  };
  readonly swiss?: {
    readonly rounds: number;
  };
  readonly requestId?: string;
}

export class GenerateCompetitionFixtureUseCase {
  constructor(
    private readonly deps: {
      readonly authorization: AuthorizationPort;
      readonly clock: ClockPort;
      readonly encounters: EncounterScheduleRepository;
      readonly eventPublisher: EventPublisherPort;
      readonly fixtures: FixturePlanRepository;
      readonly matches: OfficialMatchRepository;
      readonly mutationLock: EncounterMutationLockPort;
      readonly occupancy: FixtureOccupancyGuardPort;
      readonly openSelections: EncounterOpenSelectionPort;
      readonly source: CompetitionFixtureSourcePort;
      readonly transaction: TransactionPort;
    },
  ) {}

  /**
   * The fixture `execute` would save for the same input, under the same checks, without saving,
   * replacing or announcing anything. Whether an existing fixture may be replaced is only known
   * when generating.
   */
  preview(
    input: GenerateCompetitionFixtureInput,
  ): Promise<Result<FixturePlan, GenerateCompetitionFixtureError>> {
    return this.candidate(input);
  }

  async execute(
    input: GenerateCompetitionFixtureInput,
  ): Promise<Result<FixturePlan, GenerateCompetitionFixtureError>> {
    const prepared = await this.candidate(input);
    if (prepared.isErr()) return err(prepared.error);
    const candidate = prepared.value;

    return this.deps.transaction.runInTransaction(async () => {
      const existing = await this.deps.fixtures.findByGenerationVersion(
        input.organizationId,
        input.competitionId,
        input.generationVersion,
      );
      if (existing) {
        return existing.generationFingerprint === candidate.generationFingerprint
          ? ok(existing)
          : generationConflict();
      }

      const previous = await this.deps.fixtures.listActive(
        input.organizationId,
        input.competitionId,
      );
      // Only a team-vs-team Encounter can hold a selection; its lock keeps one from being
      // approved between the check below and the cancellation.
      const previousEncounters = previous.flatMap((plan) => [...planEncounters(plan)]);
      const negotiable = previousEncounters
        .filter((encounter) => encounter.series)
        .map((encounter) => encounter.id)
        .sort();
      return withLocks(this.deps.mutationLock, negotiable, async () => {
        if (
          previousEncounters.length > 0 &&
          (await this.deps.occupancy.hasApprovedOfficialResult(
            previousEncounters.map((encounter) => encounter.id),
          ))
        ) {
          return err(
            new FixtureSupersedeConflict({
              code: "scheduling.fixture_supersede_conflict",
              message: "A fixture with approved official results cannot be replaced",
            }),
          );
        }

        const saved = await this.deps.fixtures.save(candidate);
        if (
          !saved.created &&
          saved.plan.generationFingerprint !== candidate.generationFingerprint
        ) {
          return generationConflict();
        }
        if (saved.created) {
          await this.deps.fixtures.markSuperseded(
            input.organizationId,
            input.competitionId,
            saved.plan.id,
          );
          // A replaced Encounter is never played: its open selection is voided while its
          // snapshot still exists, so Results closes the negotiation and any dispute with it.
          for (const encounterId of negotiable) {
            await this.deps.openSelections.cancelOpen({
              organizationId: input.organizationId,
              competitionId: input.competitionId,
              encounterId,
              actorId: input.actorId,
              reason: `Fixture replaced by generation ${input.generationVersion}`,
            });
          }
          await Promise.all(previous.map((plan) => unprojectFixturePlan(this.deps, plan)));
          await projectFixturePlan(this.deps, saved.plan);
          await this.deps.eventPublisher.publishMany(
            encounterCreatedEvents(
              saved.plan,
              [...planEncounters(saved.plan)],
              this.deps.clock.now(),
              input.requestId,
            ),
          );
        }
        return ok(saved.plan);
      });
    });
  }

  private async candidate(
    input: GenerateCompetitionFixtureInput,
  ): Promise<Result<FixturePlan, GenerateCompetitionFixtureError>> {
    const decision = await this.deps.authorization.decide({
      actorId: input.actorId,
      permission: ENCOUNTER_PERMISSION.scheduleManage,
      scope: {
        organizationId: input.organizationId,
        competitionId: input.competitionId,
      },
    });
    if (!decision.allowed) {
      return err(
        new FixtureAuthorizationForbidden({
          code: "authorization.forbidden",
          message: "Cannot generate this competition fixture",
          permission: ENCOUNTER_PERMISSION.scheduleManage,
        }),
      );
    }
    const source = await this.deps.source.load(input);
    if (
      !source ||
      source.organizationId !== input.organizationId ||
      source.competitionId !== input.competitionId
    ) {
      return err(
        new FixtureSourceNotFound({
          code: "scheduling.fixture_source_not_found",
          message: "Competition fixture source not found",
          competitionId: input.competitionId,
        }),
      );
    }
    if (source.status !== "published") {
      return err(
        new FixtureSourceNotPublished({
          code: "scheduling.fixture_source_not_published",
          message: "Only a published competition can generate a fixture",
          competitionId: input.competitionId,
        }),
      );
    }

    const spec = buildSpec(input, source);
    if (spec instanceof InvalidFixtureConfiguration || spec instanceof FixtureSeedConflict) {
      return err(spec);
    }
    return ok(
      withOpeningAdvancement(generateFixturePlan(spec), {
        standingPoints: source.standingPoints,
        advancedResolutionMode: source.resolutionModes.knockout,
      }),
    );
  }
}

function generationConflict(): Result<never, FixtureGenerationConflict> {
  return err(
    new FixtureGenerationConflict({
      code: "scheduling.fixture_generation_conflict",
      message: "This generation version was already used with a different fixture spec",
    }),
  );
}

function buildSpec(
  input: GenerateCompetitionFixtureInput,
  source: CompetitionFixtureSourceSnapshot,
): FixtureGenerationSpec | InvalidFixtureConfiguration | FixtureSeedConflict {
  const participants = source.approvedParticipants;
  const participantSet = new Set(participants);
  const seed = input.seed ? [...input.seed] : [...participants];
  const validSeed = new Set(seed).size === seed.length;
  // A seed names the Teams its sender saw, e.g. in a preview; approvals since then make it stale.
  if (
    validSeed &&
    (seed.length !== participants.length || !seed.every((teamId) => participantSet.has(teamId)))
  ) {
    return new FixtureSeedConflict({
      code: "scheduling.fixture_seed_conflict",
      message: "The approved Teams changed since this seed was taken",
    });
  }
  const commonIsValid =
    participants.length >= 2 &&
    participantSet.size === participants.length &&
    validSeed &&
    Number.isInteger(input.generationVersion) &&
    input.generationVersion > 0 &&
    Number.isInteger(input.roundIntervalDays) &&
    input.roundIntervalDays > 0 &&
    Number.isFinite(input.startsAt.getTime()) &&
    isIanaTimeZone(source.timeZone);
  if (!commonIsValid)
    return invalid("Fixture participants, seed, version, cadence, or time zone are invalid");

  if (source.format === "groups-knockout") {
    const count = input.groups?.count ?? 0;
    const qualifiers = input.groups?.qualifiersPerGroup ?? 0;
    const smallestGroup = Math.floor(participants.length / count);
    if (
      !Number.isInteger(count) ||
      count < 2 ||
      count > Math.floor(participants.length / 2) ||
      !Number.isInteger(qualifiers) ||
      qualifiers < 1 ||
      qualifiers > smallestGroup
    ) {
      return invalid("Groups require at least two Teams each and a valid qualifier count");
    }
  }

  if (source.format === "league-playoffs") {
    const teamCount = input.playoffs?.teamCount ?? 0;
    if (!Number.isInteger(teamCount) || teamCount < 2 || teamCount > participants.length) {
      return invalid("Playoffs require between two Teams and the competition participant count");
    }
  }

  if (input.swiss && source.format !== "swiss") {
    return invalid("Only a Swiss fixture takes a number of rounds");
  }
  let swiss: FixtureGenerationSpec["swiss"];
  if (source.format === "swiss") {
    const rounds = input.swiss?.rounds ?? defaultSwissRoundCount(participants.length);
    if (input.homeAndAway) return invalid("A Swiss fixture has no return legs");
    if (
      !Number.isInteger(rounds) ||
      rounds < 1 ||
      rounds > maxSwissRoundCount(participants.length)
    ) {
      return invalid("Swiss rounds must be between one and half the Teams, rounded up");
    }
    swiss = { rounds };
  }

  const spec = {
    organizationId: source.organizationId,
    competitionId: source.competitionId,
    generationVersion: input.generationVersion,
    rulesVersion: source.rulesVersion,
    format: source.format,
    timeZone: source.timeZone,
    startsAt: input.startsAt,
    roundIntervalDays: input.roundIntervalDays,
    officialMatchCounts: source.officialMatchCounts,
    resolutionModes: source.resolutionModes,
    seed,
    homeAndAway: input.homeAndAway,
  };
  if (input.groups) {
    Object.assign(spec, { groups: input.groups });
  }
  if (input.playoffs) {
    Object.assign(spec, { playoffs: input.playoffs });
  }
  if (swiss) {
    Object.assign(spec, { swiss });
  }
  return spec;
}

function invalid(message: string): InvalidFixtureConfiguration {
  return new InvalidFixtureConfiguration({
    code: "scheduling.invalid_fixture_configuration",
    message,
  });
}

function isIanaTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value }).format(0);
    return true;
  } catch {
    return false;
  }
}
