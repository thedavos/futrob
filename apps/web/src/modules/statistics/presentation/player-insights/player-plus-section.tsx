import { lazy, Suspense } from "react";
import type { GetMyGameProfileQuery } from "@futrob/api-contracts";
import {
  PlayerPlanCard,
  type usePlayerPlan,
} from "@/modules/billing/presentation/player-plan-card.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { PlayerComparisonPreview } from "../player-profile/player-comparison-preview.tsx";
import { PlayerComparison } from "../player-profile/player-comparison.tsx";
import { PlayerProfilePeriodFilter } from "../player-profile/player-profile-period-filter.tsx";
import type { PlayerStatisticsCalendarRange } from "../player-profile/player-statistics-period.ts";
import type { usePlayerStatisticsProfile } from "../statistics-queries.ts";
import { InsightsLoading } from "./insights-notices.tsx";
import { useProtectedInsightsCache, usePlayerInsightsScope } from "./player-insights-queries.ts";

const PlayerInsightsPanel = lazy(() =>
  import("./player-insights-panel.tsx").then((module) => ({
    default: module.PlayerInsightsPanel,
  })),
);

/** The only place of the page that reads Player Plus data: offer, comparison and analysis. */
export function PlayerPlusSection({
  plan,
  profile: { data, profileQuery, insights, comparisonFailure },
  query,
  account,
  period,
  dateFormat,
  onPeriodChange,
}: {
  readonly plan: ReturnType<typeof usePlayerPlan>;
  readonly profile: ReturnType<typeof usePlayerStatisticsProfile>;
  readonly query: GetMyGameProfileQuery;
  readonly account: string | null;
  readonly period: PlayerStatisticsCalendarRange;
  readonly dateFormat: Intl.DateTimeFormat;
  readonly onPeriodChange: (next: PlayerStatisticsCalendarRange) => void;
}) {
  const { t } = useI18n();
  const active = plan.isSuccess && plan.data.active;
  useProtectedInsightsCache(
    plan.isSuccess ? (plan.data.active ? "granted" : "denied") : "unknown",
    account,
  );
  const scope = usePlayerInsightsScope({
    period: query,
    account,
    active,
    ready: data?.status === "ready" && !profileQuery.isPlaceholderData,
  });
  // Access is unknown after a failed poll: the analysis is not asked for, so it is not loading.
  const accessFailure = plan.isError ? (
    <RetryAlert
      message={t("plus.accessError")}
      retry={() => void plan.refetch()}
      t={t}
      variant="warning"
    />
  ) : null;
  return (
    <PlayerPlanCard
      preview={<PlayerComparisonPreview />}
      plan={plan}
      hasComparison={insights?.status === "ready"}
    >
      {accessFailure}
      {insights ? (
        <PlayerComparison
          insights={insights}
          periodFilter={
            <PlayerProfilePeriodFilter
              dateFormat={dateFormat}
              onApply={onPeriodChange}
              range={period}
              t={t}
              label={t("plus.expand")}
            />
          }
        />
      ) : null}
      {comparisonFailure ? (
        <RetryAlert
          message={t("plus.comparisonError")}
          variant="warning"
          retry={() => void comparisonFailure.refetch()}
          t={t}
        />
      ) : null}
      {!accessFailure && data?.status === "ready" && query.externalClubId !== undefined ? (
        <Suspense fallback={<InsightsLoading label={t("insights.loading")} />}>
          <PlayerInsightsPanel
            scope={scope}
            matchSearch={{ club: query.externalClubId, ...period }}
          />
        </Suspense>
      ) : null}
    </PlayerPlanCard>
  );
}
