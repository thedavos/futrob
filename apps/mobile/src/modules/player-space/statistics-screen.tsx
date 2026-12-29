import { isUnauthorized } from "@/modules/api/futrob-client";
import { periodAverage } from "./profile-metrics";
import { compactPeriod } from "@/modules/player-insights/insights-format";
import {
  AnalysisHeading,
  StatisticsLoading,
  PeriodPicker,
  StatisticsHeading,
} from "./statistics-controls";
import { ClubMark } from "@/ui/player-art";
import { ContextSelector } from "@/modules/navigation/context-selector";
import { useLocalSearchParams, useRouter } from "expo-router";
import { RatingEvolution } from "./rating-evolution";
import { PlusPreview } from "@/modules/player-insights/plus-preview";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { useMobileCopy } from "@/modules/identity/mobile-copy";

import { insightsPeriod, type InsightsPeriodId } from "@/modules/player-insights/insights-period";
import { playerInsightsCopy } from "@/modules/player-insights/player-insights-copy";
import {
  isClubUnavailable,
  playerPlusScope,
  useGameProfile,
  usePlayerPlusAccess,
} from "@/modules/player-insights/player-plus-data";
import {
  ANALYSIS_TITLES,
  INITIAL_PLAYER_PLUS_VIEW,
  PlayerPlusSection,
  type PlayerPlusView,
} from "@/modules/player-insights/player-plus-section";
import { Icon, Button, Card, EmptyState, ErrorState, Screen, Text } from "@/ui";
import { playerSpaceCopy } from "./player-space-copy";
import { usePersonalClub } from "./player-space-data";
import {
  EaPrerequisite,
  ManualOfficialStatisticsSection,
  OfficialStatistics,
} from "./manual-player-states";
import { LoginRedirect, PrerequisiteState } from "./player-space-states";

import { GameProfile } from "./game-profile";

/**
 * Mis estadísticas: the EA performance profile for the personal space's club. These are
 * provider observations; official competition statistics are a separate source. The period
 * applies to the free statistics and to Player Plus alike. Players of `manual` competitions alone,
 * who have no EA club or account, get their official statistics instead.
 */
export function StatisticsScreen() {
  const { language } = useMobileCopy();
  const copy = playerSpaceCopy(language);

  const personal = usePersonalClub();
  const insightsCopy = playerInsightsCopy(language);
  const router = useRouter();
  const { plus } = useLocalSearchParams<{ plus?: string }>();
  const [choosing, setChoosing] = useState(false);
  const [periodId, setPeriodId] = useState<InsightsPeriodId>("recent");
  const period = insightsPeriod(periodId);
  const scope = playerPlusScope(personal.profile.data, personal.clubId);
  const { active, free } = usePlayerPlusAccess(scope);
  const standalone = plus === "1" && active;
  const [hadPlus, setHadPlus] = useState(false);
  if (active && !hadPlus) setHadPlus(true);
  const { profile, comparisonFailure, refreshFailure, recentEvolution } = useGameProfile(
    scope,
    period,
    active,
  );
  const [plusView, setPlusView] = useState<{
    standalone: boolean;
    scopeId: string;
    view: PlayerPlusView;
  } | null>(null);
  const detail =
    plusView && plusView.scopeId === scope?.id && plusView.standalone === standalone
      ? plusView.view
      : null;
  const es = language === "es";
  const showAll = periodId === "recent" ? undefined : () => setPeriodId("recent");

  if (isUnauthorized(personal.profile.error) || isUnauthorized(profile.error)) {
    return <LoginRedirect />;
  }

  const first = recentEvolution?.at(0);
  const last = recentEvolution?.at(-1);
  const periodLabel =
    periodId === "recent" && first && last && first !== last
      ? compactPeriod(insightsCopy.locale, { from: first.occurredAt, to: last.occurredAt })
      : insightsCopy.period.ids[periodId];
  const unavailable =
    isClubUnavailable(profile.error) ||
    profile.data?.status === "needs_club" ||
    (personal.profile.isSuccess && !personal.clubId);
  const coverage = profile.data?.status === "ready" && active ? profile.data.insights : undefined;
  const missingLineup = coverage?.status === "partial" && coverage.reason === "missing_lineup";
  const compact = missingLineup ? "partial" : free && hadPlus ? "free" : false;
  function body() {
    if (unavailable) {
      return (
        <EaPrerequisite
          includeFinished
          loadingLabel={copy.statistics.loading}
          manual={<OfficialStatistics copy={copy} />}
        >
          <PrerequisiteState
            title={copy.statistics.needsClubTitle}
            description={copy.statistics.needsClubDescription}
            actionLabel={es ? "Elegir otro club" : "Choose another club"}
            secondary={{
              label: copy.gameAccounts.title,
              href: "/player/game-accounts",
            }}
            illustration="permissions"
            href={personal.clubs.length ? "/player/ea-clubs?choose=1" : "/player/ea-clubs?add=1"}
          />
        </EaPrerequisite>
      );
    }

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
    if (personal.profile.isPending) return <StatisticsLoading label={copy.statistics.loading} />;
    if (!profile.data || !personal.clubId || profile.data.status === "needs_club")
      return <StatisticsLoading label={copy.statistics.loading} />;
    if (profile.data.status === "needs_game_account") {
      return (
        <EaPrerequisite
          includeFinished
          loadingLabel={copy.statistics.loading}
          manual={<OfficialStatistics copy={copy} />}
        >
          <PrerequisiteState
            title={copy.statistics.needsGameAccountTitle}
            description={
              es && personal.club
                ? `Añade tu identificador para reconocer los partidos que jugaste con ${personal.club.externalClubName}.`
                : copy.statistics.needsGameAccountDescription
            }
            actionLabel={es ? "Añadir mi ID" : "Add my ID"}
            secondary={{
              label: es ? "Ver partidos del club" : "See club matches",
              href: "/player/matches",
            }}
            href="/player/game-accounts"
          />
        </EaPrerequisite>
      );
    }
    const stats = profile.data.profile;
    const insights = coverage;

    return (
      <>
        {free && hadPlus ? (
          <Card style={{ gap: 12, paddingVertical: 16 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Icon name="info" color="primary" size={22} />
              <Text role="strong" style={{ flex: 1 }}>
                {es ? "Tu plan actual es Free" : "You’re now on Free"}
              </Text>
            </View>
            <Text role="small" color="muted-foreground">
              {es
                ? "Tu acceso a Player Plus finalizó. Conservas tus partidos, tu evolución y tus atributos."
                : "Your Player Plus access ended. Your matches, trends and attributes are still available."}
            </Text>
          </Card>
        ) : null}
        {insights?.status === "partial" &&
        stats.summary.matchesPlayed > 0 &&
        (!standalone || detail?.tab !== "form") ? (
          <Card style={{ gap: 12, paddingVertical: 16 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Icon name="warning" color="warning" size={22} />
              <Text role="strong" style={{ flex: 1 }}>
                {missingLineup
                  ? es
                    ? "Faltan alineaciones de EA"
                    : "Missing EA lineups"
                  : insightsCopy.form.partial}
              </Text>
            </View>
            {missingLineup ? (
              <Text role="small" color="muted-foreground">
                {es
                  ? "El resumen solo incluye las actuaciones disponibles. Algunas rachas podrían estar incompletas."
                  : "The summary includes only available appearances. Some streaks may be incomplete."}
              </Text>
            ) : null}
            <Pressable
              accessibilityRole="button"
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                minHeight: 44,
                marginVertical: -12,
                alignSelf: "flex-start",
              }}
              disabled={profile.isFetching}
              onPress={() => void profile.refetch()}
            >
              <Text role="link" color="primary">
                {copy.retry}
              </Text>
              <Icon name="chevron-right" color="primary" />
            </Pressable>
          </Card>
        ) : null}
        {standalone ? null : stats.summary.matchesPlayed > 0 ? (
          <GameProfile
            key={scope?.id}
            profile={stats}
            copy={copy}
            clubId={personal.clubId}
            club={personal.club}
            compact={compact}
          />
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
        {free && !hadPlus && stats.summary.matchesPlayed > 0 ? <PlusPreview /> : null}
        {active && scope ? (
          <PlayerPlusSection
            key={"plus-" + scope.id}
            standalone={standalone}
            detail={detail !== null}
            evolution={(header) =>
              stats.evolution.length ? (
                <RatingEvolution
                  header={header}
                  profile={stats}
                  clubId={scope.externalClubId}
                  compact={standalone}
                />
              ) : (
                header
              )
            }
            clubName={standalone ? personal.club?.externalClubName : undefined}
            player={stats.identity.displayName}
            average={periodAverage(stats.summary, "rating")}
            count={stats.summary.matchesPlayed}
            scope={scope}
            period={period}
            comparison={insights}
            comparisonFailure={comparisonFailure}
            // The empty state above already offers it.
            onShowAll={stats.summary.matchesPlayed > 0 ? showAll : undefined}
            onChoosePeriod={() => setChoosing(true)}
            view={detail ?? INITIAL_PLAYER_PLUS_VIEW}
            onViewChange={(view) => setPlusView({ standalone, scopeId: scope.id, view })}
          />
        ) : null}
        <ManualOfficialStatisticsSection copy={copy} />
      </>
    );
  }

  const backLabel = detail?.teammateId
    ? insightsCopy.tabs.teammates
    : detail
      ? "Player Plus"
      : copy.statistics.title;
  const back = () =>
    detail?.teammateId
      ? setPlusView(plusView ? { ...plusView, view: { ...detail, teammateId: null } } : null)
      : detail
        ? setPlusView(null)
        : router.setParams({ plus: "" });
  const stats = profile.data?.status === "ready" ? profile.data.profile : null;
  const insufficient = detail?.tab === "form" && coverage?.status === "insufficient";
  const analysisTitle = detail
    ? detail.teammateId
      ? es
        ? "Frente a frente"
        : "Head to head"
      : es
        ? ANALYSIS_TITLES[detail.tab]
        : insightsCopy.tabs[detail.tab]
    : "Player Plus";
  const showPeriod = scope && !unavailable && profile.data?.status !== "needs_game_account";
  return (
    <Screen scroll edges={["left", "right"]} centered={false}>
      <View
        style={{
          flexGrow: unavailable || profile.data?.status === "needs_game_account" ? 1 : 0,
          gap: compact ? 12 : 16,
          maxWidth: 520,
          width: "100%",
          alignSelf: "center",
        }}
      >
        {plus === "1" && !active ? <ContextSelector context={{ kind: "personal" }} /> : null}
        {standalone ? (
          <View
            style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                detail
                  ? es
                    ? "Mis análisis"
                    : "My analyses"
                  : es
                    ? "Volver a mis estadísticas"
                    : "Back to my stats"
              }
              onPress={back}
              style={{
                flexDirection: "row",
                gap: 16,
                alignItems: "center",
                minHeight: 44,
                paddingTop: 4,
              }}
            >
              <Icon name="back" size={23} color="foreground" />
              <Text role="title">{backLabel}</Text>
            </Pressable>
            {detail && !detail.teammateId && personal.club ? (
              <View style={{ paddingTop: 6 }}>
                <ClubMark
                  club={{ name: personal.club.externalClubName, imageUrl: personal.club.imageUrl }}
                  size={30}
                />
              </View>
            ) : null}
          </View>
        ) : null}
        {standalone && (!detail || detail.tab === "card") ? null : (
          <StatisticsHeading
            title={
              standalone ? (stats?.identity.displayName ?? "") + " · EA" : copy.statistics.title
            }
            standalone={standalone}
            label={insightsCopy.period.label}
            periodLabel={showPeriod ? periodLabel : undefined}
            onPress={() => setChoosing(true)}
          />
        )}
        {standalone && detail && detail.tab !== "card" ? (
          <AnalysisHeading
            title={analysisTitle}
            matches={stats ? insightsCopy.matches(stats.summary.matchesPlayed) : undefined}
            teammate={Boolean(detail.teammateId)}
            insufficient={insufficient}
          />
        ) : null}
        {choosing ? (
          <PeriodPicker
            value={periodId}
            onChange={setPeriodId}
            onClose={() => setChoosing(false)}
          />
        ) : null}
        {body()}
      </View>
    </Screen>
  );
}
