import type {
  GetMyPlayerCardResponse,
  GetMyPlayerInsightsResponse,
  GetMyTeammateComparisonResponse,
} from "@futrob/api-contracts";
import {
  getMyPlayerCardResponseSchema,
  getMyPlayerInsightsResponseSchema,
  getMyTeammateComparisonResponseSchema,
} from "@futrob/api-contracts";
import type {
  PlayerCardOutcome,
  PlayerInsightsOutcome,
  PlayerInsightsScope,
  TeammateComparisonOutcome,
} from "@/application/analytics/player-insights.flow.ts";

type Period = { readonly from: Date; readonly to: Date };

function periodDto(period: Period) {
  return { from: period.from.toISOString(), to: period.to.toISOString() };
}

function scopeDto({ requestedPeriod, coverage }: PlayerInsightsScope, observed: Period | null) {
  return {
    requestedPeriod: requestedPeriod && periodDto(requestedPeriod),
    observedPeriod: observed && periodDto(observed),
    coverage: {
      ...coverage,
      gaps: [...coverage.gaps],
      windowStartsAt: coverage.windowStartsAt?.toISOString() ?? null,
    },
  };
}

function streakDto<T extends { readonly from: Date | null; readonly to: Date | null }>(
  streak: T | null,
) {
  return (
    streak && {
      ...streak,
      from: streak.from?.toISOString() ?? null,
      to: streak.to?.toISOString() ?? null,
    }
  );
}

function streakSummaryDto<
  T extends { readonly from: Date | null; readonly to: Date | null },
>(summary: {
  readonly current: T | null;
  readonly longest: T | null;
  readonly sampleCount: number;
}) {
  return {
    sampleCount: summary.sampleCount,
    current: streakDto(summary.current),
    longest: streakDto(summary.longest),
  };
}

/** The response schemas drop anything the contract does not name. */
export function toPlayerInsightsDto(outcome: PlayerInsightsOutcome): GetMyPlayerInsightsResponse {
  if (outcome.status !== "ready") return outcome;
  const { observedPeriod, radar, report, findings, chemistry, streaks, consistency } =
    outcome.insights;
  const findingDto = (finding: (typeof findings.strengths)[number]) => ({
    ...finding,
    period: periodDto(finding.period),
  });
  return getMyPlayerInsightsResponseSchema.parse({
    status: "ready",
    scope: scopeDto(outcome.scope, observedPeriod),
    radar,
    report: {
      ...report,
      bestMatch: report.bestMatch && {
        ...report.bestMatch,
        occurredAt: report.bestMatch.occurredAt.toISOString(),
      },
    },
    findings: {
      ...findings,
      strengths: findings.strengths.map(findingDto),
      opportunities: findings.opportunities.map(findingDto),
    },
    chemistry: {
      ...chemistry,
      teammates: chemistry.teammates.map((teammate) => ({
        ...teammate,
        lastSharedAt: teammate.lastSharedAt.toISOString(),
      })),
    },
    streaks:
      streaks.status === "ready"
        ? {
            ...streaks,
            wins: streakSummaryDto(streaks.wins),
            scoring: streakSummaryDto(streaks.scoring),
            assisting: streakSummaryDto(streaks.assisting),
          }
        : streaks,
    consistency,
  });
}

export function toTeammateComparisonDto(
  outcome: TeammateComparisonOutcome,
): GetMyTeammateComparisonResponse {
  if (outcome.status !== "compared") return outcome;
  const { comparison, scope } = outcome;
  if (comparison.status !== "ready") {
    return { status: comparison.status, scope: scopeDto(scope, null) };
  }
  return getMyTeammateComparisonResponseSchema.parse({
    ...comparison,
    scope: scopeDto(scope, comparison.sharedPeriod),
    sharedPeriod: periodDto(comparison.sharedPeriod),
  });
}

export function toPlayerCardDto(outcome: PlayerCardOutcome): GetMyPlayerCardResponse {
  if (outcome.status !== "ready") return outcome;
  const { card, scope } = outcome;
  return getMyPlayerCardResponseSchema.parse({
    status: "ready",
    scope: scopeDto(scope, card.period),
    card: { ...card, period: card.period && periodDto(card.period) },
  });
}
