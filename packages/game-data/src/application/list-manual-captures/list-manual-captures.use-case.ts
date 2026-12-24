import {
  err,
  ok,
  type ActorId,
  type EncounterId,
  type OrganizationId,
  type Result,
} from "@futrob/shared-kernel";
import type { ManualMatchCapture } from "../../domain/entities/manual-match-capture.ts";
import type { ManualCaptureAccessError } from "../../domain/errors/manual-capture.errors.ts";
import type {
  ManualCaptureAuthorityPort,
  ManualCaptureEncounter,
  ManualCaptureEncounterReader,
  ManualCapturePlayer,
  ManualCaptureRosterReader,
} from "../../domain/ports/manual-capture-context.port.ts";
import type { ManualMatchCaptureRepository } from "../../domain/ports/manual-match-capture.repository.ts";
import { accessManualCaptures } from "../manual-capture-access.ts";

export interface ManualCapturesView {
  readonly encounter: ManualCaptureEncounter;
  /** Newest first, then by slot. */
  readonly captures: readonly ManualMatchCapture[];
  /**
   * Both rosters, so either captain can record both Teams' scorers and read what the rival
   * recorded. Empty when the competition captures no individual statistics.
   */
  readonly rosters: {
    readonly home: readonly ManualCapturePlayer[];
    readonly away: readonly ManualCapturePlayer[];
  };
}

/** What the people who settle an Encounter's result need to fill in or review a capture. */
export class ListManualCapturesUseCase {
  constructor(
    private readonly deps: {
      readonly encounters: ManualCaptureEncounterReader;
      readonly rosters: ManualCaptureRosterReader;
      readonly authority: ManualCaptureAuthorityPort;
      readonly captures: ManualMatchCaptureRepository;
    },
  ) {}

  async execute(input: {
    readonly actorId: ActorId;
    readonly organizationId: OrganizationId;
    readonly encounterId: EncounterId;
  }): Promise<Result<ManualCapturesView, ManualCaptureAccessError>> {
    const access = await accessManualCaptures(this.deps.encounters, input, (encounter) =>
      this.deps.authority.canRead({ actorId: input.actorId, encounter }),
    );
    if (access.isErr()) return err(access.error);
    const encounter = access.value;
    const players = (side: "home" | "away") =>
      encounter.playerStatsEnabled
        ? this.deps.rosters.listPlayers({ ...encounter, teamId: encounter[side].teamId })
        : [];
    const [captures, home, away] = await Promise.all([
      this.deps.captures.listByEncounter(input.organizationId, input.encounterId),
      players("home"),
      players("away"),
    ]);
    return ok({ encounter, captures, rosters: { home, away } });
  }
}
