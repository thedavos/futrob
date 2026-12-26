import { useState, type ReactNode } from "react";
import {
  applyStyles,
  Caption,
  Tabs,
  TabsContent,
  TabsIndicator,
  TabsList,
  TabsTrigger,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { ConsistencySection } from "./consistency-section.tsx";
import { CoverageNotice, InsightsLoading, InsightsRefused } from "./insights-notices.tsx";
import { DEFAULT_CARD_DESIGN, PlayerCardSection } from "./player-card-section.tsx";
import {
  insightsRefusal,
  usePlayerInsightsQuery,
  type PlayerInsightsScope,
} from "./player-insights-queries.ts";
import { styles } from "./player-insights.styles.ts";
import { ReportSection, type MatchSearch, type ReadyInsights } from "./report-section.tsx";
import type { ChosenTeammate } from "./teammate-comparison.tsx";
import { TeammatesSection } from "./teammates-section.tsx";

/**
 * Player Plus analysis under the five-against-five comparison. It owns its reads and failures,
 * so nothing here can hide the free statistics of the page.
 */
export function PlayerInsightsPanel({
  scope,
  matchSearch,
}: {
  readonly scope: PlayerInsightsScope;
  readonly matchSearch: MatchSearch;
}) {
  const { t } = useI18n();
  const insights = usePlayerInsightsQuery(scope);
  const [chosen, setChosen] = useState<ChosenTeammate | null>(null);
  const [design, setDesign] = useState(DEFAULT_CARD_DESIGN);
  const refusal = insightsRefusal(insights.error);
  if (refusal) {
    return <InsightsRefused reason={refusal} onRecheck={() => void insights.refetch()} />;
  }
  const { data } = insights;
  if (data && data.status !== "ready") {
    return (
      <Caption>
        {t(
          data.status === "needs_club"
            ? "player.statistics.needsClub.title"
            : "player.statistics.needsGameAccount.title",
        )}
      </Caption>
    );
  }
  if (data?.report.matches === 0) {
    return (
      <div {...applyStyles(styles.stack)}>
        <Caption>
          {t(
            data.scope.coverage.status === "partial"
              ? "insights.emptyPartial"
              : "insights.emptyPeriod",
          )}
        </Caption>
        <CoverageNotice scope={data.scope} />
      </div>
    );
  }
  const analysis = (render: (ready: ReadyInsights) => ReactNode) => {
    if (data) {
      return (
        <>
          {insights.isError ? (
            <RetryAlert
              variant="warning"
              message={t("insights.refreshError")}
              retry={() => void insights.refetch()}
              t={t}
            />
          ) : null}
          <CoverageNotice scope={data.scope} />
          {render(data)}
        </>
      );
    }
    return insights.isError ? (
      <RetryAlert message={t("insights.error")} retry={() => void insights.refetch()} t={t} />
    ) : (
      <InsightsLoading label={t("insights.loading")} />
    );
  };
  return (
    <Tabs defaultValue="report" className={styles.root}>
      <TabsList aria-label={t("insights.tabs.label")} moreLabel={t("common.more")}>
        <TabsTrigger value="report">{t("insights.tabs.report")}</TabsTrigger>
        <TabsTrigger value="teammates">{t("insights.tabs.teammates")}</TabsTrigger>
        <TabsTrigger value="consistency">{t("insights.tabs.consistency")}</TabsTrigger>
        <TabsTrigger value="card">{t("insights.tabs.card")}</TabsTrigger>
        <TabsIndicator />
      </TabsList>
      <TabsContent value="report" className={styles.tab}>
        {analysis((ready) => (
          <ReportSection insights={ready} matchSearch={matchSearch} />
        ))}
      </TabsContent>
      <TabsContent value="teammates" className={styles.tab}>
        {analysis((ready) => (
          <TeammatesSection insights={ready} scope={scope} chosen={chosen} onChoose={setChosen} />
        ))}
      </TabsContent>
      <TabsContent value="consistency" className={styles.tab}>
        {analysis((ready) => (
          <ConsistencySection insights={ready} />
        ))}
      </TabsContent>
      <TabsContent value="card" className={styles.tab}>
        <PlayerCardSection scope={scope} design={design} onDesignChange={setDesign} />
      </TabsContent>
    </Tabs>
  );
}
