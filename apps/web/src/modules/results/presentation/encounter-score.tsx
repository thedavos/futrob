import type { EncounterMatchScoreDto } from "@futrob/api-contracts";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, vis } from "@futrob/ui";
import { MatchScore } from "@/shared/presentation/match-score.tsx";

const styles = stylex.create({
  series: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    flexWrap: "wrap",
    gap: "0.25rem",
  },
});

/** «2–1», or «2–1 · 0–0» when the Encounter has two approved official matches. */
export function formatEncounterScore(score: readonly EncounterMatchScoreDto[]): string {
  return score.map((match) => `${match.homeGoals}–${match.awayGoals}`).join(" · ");
}

/**
 * Compact official score pill: muted surface, tabular numerals, leading goal in primary lime.
 * The spoken `label` is real (visually hidden) text, so a link with its own `aria-label` can
 * announce it by listing the pill's `id` in `aria-describedby`.
 */
export function EncounterScorePill({
  id,
  label,
  score,
}: {
  readonly id?: string;
  readonly label: string;
  readonly score: readonly EncounterMatchScoreDto[];
}) {
  return (
    <span id={id}>
      <span {...applyStyles(vis.srOnly)}>{label}</span>
      <span aria-hidden="true" {...applyStyles(styles.series)}>
        {score.map((match, index) => (
          <MatchScore key={index} home={match.homeGoals} away={match.awayGoals} size="inline" />
        ))}
      </span>
    </span>
  );
}
