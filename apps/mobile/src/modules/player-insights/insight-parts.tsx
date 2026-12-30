import { isUnauthorized } from "@/modules/api/futrob-client";
import type { ReactNode } from "react";
import { View, Pressable } from "react-native";
import type { PlayerInsightsScopeDto } from "@futrob/api-contracts";
import type { UseQueryResult } from "@tanstack/react-query";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { navigationCopy } from "@/modules/navigation/navigation-copy";
import { playerSpaceCopy } from "@/modules/player-space/player-space-copy";
import { LoginRedirect } from "@/modules/identity/login-redirect";
import { PrerequisiteState } from "@/modules/player-space/player-space-states";
import { theme } from "@/theme/theme";
import { Icon, type IconName, ErrorState, LoadingState, Text } from "@/ui";
import { insightsFormat } from "./insights-format";
import type { PlayerInsightsCopy } from "./player-insights-copy";
import { isDenied, isNotInPlan } from "./player-plus-data";

export interface Stat {
  readonly icon?: IconName;
  readonly label: string;
  readonly value: string;
  /** Sample or per-match detail under the figure. */
  readonly hint?: string | undefined;
}

/** Two columns of label over figure; each cell is read as one phrase. */
export function StatGrid({
  stats,
  compact = false,
}: {
  stats: readonly Stat[];
  compact?: boolean;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        rowGap: compact ? theme.spacing[3] : theme.spacing[4],
      }}
    >
      {stats.map(({ label, value, hint, icon }, index) => (
        <View
          key={label}
          accessible
          accessibilityLabel={`${label}: ${value}${hint ? `, ${hint}` : ""}`}
          style={{
            width: "50%",
            gap: compact ? 1 : icon ? 2 : theme.spacing[1],
            paddingRight: theme.spacing[2],
            ...(icon &&
              index % 2 === 1 && {
                paddingLeft: 14,
                borderLeftWidth: 1,
                borderColor: theme.colors.border,
              }),
          }}
        >
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            {icon ? <Icon name={icon} size={16} /> : null}
            <Text
              role={icon ? "tiny" : "caption"}
              color="muted-foreground"
              style={{ flexShrink: 1 }}
            >
              {label}
            </Text>
          </View>
          <Text role="score" style={icon ? { fontSize: 24, lineHeight: 28, top: 0 } : undefined}>
            {value}
          </Text>
          {hint ? (
            <Text role={icon ? "tiny" : "caption"} color="muted-foreground" tabular={compact}>
              {hint}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

/** Dates behind the analysis and, when EA's window has gaps, which ones. */
export function CoverageNotice({
  scope,
  copy,
}: {
  scope: PlayerInsightsScopeDto;
  copy: PlayerInsightsCopy;
}) {
  const format = insightsFormat(copy);
  const { gaps, missingLineups, status, windowStartsAt } = scope.coverage;
  return (
    <View style={{ gap: theme.spacing[2] }}>
      {scope.observedPeriod ? (
        <Text role="caption" color="muted-foreground">
          {format.period(scope.observedPeriod)}
        </Text>
      ) : null}
      {status === "partial" ? (
        <View
          style={{
            gap: theme.spacing[1],
            padding: theme.spacing[4],
            borderRadius: theme.corner.lg,
            borderWidth: 1,
            borderColor: theme.colors.warning,
          }}
        >
          <Text role="label">{copy.coverage.title}</Text>
          {gaps.map((gap) => (
            <Text key={gap} role="caption" color="muted-foreground">
              {gap === "missing_lineups" && missingLineups > 0
                ? copy.coverage.missingLineups(missingLineups)
                : copy.coverage.gaps[gap]}
              {gap === "starts_after_period" && windowStartsAt
                ? ` ${copy.coverage.since(format.date(windowStartsAt))}`
                : ""}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export type RetryableRead = Pick<UseQueryResult, "isFetching" | "refetch">;
type InsightQuery<T> = Pick<UseQueryResult<T>, "data" | "error" | "isFetching" | "refetch">;

type Prerequisite = { readonly status: "needs_club" } | { readonly status: "needs_game_account" };

function isPrerequisite(data: { readonly status: string }): data is Prerequisite {
  return data.status === "needs_club" || data.status === "needs_game_account";
}

/**
 * Loading, denial, failure and missing prerequisites of one Player Plus read. A failed refresh
 * keeps the last answer above its retry; a denial never does.
 */
export function InsightState<T extends { readonly status: string }>({
  query,
  copy,
  loadingLabel = copy.loading,
  children,
}: {
  query: InsightQuery<T>;
  copy: PlayerInsightsCopy;
  loadingLabel?: string;
  children: (data: Exclude<T, Prerequisite>) => ReactNode;
}) {
  const { language } = useMobileCopy();
  const { data, error } = query;
  if (isUnauthorized(error)) return <LoginRedirect />;
  // The plan was marked as lost with this answer: the whole section is about to go.
  if (isNotInPlan(error)) return null;

  const failure = error ? (
    <ErrorState
      title={isDenied(error) ? copy.forbidden : copy.error}
      description={copy.errorDescription}
      retryLabel={playerSpaceCopy(language).retry}
      retrying={query.isFetching}
      onRetry={() => void query.refetch()}
    />
  ) : null;
  if (failure && (!data || isDenied(error))) return failure;
  if (!data) return <LoadingState label={loadingLabel} />;
  if (isPrerequisite(data)) return <InsightPrerequisite status={data.status} />;
  // SAFETY: the guard above removed both prerequisite statuses from the union.
  const analysis = data as Exclude<T, Prerequisite>;
  return (
    <>
      {children(analysis)}
      {failure}
    </>
  );
}

function InsightPrerequisite({ status }: { status: Prerequisite["status"] }) {
  const { language } = useMobileCopy();
  const copy = playerSpaceCopy(language).statistics;
  const destinations = navigationCopy(language).destinations;
  return status === "needs_club" ? (
    <PrerequisiteState
      title={copy.needsClubTitle}
      description={copy.needsClubDescription}
      actionLabel={destinations["ea-clubs"][0]}
      href="/player/ea-clubs"
    />
  ) : (
    <PrerequisiteState
      title={copy.needsGameAccountTitle}
      description={copy.needsGameAccountDescription}
      actionLabel={destinations["game-accounts"][0]}
      href="/player/game-accounts"
    />
  );
}

export function DetailsToggle({
  variant = "hint",
  title,
  label,
  expanded,
  onToggle,
}: {
  variant?: "hint" | "subtitle";
  title: string;
  label: string;
  expanded: boolean;
  onToggle: () => void;
}) {
  const subtitle = variant === "subtitle";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={label}
      accessibilityState={{ expanded }}
      onPress={onToggle}
      hitSlop={{ top: 12, bottom: 12 }}
      style={{ flexDirection: "row", gap: 8, alignItems: "flex-start", minHeight: 20 }}
    >
      {!subtitle ? (
        <Icon name="info" size={18} color={expanded ? "primary" : "muted-foreground"} />
      ) : null}
      <Text
        color={expanded && subtitle ? "primary" : "muted-foreground"}
        role={subtitle ? "description" : "hint"}
        tabular={subtitle}
        style={subtitle ? { flex: 1, lineHeight: 20, top: -2 } : { flex: 1 }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
