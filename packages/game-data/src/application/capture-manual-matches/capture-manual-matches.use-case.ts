import {
  err,
  ok,
  type ActorId,
  type ClockPort,
  type EncounterId,
  type IdGeneratorPort,
  type OrganizationId,
  type Result,
  type TeamId,
} from "@futrob/shared-kernel";
import type { ManualMatchCapture } from "../../domain/entities/manual-match-capture.ts";
import type { CaptureManualMatchesError } from "../../domain/errors/manual-capture.errors.ts";
import {
  normalizeManualCapture,
  sameManualScore,
  type ManualSlotInput,
} from "../../domain/policies/manual-capture.ts";
import type {
  ManualCaptureAuthorityPort,
  ManualCaptureEncounter,
  ManualCaptureEncounterReader,
  ManualCaptureRosterReader,
} from "../../domain/ports/manual-capture-context.port.ts";
import type { ManualMatchCaptureRepository } from "../../domain/ports/manual-match-capture.repository.ts";
import { accessManualCaptures } from "../manual-capture-access.ts";

export interface CaptureManualMatchesInput {
  readonly actorId: ActorId;
  readonly organizationId: OrganizationId;
  readonly encounterId: EncounterId;
  /** Team the actor speaks for; null for an operator. */
  readonly actingTeamId: TeamId | null;
  readonly slots: readonly ManualSlotInput[];
}

/**
 * Stores the score of every official slot as candidates. Capturing the same content again
 * returns the stored capture. Callers must hold the Encounter lock, so two identical
 * requests cannot both miss it.
 */
export class CaptureManualMatchesUseCase {
  constructor(
    private readonly deps: {
      readonly encounters: ManualCaptureEncounterReader;
      readonly rosters: ManualCaptureRosterReader;
      readonly authority: ManualCaptureAuthorityPort;
      readonly captures: ManualMatchCaptureRepository;
      readonly ids: IdGeneratorPort;
      readonly clock: ClockPort;
    },
  ) {}

  async execute(
    input: CaptureManualMatchesInput,
  ): Promise<Result<readonly ManualMatchCapture[], CaptureManualMatchesError>> {
    const access = await accessManualCaptures(this.deps.encounters, input, (encounter) =>
      this.deps.authority.canCapture({
        actorId: input.actorId,
        encounter,
        actingTeamId: input.actingTeamId,
      }),
    );
    if (access.isErr()) return err(access.error);
    const encounter = access.value;

    const now = this.deps.clock.now();
    const rosters = await this.rostersFor(encounter, input.slots);
    const normalized = normalizeManualCapture(
      input.slots,
      encounter,
      (teamId) => rosters.get(teamId) ?? new Set(),
      now,
    );
    if (normalized.isErr()) return err(normalized.error);

    const stored = await this.deps.captures.listByEncounter(
      input.organizationId,
      input.encounterId,
    );
    const fresh: ManualMatchCapture[] = [];
    const captures = normalized.value.map((score) => {
      const existing = stored.find((capture) => sameManualScore(capture, score));
      if (existing) return existing;
      const capture: ManualMatchCapture = {
        ...score,
        id: this.deps.ids.generate(),
        organizationId: encounter.organizationId,
        competitionId: encounter.competitionId,
        encounterId: encounter.encounterId,
        game: encounter.game,
        capturedByActorId: input.actorId,
        capturedByTeamId: input.actingTeamId,
        createdAt: now,
      };
      fresh.push(capture);
      return capture;
    });
    if (fresh.length > 0) await this.deps.captures.addMany(fresh);
    return ok(captures);
  }

  private async rostersFor(
    encounter: ManualCaptureEncounter,
    slots: readonly ManualSlotInput[],
  ): Promise<ReadonlyMap<TeamId, ReadonlySet<string>>> {
    if (!slots.some((slot) => (slot.players ?? []).length > 0)) return new Map();
    return new Map(
      await Promise.all(
        [encounter.home.teamId, encounter.away.teamId].map(async (teamId) => {
          const players = await this.deps.rosters.listPlayers({ ...encounter, teamId });
          return [teamId, new Set(players.map((player) => player.playerProfileId))] as const;
        }),
      ),
    );
  }
}
