import type { PlayerGameProfileDto } from "@futrob/api-contracts";

type Summary = PlayerGameProfileDto["summary"];

/** Averages over only the reported appearances do not describe the entire period. */
export function periodAverage(summary: Summary, metric: "rating" | "goals" | "assists") {
  return summary.partial[metric] ? null : summary.averages[metric];
}
