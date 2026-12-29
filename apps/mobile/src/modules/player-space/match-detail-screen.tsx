import { isUnauthorized } from "@/modules/api/futrob-client";
import { AppearanceSummary, AppearanceCard, Lineups } from "./match-players";
import { TeamStats } from "./team-stats";
import { formatMatchDate } from "@/modules/player-home/player-home-copy";
import { OutcomeBadge } from "./match-day";
import { ClubMark, MatchScore, Scene, Scoreline } from "@/ui/player-art";
import { useState } from "react";
import { Alert, Pressable, Share, View } from "react-native";
import { matchOutcome, matchRosters, providerMatchMode } from "@futrob/sdk";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { navigationCopy } from "@/modules/navigation/navigation-copy";
import { StackFrame } from "@/modules/navigation/stack-frame";
import { Card, EmptyState, ErrorState, Icon, LoadingState, Tabs, Text } from "@/ui";
import { playerSpaceCopy } from "./player-space-copy";
import { usePersonalClub, useRecentMatch } from "./player-space-data";
import { EaPrerequisite } from "./manual-player-states";
import { LoginRedirect, PrerequisiteState } from "./player-space-states";

type Section = "summary" | "players" | "data";

/**
 * Detail of one provider match from Mis partidos. It reads its own resource for the full
 * line-ups; a match outside EA's recent window is `not_found`, never an empty match.
 */
export function MatchDetailScreen({
  providerKey,
  externalMatchId,
}: {
  providerKey: "ea-clubs" | "manual" | "screenshot-ocr";
  externalMatchId: string;
}) {
  const { language } = useMobileCopy();
  const copy = playerSpaceCopy(language);
  const destinations = navigationCopy(language).destinations;
  const personal = usePersonalClub();
  // Wait for the profile so the detail is read once, for the personal space's club.
  const query = useRecentMatch(
    { providerKey, externalMatchId, externalClubId: personal.clubId },
    !personal.profile.isPending,
  );
  const [section, setSection] = useState<Section>("summary");

  if (isUnauthorized(query.error) || isUnauthorized(personal.profile.error)) {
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
  const match = query.data?.status === "ready" ? query.data.match.match : null;
  const es = language === "es";

  function body() {
    if (query.isError) {
      return (
        <ErrorState
          title={copy.match.error}
          description={copy.matches.errorDescription}
          retryLabel={copy.retry}
          retrying={query.isFetching}
          onRetry={() => void query.refetch()}
        />
      );
    }
    if (!query.data) return <LoadingState label={copy.match.loading} />;
    const result = query.data;
    if (result.status === "not_found") {
      return (
        <EmptyState title={copy.match.notFoundTitle} description={copy.match.notFoundDescription} />
      );
    }
    if (result.status === "needs_club") {
      return (
        <EaPrerequisite loadingLabel={copy.match.loading} manual={manualMatches}>
          <PrerequisiteState
            title={copy.matches.needsClubTitle}
            description={copy.matches.needsClubDescription}
            actionLabel={destinations["ea-clubs"][0]}
            href="/player/ea-clubs"
          />
        </EaPrerequisite>
      );
    }
    if (result.status === "needs_game_account") {
      return (
        <EaPrerequisite loadingLabel={copy.match.loading} manual={manualMatches}>
          <PrerequisiteState
            title={copy.matches.needsGameAccountTitle}
            description={copy.matches.needsGameAccountDescription}
            actionLabel={destinations["game-accounts"][0]}
            href="/player/game-accounts"
          />
        </EaPrerequisite>
      );
    }

    const detail = result.match;
    const mode = providerMatchMode(detail);
    const rosters = matchRosters(detail);
    const when = formatMatchDate(detail.match.occurredAt, copy.locale);
    return (
      <>
        <Scene variant="match" teams={[detail.match.home, detail.match.away]}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: 4,
            }}
          >
            <Text role="small" color="muted-foreground">
              {[
                when,
                mode === "leagueMatch"
                  ? copy.matches.types[mode] + " EA"
                  : mode
                    ? copy.matches.types[mode]
                    : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            <OutcomeBadge outcome={matchOutcome(detail)} copy={copy} />
          </View>
          <View style={{ marginBottom: 6 }}>
            <Scoreline
              markSize={52}
              home={detail.match.home}
              away={detail.match.away}
              score={
                <MatchScore
                  size={30}
                  home={detail.match.home.goals}
                  away={detail.match.away.goals}
                />
              }
            />
          </View>
        </Scene>
        <Tabs
          variant="pills"
          stretch
          label={copy.match.tabsLabel}
          value={section}
          onChange={setSection}
          items={[
            { id: "summary", label: copy.match.summary },
            { id: "players", label: copy.match.players },
            { id: "data", label: copy.match.data },
          ]}
        />
        {section === "data" ? (
          <>
            <TeamStats teams={rosters} copy={copy} />
            {detail.kind === "played" ? (
              <AppearanceCard appearance={detail.appearance} copy={copy} />
            ) : null}
          </>
        ) : section === "summary" ? (
          <>
            {detail.kind === "played" ? (
              <AppearanceSummary appearance={detail.appearance} copy={copy} />
            ) : (
              <Card>
                <Text role="strong">{copy.matches.notPlayed}</Text>
              </Card>
            )}
            <TeamStats teams={rosters} copy={copy} summary />
          </>
        ) : (
          <Lineups
            appearance={detail.kind === "played" ? detail.appearance : undefined}
            teams={rosters}
            copy={copy}
            clubMark={(side) => <ClubMark club={detail.match[side]} size={26} />}
          />
        )}
      </>
    );
  }

  return (
    <StackFrame
      title={
        query.data?.status === "ready" && query.data.match.kind === "played"
          ? language === "es"
            ? "Mi partido"
            : "My match"
          : copy.match.title
      }
      action={
        match ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={es ? "Compartir partido" : "Share match"}
            style={{ minHeight: 44, width: 44, alignItems: "flex-end", justifyContent: "center" }}
            onPress={() => {
              const { home, away } = match;
              void Share.share({
                message: home.name + " " + home.goals + "–" + away.goals + " " + away.name,
              }).catch(() =>
                Alert.alert(es ? "No se pudo compartir el partido" : "Could not share match"),
              );
            }}
          >
            <Icon name="share" size={21} color="foreground" />
          </Pressable>
        ) : undefined
      }
      fallbackHref="/player/matches"
    >
      {body()}
    </StackFrame>
  );
}
