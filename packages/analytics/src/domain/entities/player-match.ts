/** Neutral inputs for personal analytics. `apps/api` maps the provider window onto them. */

export type PlayerRole = "attack" | "midfield" | "defense" | "goalkeeper" | "unknown";
export type MatchOutcome = "win" | "draw" | "loss" | "unknown";

/** One player's observed line. `null` means the provider did not report it; a real zero stays 0. */
export interface PlayerMatchLine {
  readonly playerId: string;
  readonly displayName: string;
  readonly position: string | null;
  readonly role: PlayerRole;
  readonly goals: number | null;
  readonly assists: number | null;
  readonly shots: number | null;
  readonly passAttempts: number | null;
  readonly passesMade: number | null;
  readonly tackleAttempts: number | null;
  readonly tacklesMade: number | null;
  readonly saves: number | null;
  readonly yellowCards: number | null;
  readonly redCards: number | null;
  readonly isMvp: boolean | null;
  readonly rating: number | null;
}

export interface PlayerWindowMatch {
  readonly providerKey: string;
  readonly externalMatchId: string;
  readonly occurredAt: Date;
  readonly outcome: MatchOutcome;
  readonly opponentName: string;
  /** `null` when the provider sent no score; `outcome` is then `unknown`. */
  readonly goalsFor: number | null;
  readonly goalsAgainst: number | null;
  /** `null` when the player did not appear, or when `lineupMissing` hides whether they did. */
  readonly own: PlayerMatchLine | null;
  /** The club's lineup is absent, so the player's participation cannot be known. */
  readonly lineupMissing: boolean;
  /** Same-club players other than the player's own linked accounts. Never opponents. */
  readonly teammates: readonly PlayerMatchLine[];
}

export type PlayedMatch = PlayerWindowMatch & { readonly own: PlayerMatchLine };

export interface AppearanceLine {
  readonly occurredAt: Date;
  readonly outcome: MatchOutcome;
  readonly line: PlayerMatchLine;
}

export type RadarAttributeKey = "attack" | "pass" | "defense" | "impact" | "discipline";

export interface RadarAttribute {
  readonly attribute: RadarAttributeKey;
  /** 0–100 on the Futrob radar scale; `null` when no underlying metric was reported. */
  readonly score: number | null;
}

/** The existing Futrob radar, supplied by the composition so both players share one formula. */
export type RadarScorer = (appearances: readonly AppearanceLine[]) => readonly RadarAttribute[];
