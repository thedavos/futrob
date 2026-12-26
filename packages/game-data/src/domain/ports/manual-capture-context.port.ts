import type {
  ActorId,
  CompetitionId,
  EncounterId,
  OrganizationId,
  TeamId,
} from "@futrob/shared-kernel";
import type { ProviderMatch } from "../entities/provider-match.ts";

export interface ManualCaptureTeam {
  readonly teamId: TeamId;
  readonly name: string;
}

/** What game-data needs to know of an Encounter before it stores a score for it. */
export interface ManualCaptureEncounter {
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
  readonly encounterId: EncounterId;
  readonly home: ManualCaptureTeam;
  readonly away: ManualCaptureTeam;
  /** One entry per official slot, in slot order. */
  readonly slots: readonly { readonly officialSlot: 1 | 2; readonly scheduledStartAt: Date }[];
  readonly game: ProviderMatch["game"];
  /** True when the competition declares `manual` as its result source (ADR-0035). */
  readonly resultSourceIsManual: boolean;
  readonly playerStatsEnabled: boolean;
}

export interface ManualCaptureEncounterReader {
  /** Null when it does not exist, belongs to another organization or has a Team undecided. */
  read(
    organizationId: OrganizationId,
    encounterId: EncounterId,
  ): Promise<ManualCaptureEncounter | null>;
}

export interface ManualCapturePlayer {
  readonly playerProfileId: string;
  /** The game account the player declared; null when there is none. */
  readonly displayName: string | null;
}

export interface ManualCaptureRosterReader {
  listPlayers(input: {
    readonly organizationId: OrganizationId;
    readonly competitionId: CompetitionId;
    readonly teamId: TeamId;
  }): Promise<readonly ManualCapturePlayer[]>;
}

/** Who may type in a result: the same people who may propose or approve it in results. */
export interface ManualCaptureAuthorityPort {
  /** `actingTeamId` null asks for the operator's authority. */
  canCapture(input: {
    readonly actorId: ActorId;
    readonly encounter: ManualCaptureEncounter;
    readonly actingTeamId: TeamId | null;
  }): Promise<boolean>;
  canRead(input: {
    readonly actorId: ActorId;
    readonly encounter: ManualCaptureEncounter;
  }): Promise<boolean>;
}
