import { View } from "react-native";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { theme } from "@/theme/theme";
import { ErrorState, LoadingState, Tabs, Text } from "@/ui";
import { CardPanel } from "./card-panel";
import { FormPanel, type FormComparison } from "./form-panel";
import { InsightState, type RetryableRead } from "./insight-parts";
import type { InsightsPeriod } from "./insights-period";
import { playerInsightsCopy, type InsightsTab } from "./player-insights-copy";
import { useMyPlayerInsights, type PlayerPlusScope } from "./player-plus-data";
import { ReportPanel } from "./report-panel";
import { StreaksPanel } from "./streaks-panel";
import { TeammatesPanel } from "./teammates-panel";

const TABS: readonly InsightsTab[] = ["form", "report", "teammates", "streaks", "card"];

/** What is open in the section. The screen owns it, so changing the period keeps the place. */
export interface PlayerPlusView {
  readonly tab: InsightsTab;
  readonly teammateId: string | null;
}

export const INITIAL_PLAYER_PLUS_VIEW: PlayerPlusView = { tab: "form", teammateId: null };

interface PanelProps {
  readonly scope: PlayerPlusScope;
  readonly period: InsightsPeriod | undefined;
  readonly view: PlayerPlusView;
  readonly onViewChange: (view: PlayerPlusView) => void;
}

/**
 * Player Plus inside Mis estadísticas. Render it only with access: mobile never sells the plan
 * (pricing-plans.md, rule 6), so without it there is nothing here, not even a mention.
 */
export function PlayerPlusSection({
  comparison,
  comparisonFailure,
  onShowAll,
  ...panel
}: PanelProps & {
  readonly comparison: FormComparison | undefined;
  readonly comparisonFailure: RetryableRead | null;
  readonly onShowAll: (() => void) | undefined;
}) {
  const { language, t } = useMobileCopy();
  const copy = playerInsightsCopy(language);
  const { view, onViewChange } = panel;

  function body() {
    if (view.tab === "card") {
      return <CardPanel scope={panel.scope} period={panel.period} copy={copy} />;
    }
    if (view.tab !== "form") return <InsightsPanels {...panel} tab={view.tab} />;
    if (comparison) return <FormPanel comparison={comparison} copy={copy} onShowAll={onShowAll} />;
    if (comparisonFailure) {
      return (
        <ErrorState
          title={copy.form.error}
          retryLabel={t("retry")}
          retrying={comparisonFailure.isFetching}
          onRetry={() => void comparisonFailure.refetch()}
        />
      );
    }
    return <LoadingState label={copy.loading} />;
  }

  return (
    <View style={{ gap: theme.spacing[5] }}>
      <Text role="heading" accessibilityRole="header">
        {copy.title}
      </Text>
      <Tabs
        label={copy.tabsLabel}
        value={view.tab}
        onChange={(tab) => onViewChange({ ...view, tab })}
        items={TABS.map((id) => ({ id, label: copy.tabs[id] }))}
      />
      {body()}
    </View>
  );
}

/** Three tabs read one answer; it is requested when the first of them opens. */
function InsightsPanels({
  tab,
  scope,
  period,
  view,
  onViewChange,
}: PanelProps & { readonly tab: "report" | "teammates" | "streaks" }) {
  const { language } = useMobileCopy();
  const copy = playerInsightsCopy(language);
  const query = useMyPlayerInsights(scope, period);
  return (
    <InsightState query={query} copy={copy}>
      {(insights) => {
        switch (tab) {
          case "report":
            return <ReportPanel insights={insights} copy={copy} />;
          case "teammates":
            return (
              <TeammatesPanel
                insights={insights}
                copy={copy}
                scope={scope}
                period={period}
                teammateId={view.teammateId}
                onTeammateChange={(teammateId) => onViewChange({ ...view, teammateId })}
              />
            );
          case "streaks":
            return <StreaksPanel insights={insights} copy={copy} />;
          default: {
            const _exhaustive: never = tab;
            return _exhaustive;
          }
        }
      }}
    </InsightState>
  );
}
