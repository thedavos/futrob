import { isUnauthorized } from "@/modules/api/futrob-client";
import { insightsPeriod } from "@/modules/player-insights/insights-period";
import { useState } from "react";
import { Illustration } from "@/ui/player-art";
import { matchRoute } from "./match-route";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { MatchDay } from "./match-day";
import {
  PLAYER_MATCHES_VIEWS,
  MATCH_SORT_ORDERS,
  presentPlayerMatches,
  type MatchSortOrder,
  type PlayerMatchesView,
} from "@futrob/sdk";
import { useMobileCopy } from "@/modules/identity/mobile-copy";

import { navigationCopy } from "@/modules/navigation/navigation-copy";
import { theme } from "@/theme/theme";
import {
  Icon,
  Button,
  PlayerEmptyState,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
  Tabs,
  Text,
} from "@/ui";
import { playerSpaceCopy } from "./player-space-copy";
import { usePersonalClub, useRecentMatches } from "./player-space-data";
import { EaPrerequisite } from "./manual-player-states";
import { LoginRedirect, PrerequisiteState } from "./player-space-states";

/** Mis partidos: provider matches of the personal space's club, by type, order and day. */
export function MatchesScreen({ now = new Date() }: { now?: Date }) {
  const router = useRouter();
  const { language } = useMobileCopy();
  const copy = playerSpaceCopy(language);
  const destinations = navigationCopy(language).destinations;
  const personal = usePersonalClub();
  const matches = useRecentMatches(personal.clubId);
  const [expanded, setExpanded] = useState(false);
  const [window, setWindow] = useState<"week" | "all">("all");
  const es = language === "es";
  const [view, setView] = useState<PlayerMatchesView>("all");
  const [order, setOrder] = useState<MatchSortOrder>("newest");

  if (isUnauthorized(personal.profile.error) || isUnauthorized(matches.error)) {
    return <LoginRedirect />;
  }

  const manualMatches = (
    <PrerequisiteState
      title={copy.matches.manualTitle}
      description={copy.matches.manualDescription}
      actionLabel={copy.competitions.title}
      href="/player/competitions"
    />
  );

  const bounds = window === "week" ? insightsPeriod("week", now) : undefined;
  const data = matches.data;
  const filtered =
    bounds && data?.status === "ready"
      ? {
          ...data,
          matches: data.matches.filter(({ match }) => {
            const when = new Date(match.occurredAt).toISOString();
            return when >= bounds.from && when < bounds.to;
          }),
        }
      : data;
  const noRecent = bounds && filtered?.status === "ready" && !filtered.matches.length;
  function body() {
    if (personal.profile.isError) {
      return (
        <ErrorState
          title={copy.matches.error}
          description={copy.matches.errorDescription}
          retryLabel={copy.retry}
          retrying={personal.profile.isFetching}
          onRetry={() => void personal.profile.refetch()}
        />
      );
    }
    if (personal.profile.isPending) return <LoadingState label={copy.matches.loading} />;
    if (personal.clubId === undefined) {
      return (
        <EaPrerequisite loadingLabel={copy.matches.loading} manual={manualMatches}>
          <PrerequisiteState
            title={copy.matches.needsClubTitle}
            description={copy.matches.needsClubDescription}
            actionLabel={destinations["ea-clubs"][0]}
            href="/player/ea-clubs"
          />
        </EaPrerequisite>
      );
    }
    if (matches.isError) {
      return (
        <PlayerEmptyState
          illustration="sync"
          title={es ? "EA no responde" : "EA is unavailable"}
          description={
            es
              ? `No pudimos cargar los partidos de ${personal.club?.externalClubName ?? "tu club"}. Puedes volver a intentarlo en unos minutos.`
              : copy.matches.errorDescription
          }
        >
          <Button
            label={copy.retry}
            loading={matches.isFetching}
            onPress={() => void matches.refetch()}
          />
          <Button
            variant="ghost"
            label={es ? "Volver a Inicio" : "Back to Home"}
            onPress={() => router.replace("/player")}
          />
        </PlayerEmptyState>
      );
    }
    if (!filtered) return <LoadingState label={copy.matches.loading} />;

    if (noRecent)
      return (
        <PlayerEmptyState
          illustration="calendar"
          title={es ? "Sin partidos en estas fechas" : "No matches on these dates"}
          description={
            es
              ? `${personal.club?.externalClubName ?? "Tu club"} no tiene partidos en los últimos 7 días. Prueba con otro periodo.`
              : "No matches in the last 7 days."
          }
        >
          <Button
            label={es ? "Quitar filtros" : "Clear filters"}
            onPress={() => {
              setWindow("all");
              setView("all");
            }}
          />
          <Button
            variant="ghost"
            label={es ? "Cambiar fechas" : "Change dates"}
            onPress={() => {
              setWindow("all");
              setExpanded(true);
            }}
          />
        </PlayerEmptyState>
      );
    const state = presentPlayerMatches(filtered, { view, order, now });
    switch (state.kind) {
      case "needs-club":
        return (
          <EaPrerequisite loadingLabel={copy.matches.loading} manual={manualMatches}>
            <PrerequisiteState
              title={copy.matches.needsClubTitle}
              description={copy.matches.needsClubDescription}
              actionLabel={destinations["ea-clubs"][0]}
              href="/player/ea-clubs"
            />
          </EaPrerequisite>
        );
      case "needs-game-account":
        return (
          <EaPrerequisite loadingLabel={copy.matches.loading} manual={manualMatches}>
            <PrerequisiteState
              title={copy.matches.needsGameAccountTitle}
              description={copy.matches.needsGameAccountDescription}
              actionLabel={destinations["game-accounts"][0]}
              href="/player/game-accounts"
            />
          </EaPrerequisite>
        );
      case "empty":
        return (
          <>
            <Illustration name="calendar" />
            <EmptyState
              title={copy.matches.emptyTitle}
              description={copy.matches.emptyDescription}
            />
          </>
        );
      case "filtered-empty":
        return (
          <>
            <Illustration name="calendar" />
            <EmptyState
              title={copy.matches.filteredEmpty[state.view]}
              description={copy.matches.filteredEmptyDescription}
              action={<Button label={copy.matches.showAll} onPress={() => setView("all")} />}
            />
          </>
        );
      case "ready":
        return (
          <>
            {window === "week" ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginVertical: -8,
                }}
              >
                <Text role="small" color="muted-foreground">
                  {es ? "Últimos 7 días · EA" : "Last 7 days · EA"}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={es ? "Actualizar partidos" : "Refresh matches"}
                  disabled={matches.isFetching}
                  style={{
                    width: 44,
                    height: 44,
                    alignItems: "flex-end",
                    justifyContent: "center",
                  }}
                  onPress={() => void matches.refetch()}
                >
                  <Icon name="refresh" size={20} />
                </Pressable>
              </View>
            ) : null}
            <View style={{ gap: window === "week" ? theme.spacing[4] : theme.spacing[3] }}>
              {state.days.map((day) => (
                <MatchDay
                  key={day.dayKey}
                  day={day}
                  inlineDate={window === "week"}
                  copy={copy}
                  showType={view === "all"}
                  onOpen={(item) => router.push(matchRoute(item))}
                />
              ))}
            </View>
          </>
        );
    }
  }

  const showFilters =
    !noRecent && personal.clubId !== undefined && matches.data?.status === "ready";

  return (
    <Screen scroll edges={["left", "right"]} centered={false}>
      <View style={{ flexGrow: 1, gap: 12, maxWidth: 520, width: "100%", alignSelf: "center" }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            minHeight: 44,
            marginBottom: showFilters ? 0 : -6,
          }}
        >
          <Text role="page" accessibilityRole="header" style={{ paddingTop: theme.spacing[1] }}>
            {copy.matches.title}
          </Text>
          {showFilters ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={es ? "Filtros" : "Filters"}
              accessibilityState={{ expanded }}
              onPress={() => setExpanded(!expanded)}
              style={{
                alignItems: "flex-end",
                justifyContent: "center",
                width: 44,
                minHeight: 44,
                paddingTop: 6,
              }}
            >
              <Icon
                name="filters"
                color={expanded || view !== "all" || order !== "newest" ? "primary" : "foreground"}
                size={23}
              />
            </Pressable>
          ) : null}
        </View>
        {showFilters ? (
          <View style={{ gap: theme.spacing[3] }}>
            <Tabs
              label={es ? "Fechas" : "Dates"}
              value={window}
              onChange={setWindow}
              items={[
                { id: "week", label: es ? "Recientes" : "Recent" },
                { id: "all", label: es ? "Todos" : "All" },
              ]}
            />
            {expanded ? (
              <>
                <Tabs
                  variant="pills"
                  label={copy.matches.viewLabel}
                  value={view}
                  onChange={setView}
                  items={PLAYER_MATCHES_VIEWS.map((id) => ({
                    id,
                    label: id === "all" ? (es ? "Todo tipo" : "All types") : copy.matches.views[id],
                  }))}
                />
                <Tabs
                  label={copy.matches.sortLabel}
                  value={order}
                  onChange={setOrder}
                  items={MATCH_SORT_ORDERS.map((id) => ({ id, label: copy.matches.sorts[id] }))}
                />
              </>
            ) : null}
          </View>
        ) : null}
        {body()}
      </View>
    </Screen>
  );
}
