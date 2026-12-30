import type { ReactNode } from "react";
import { Badge, Scene } from "@/ui/player-art";
import { View } from "react-native";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { theme } from "@/theme/theme";
import { Icon, List, ListItem, ErrorState, LoadingState, Tabs, Text } from "@/ui";
import { CardPanel } from "./card-panel";
import { FormPanel, type FormComparison } from "./form-panel";
import { InsightState, type RetryableRead } from "./insight-parts";
import type { InsightsPeriod } from "./insights-period";
import { playerInsightsCopy, type InsightsTab } from "./player-insights-copy";
import { useMyPlayerInsights, type PlayerPlusScope } from "./player-plus-data";
import { ReportPanel } from "./report-panel";
import { StreaksPanel } from "./streaks-panel";
import { TeammatesPanel } from "./teammates-panel";

export const ANALYSIS_TITLES = {
  form: "Rendimiento",
  report: "Informe",
  teammates: "Compañeros",
  streaks: "Regularidad",
  card: "Mi tarjeta",
} satisfies Record<InsightsTab, string>;
const TABS: readonly InsightsTab[] = ["form", "report", "teammates", "streaks", "card"];

/** What is open in the section. The screen owns it, so changing the period keeps the place. */
export interface PlayerPlusView {
  readonly tab: InsightsTab;
  readonly teammateId: string | null;
}

export const INITIAL_PLAYER_PLUS_VIEW: PlayerPlusView = { tab: "form", teammateId: null };

interface PanelProps {
  readonly clubName?: string;
  readonly evolution: (header?: ReactNode) => ReactNode;
  readonly scope: PlayerPlusScope;
  readonly period: InsightsPeriod | undefined;
  readonly view: PlayerPlusView;
  readonly onViewChange: (view: PlayerPlusView) => void;
}

/** Only entitled players can mount the live analyses. */
export function PlayerPlusSection({
  standalone,
  detail,
  player,
  count,
  average,
  comparison,
  comparisonFailure,
  onShowAll,
  onChoosePeriod,
  ...panel
}: PanelProps & {
  standalone: boolean;
  detail: boolean;
  player: string;
  count: number;
  average: number | null;
  readonly comparison: FormComparison | undefined;
  readonly comparisonFailure: RetryableRead | null;
  onChoosePeriod: () => void;
  readonly onShowAll: (() => void) | undefined;
}) {
  const { language, t } = useMobileCopy();
  const copy = playerInsightsCopy(language);
  const { view, onViewChange } = panel;

  const es = language === "es";
  function body() {
    if (view.tab === "card") {
      return (
        <CardPanel
          title={standalone ? (es ? ANALYSIS_TITLES.card : copy.tabs.card) : undefined}
          scope={panel.scope}
          period={panel.period}
          copy={copy}
        />
      );
    }
    if (view.tab !== "form")
      return <InsightsPanels standalone={standalone} player={player} {...panel} tab={view.tab} />;
    if (comparison)
      return (
        <FormPanel
          onChoosePeriod={standalone ? onChoosePeriod : undefined}
          onReport={
            standalone ? () => onViewChange({ tab: "report", teammateId: null }) : undefined
          }
          partialNotice={standalone || count === 0}
          comparison={comparison}
          copy={copy}
          onShowAll={onShowAll}
        />
      );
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

  if (standalone) {
    if (detail) return body();
    const lastFive = comparison?.status === "ready" ? comparison.current.rating : null;
    return (
      <View style={{ gap: 16, paddingTop: theme.spacing[1] }}>
        <Scene>
          <View style={{ flexDirection: "row", alignItems: "center", gap: theme.spacing[2] }}>
            <Badge plus>Player Plus</Badge>
            <Badge tone="success" icon="verified">
              {es ? "Activo" : "Active"}
            </Badge>
          </View>
          <Text role="heading">{es ? "Tu análisis está listo" : "Your analysis is ready"}</Text>
          <Text role="small" tabular>
            {player} · {copy.matches(count)} {es ? "de EA" : "on EA"}
          </Text>
          <Text role="score" tabular>
            {(lastFive ?? average)?.toLocaleString(language, { maximumFractionDigits: 1 }) ?? "—"}
          </Text>
          <Text role="small" tabular>
            {lastFive == null
              ? copy.report.rating
              : es
                ? "Rating medio de tus últimos 5"
                : "Average rating in your last 5"}
          </Text>
        </Scene>
        <Text role="title">{es ? "Tus análisis" : "Your analyses"}</Text>
        <List>
          {TABS.map((tab) => (
            <ListItem
              tabular
              size={es ? "two-line" : "regular"}
              key={tab}
              leading={
                <Icon
                  size={22}
                  name={
                    tab === "form"
                      ? "statistics"
                      : tab === "teammates"
                        ? "team"
                        : tab === "card"
                          ? "playerCard"
                          : tab === "report"
                            ? "report"
                            : "growth"
                  }
                />
              }
              title={es ? ANALYSIS_TITLES[tab] : copy.tabs[tab]}
              description={
                es
                  ? {
                      form: "Compara tus últimos 10 partidos",
                      report: "Fortalezas y oportunidades",
                      teammates: "Química y comparación",
                      streaks: "Consistencia y rachas",
                      card: "Valoración Futrob y atributos",
                    }[tab]
                  : undefined
              }
              onPress={() => {
                onViewChange({ ...view, tab, teammateId: null });
              }}
            />
          ))}
        </List>
      </View>
    );
  }
  return (
    <View
      style={{
        gap: theme.spacing[3],
        marginTop: comparison?.status === "partial" ? theme.spacing[12] : 0,
      }}
    >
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
  standalone,
  clubName,
  tab,
  player,
  evolution,
  scope,
  period,
  view,
  onViewChange,
}: PanelProps & {
  standalone: boolean;
  player: string;
  readonly tab: "report" | "teammates" | "streaks";
}) {
  const { language } = useMobileCopy();
  const copy = playerInsightsCopy(language);
  const query = useMyPlayerInsights(scope, period);
  return (
    <InsightState query={query} copy={copy}>
      {(insights) => {
        switch (tab) {
          case "report":
            return <ReportPanel compact={standalone} insights={insights} copy={copy} />;
          case "teammates":
            return (
              <TeammatesPanel
                clubName={clubName}
                player={player}
                insights={insights}
                copy={copy}
                scope={scope}
                period={period}
                teammateId={view.teammateId}
                onTeammateChange={(teammateId) => onViewChange({ ...view, teammateId })}
              />
            );
          case "streaks":
            return (
              <StreaksPanel
                standalone={standalone}
                insights={insights}
                copy={copy}
                evolution={evolution}
              />
            );
          default: {
            const _exhaustive: never = tab;
            return _exhaustive;
          }
        }
      }}
    </InsightState>
  );
}
