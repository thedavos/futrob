import type {
  ActorId,
  CompetitionId,
  EncounterId,
  OrganizationId,
  TeamId,
} from "@futrob/shared-kernel";
import type { ProviderMatch, ProviderPlayerMatchStats } from "./provider-match.ts";

/** What a person records for one player who took part in a match. */
export interface ManualPlayerLine {
  readonly playerProfileId: string;
  readonly teamId: TeamId;
  readonly goals: number;
  readonly assists: number;
  readonly yellowCards: number;
  readonly redCards: number;
}

export interface ManualMatchTeam {
  readonly teamId: TeamId;
  readonly name: string;
  readonly goals: number;
}

/**
 * The score of one official slot typed in by a captain or an operator (ADR-0035). Immutable,
 * like any observation: a correction is another capture. It is only a candidate; nothing
 * competitive changes until results approves a selection that references it.
 */
export interface ManualMatchCapture {
  /** `externalId` of its `{ providerKey: "manual" }` reference. */
  readonly id: string;
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
  readonly encounterId: EncounterId;
  readonly officialSlot: 1 | 2;
  readonly home: ManualMatchTeam;
  readonly away: ManualMatchTeam;
  /** Players who took part, home first; empty when nobody recorded individual statistics. */
  readonly players: readonly ManualPlayerLine[];
  readonly game: ProviderMatch["game"];
  /** Scheduled start of the slot when it was captured. */
  readonly occurredAt: Date;
  readonly capturedByActorId: ActorId;
  /** Null when an operator captured it. */
  readonly capturedByTeamId: TeamId | null;
  readonly createdAt: Date;
}

/**
 * The neutral observation the rest of the product reads. Teams stand for their own clubs and
 * players for their own profiles. Everything a person does not record is unknown (`null`),
 * never zero.
 */
export function manualCaptureToProviderMatch(capture: ManualMatchCapture): ProviderMatch {
  const side = (team: ManualMatchTeam) => ({
    externalClubId: team.teamId,
    name: team.name,
    goals: team.goals,
    imageUrl: null,
  });
  return {
    id: capture.id,
    officialSlot: capture.officialSlot,
    provider: { key: "manual", externalMatchId: capture.id },
    game: capture.game,
    occurredAt: capture.occurredAt,
    home: side(capture.home),
    away: side(capture.away),
    players: capture.players.map(toProviderPlayer),
    metadata: {
      durationSeconds: null,
      wasDisconnected: false,
      winnerByForfeit: false,
      completeness: "complete",
    },
  };
}

function toProviderPlayer(line: ManualPlayerLine): ProviderPlayerMatchStats {
  return {
    externalPlayerId: line.playerProfileId,
    // No name is copied, so deleting the account leaves none behind; readers resolve it.
    displayName: line.playerProfileId,
    externalClubId: line.teamId,
    position: null,
    minutesPlayed: null,
    goals: line.goals,
    assists: line.assists,
    shots: null,
    passAttempts: null,
    passesMade: null,
    tackleAttempts: null,
    tacklesMade: null,
    saves: null,
    yellowCards: line.yellowCards,
    redCards: line.redCards,
    isMvp: null,
    rating: null,
  };
}
