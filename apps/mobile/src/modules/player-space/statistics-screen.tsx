import { useState } from "react";
import { View } from "react-native";
import type { PlayerGameProfileDto } from "@futrob/api-contracts";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { navigationCopy } from "@/modules/navigation/navigation-copy";
import { StatGrid } from "@/modules/player-insights/insight-parts";
import {
  INSIGHTS_PERIOD_IDS,
  insightsPeriod,
  type InsightsPeriodId,
} from "@/modules/player-insights/insights-period";
import { playerInsightsCopy } from "@/modules/player-insights/player-insights-copy";
import {
  playerPlusScope,
  useGameProfile,
  usePlayerPlusAccess,
} from "@/modules/player-insights/player-plus-data";
import {
  INITIAL_PLAYER_PLUS_VIEW,
  PlayerPlusSection,
  type PlayerPlusView,
} from "@/modules/player-insights/player-plus-section";
import { theme } from "@/theme/theme";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  List,
  ListItem,
  LoadingState,
  Screen,
  Tabs,
  Text,
} from "@/ui";
import { playerSpaceCopy } from "./player-space-copy";
import { isUnauthorized, usePersonalClub } from "./player-space-data";
import {
  EaPrerequisite,
  ManualOfficialStatisticsSection,
  OfficialStatistics,
} from "./manual-player-states";
import { LoginRedirect, PrerequisiteState } from "./player-space-states";

type Copy = ReturnType<typeof playerSpaceCopy>;

/**
 * Mis estadísticas: the EA performance profile for the personal space's club. These are
 * provider observations; official competition statistics are a separate source. The period
 * applies to the free statistics and to Player Plus alike. Players of `manual` competitions alone,
 * who have no EA club or account, get their official statistics instead.
 */
export function StatisticsScreen() {
  const { language } = useMobileCopy();
  const copy = playerSpaceCopy(language);
  const destinations = navigationCopy(language).destinations;
  const personal = usePersonalClub();
  const insightsCopy = playerInsightsCopy(language);
  const [periodId, setPeriodId] = useState<InsightsPeriodId>("recent");
  const period = insightsPeriod(periodId);
  const scope = playerPlusScope(personal.profile.data, personal.clubId);
  const active = usePlayerPlusAccess(scope);
  const { profile, comparisonFailure, refreshFailure } = useGameProfile(scope, period, active);
  const [plusView, setPlusView] = useState<{ scopeId: string; view: PlayerPlusView } | null>(null);
  const showAll = periodId === "recent" ? undefined : () => setPeriodId("recent");

  if (isUnauthorized(personal.profile.error) || isUnauthorized(profile.error)) {
    return <LoginRedirect />;
  }

  function body() {
    const failed = personal.profile.isError
      ? personal.profile
      : profile.isError && !refreshFailure
        ? profile
        : null;
    if (failed) {
      return (
        <ErrorState
          title={copy.statistics.error}
          description={copy.matches.errorDescription}
          retryLabel={copy.retry}
          retrying={failed.isFetching}
          onRetry={() => void failed.refetch()}
        />
      );
    }
    if (personal.profile.isPending) return <LoadingState label={copy.statistics.loading} />;
    if (personal.clubId === undefined) {
      return (
        <EaPrerequisite
          includeFinished
          loadingLabel={copy.statistics.loading}
          manual={<OfficialStatistics copy={copy} />}
        >
          <PrerequisiteState
            title={copy.statistics.needsClubTitle}
            description={copy.statistics.needsClubDescription}
            actionLabel={destinations["ea-clubs"][0]}
            href="/player/ea-clubs"
          />
        </EaPrerequisite>
      );
    }
    if (!profile.data) return <LoadingState label={copy.statistics.loading} />;
    if (profile.data.status === "needs_club") {
      return (
        <EaPrerequisite
          includeFinished
          loadingLabel={copy.statistics.loading}
          manual={<OfficialStatistics copy={copy} />}
        >
          <PrerequisiteState
            title={copy.statistics.needsClubTitle}
            description={copy.statistics.needsClubDescription}
            actionLabel={destinations["ea-clubs"][0]}
            href="/player/ea-clubs"
          />
        </EaPrerequisite>
      );
    }
    if (profile.data.status === "needs_game_account") {
      return (
        <EaPrerequisite
          includeFinished
          loadingLabel={copy.statistics.loading}
          manual={<OfficialStatistics copy={copy} />}
        >
          <PrerequisiteState
            title={copy.statistics.needsGameAccountTitle}
            description={copy.statistics.needsGameAccountDescription}
            actionLabel={destinations["game-accounts"][0]}
            href="/player/game-accounts"
          />
        </EaPrerequisite>
      );
    }
    const stats = profile.data.profile;
    const insights = active ? profile.data.insights : undefined;
    return (
      <>
        {stats.summary.matchesPlayed > 0 ? (
          <GameProfile profile={stats} copy={copy} />
        ) : insights?.status === "partial" ? null : showAll ? (
          <EmptyState
            // Only a covered window proves an absence; free profiles do not say if it was.
            title={
              insights && "periodCovered" in insights && insights.periodCovered === true
                ? insightsCopy.period.emptyTitle
                : insightsCopy.period.uncoveredTitle
            }
            description={insightsCopy.period.emptyDescription}
            action={
              <Button variant="secondary" label={insightsCopy.period.showAll} onPress={showAll} />
            }
          />
        ) : (
          <EmptyState
            title={copy.statistics.emptyTitle}
            description={copy.statistics.emptyDescription}
          />
        )}
        {refreshFailure ? (
          <ErrorState
            title={copy.statistics.error}
            retryLabel={copy.retry}
            retrying={refreshFailure.isFetching}
            onRetry={() => void refreshFailure.refetch()}
          />
        ) : null}
        {active && scope ? (
          <PlayerPlusSection
            scope={scope}
            period={period}
            comparison={insights}
            comparisonFailure={comparisonFailure}
            // The empty state above already offers it.
            onShowAll={stats.summary.matchesPlayed > 0 ? showAll : undefined}
            view={plusView?.scopeId === scope.id ? plusView.view : INITIAL_PLAYER_PLUS_VIEW}
            onViewChange={(view) => setPlusView({ scopeId: scope.id, view })}
          />
        ) : null}
        <ManualOfficialStatisticsSection copy={copy} />
      </>
    );
  }

  return (
    <Screen scroll edges={["left", "right"]} centered={false}>
      <View style={{ gap: theme.spacing[5], maxWidth: 520, width: "100%", alignSelf: "center" }}>
        <View style={{ gap: theme.spacing[1] }}>
          <Text role="heading" accessibilityRole="header">
            {copy.statistics.title}
          </Text>
          {personal.club ? (
            <Text color="muted-foreground">
              {copy.statistics.description(personal.club.externalClubName)}
            </Text>
          ) : null}
        </View>
        {scope ? (
          <Tabs
            variant="pills"
            label={insightsCopy.period.label}
            value={periodId}
            onChange={setPeriodId}
            items={INSIGHTS_PERIOD_IDS.map((id) => ({ id, label: insightsCopy.period.ids[id] }))}
          />
        ) : null}
        {body()}
      </View>
    </Screen>
  );
}

function GameProfile({ profile, copy }: { profile: PlayerGameProfileDto; copy: Copy }) {
  const number = new Intl.NumberFormat(copy.locale, { maximumFractionDigits: 2 });
  const { summary } = profile;
  const stats = [
    { label: copy.statistics.matches, value: number.format(summary.matchesPlayed) },
    { label: copy.statistics.record, value: `${summary.wins}–${summary.draws}–${summary.losses}` },
    { label: copy.statistics.goals, value: number.format(summary.totals.goals) },
    { label: copy.statistics.assists, value: number.format(summary.totals.assists) },
    {
      label: copy.statistics.rating,
      value: summary.averages.rating === null ? "—" : number.format(summary.averages.rating),
    },
    { label: copy.statistics.mvp, value: number.format(summary.totals.mvpAwards) },
  ];
  return (
    <>
      <View style={{ gap: theme.spacing[1] }}>
        <Text role="title">{profile.identity.displayName}</Text>
        {profile.identity.preferredPosition ? (
          <Text role="caption" color="muted-foreground">
            {profile.identity.preferredPosition}
          </Text>
        ) : null}
      </View>
      <Card title={copy.statistics.summary}>
        <StatGrid stats={stats} />
      </Card>
      {profile.attributes.length > 0 ? (
        <Card title={copy.statistics.attributes} flush>
          <List style={{ borderWidth: 0, borderRadius: 0 }}>
            {profile.attributes.map((attribute) => (
              <ListItem
                key={attribute.category}
                title={copy.statistics.categories[attribute.category]}
                trailing={<Text role="label">{attribute.score}</Text>}
              />
            ))}
          </List>
        </Card>
      ) : null}
    </>
  );
}
