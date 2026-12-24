export type WindowCoverageGap =
  /** A match type failed to load from the provider. */
  | "provider_error"
  /** At least one match in the period has no lineup for the club. */
  | "missing_lineups"
  /** The oldest match the provider returned is later than the start of the period. */
  | "starts_after_period";

export interface WindowCoverage {
  readonly status: "complete" | "partial";
  readonly gaps: readonly WindowCoverageGap[];
  readonly missingLineups: number;
  /** Oldest club match the provider returned, before the period filter. */
  readonly windowStartsAt: Date | null;
}

/**
 * How much of the requested period the recent window can vouch for. Without a period the
 * window itself is the scope, so where it starts is not a gap.
 */
export function assessWindowCoverage(input: {
  readonly periodStart: Date | null;
  readonly windowStartsAt: Date | null;
  readonly providerFailed: boolean;
  readonly missingLineups: number;
}): WindowCoverage {
  const { periodStart, windowStartsAt } = input;
  const gaps: WindowCoverageGap[] = [];
  if (input.providerFailed) gaps.push("provider_error");
  if (input.missingLineups > 0) gaps.push("missing_lineups");
  if (periodStart && (!windowStartsAt || windowStartsAt.getTime() > periodStart.getTime())) {
    gaps.push("starts_after_period");
  }
  return {
    status: gaps.length === 0 ? "complete" : "partial",
    gaps,
    missingLineups: input.missingLineups,
    windowStartsAt,
  };
}
