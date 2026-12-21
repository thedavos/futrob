import type { PlayerGameProfileDto } from "@futrob/api-contracts";

export type MatchOutcome = PlayerGameProfileDto["evolution"][number]["outcome"];
export type AttributeCategory = PlayerGameProfileDto["attributes"][number];
export type RatingEvolutionView = "empty" | "unavailable" | "ready";

export function playedMatchCount(summary: PlayerGameProfileDto["summary"]): number {
  return summary.wins + summary.draws + summary.losses;
}

export function winPercent(summary: PlayerGameProfileDto["summary"]): number | null {
  const total = playedMatchCount(summary);
  if (total === 0) return null;
  return Math.round((summary.wins / total) * 100);
}

export function ratingEvolutionView(
  evolution: PlayerGameProfileDto["evolution"],
): RatingEvolutionView {
  if (evolution.length === 0) return "empty";
  if (evolution.every((point) => point.rating === null)) return "unavailable";
  return "ready";
}

export function lastOutcomes(
  evolution: PlayerGameProfileDto["evolution"],
  count: number,
): readonly MatchOutcome[] {
  return evolution.slice(-count).map((point) => point.outcome);
}

export type OutcomeSplit = {
  readonly wins: number;
  readonly draws: number;
  readonly losses: number;
  readonly unknowns: number;
};

export function outcomeSplit(outcomes: readonly MatchOutcome[]): OutcomeSplit {
  let wins = 0;
  let draws = 0;
  let losses = 0;
  let unknowns = 0;
  for (const outcome of outcomes) {
    switch (outcome) {
      case "win":
        wins += 1;
        break;
      case "draw":
        draws += 1;
        break;
      case "loss":
        losses += 1;
        break;
      case "unknown":
        unknowns += 1;
        break;
      default: {
        const _exhaustive: never = outcome;
        return _exhaustive;
      }
    }
  }
  return { wins, draws, losses, unknowns };
}

export function lastOutcomeSplit(
  evolution: PlayerGameProfileDto["evolution"],
  count: number,
): OutcomeSplit {
  return outcomeSplit(lastOutcomes(evolution, count));
}

export function formOutcomeSplit(
  summary: PlayerGameProfileDto["summary"],
  evolution: PlayerGameProfileDto["evolution"],
): OutcomeSplit {
  return {
    wins: summary.wins,
    draws: summary.draws,
    losses: summary.losses,
    unknowns: outcomeSplit(evolution.map((point) => point.outcome)).unknowns,
  };
}

export function primaryClubName(profile: PlayerGameProfileDto): string | null {
  return profile.byTeam[0]?.clubName ?? null;
}

export function defaultAttributeCategory(
  attributes: PlayerGameProfileDto["attributes"],
): AttributeCategory | null {
  return attributes.find((attribute) => attribute.category === "attack") ?? attributes[0] ?? null;
}

export function attributeExtremes(attributes: PlayerGameProfileDto["attributes"]): {
  readonly strength: AttributeCategory;
  readonly toImprove: AttributeCategory;
} | null {
  const strength = attributeByHighestScore(attributes);
  const toImprove = attributeByLowestScore(attributes);
  if (strength === null || toImprove === null) return null;
  if (strength.category === toImprove.category) return null;
  return { strength, toImprove };
}

function attributeByHighestScore(
  attributes: PlayerGameProfileDto["attributes"],
): AttributeCategory | null {
  return pickAttribute(attributes, (best, next) => next.score > best.score);
}

function attributeByLowestScore(
  attributes: PlayerGameProfileDto["attributes"],
): AttributeCategory | null {
  return pickAttribute(attributes, (best, next) => next.score < best.score);
}

function pickAttribute(
  attributes: PlayerGameProfileDto["attributes"],
  preferNext: (current: AttributeCategory, next: AttributeCategory) => boolean,
): AttributeCategory | null {
  const first = attributes[0];
  if (first === undefined) return null;
  return attributes.reduce((current, next) => (preferNext(current, next) ? next : current), first);
}

export const CHART_COLORS = {
  grid: "var(--border)",
  axis: "var(--muted-foreground)",
  radarFill: "color-mix(in oklab, var(--primary) 18%, transparent)",
  radarStroke: "var(--primary)",
} as const;
