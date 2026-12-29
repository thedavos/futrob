import { competitionHref } from "@/modules/competition/competition-read-frame";
import { PlayerEmptyState } from "@/ui/empty-state";
import { ActivityIndicator, View } from "react-native";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import type { MobileLanguage } from "@/modules/identity/mobile-copy";
import { nativeRoute } from "@/modules/identity/native-route";
import { LOGIN_ROUTE } from "@/modules/identity/session-gate";
import {
  rememberPersonalClub,
  useRememberedPersonalClub,
} from "@/modules/navigation/personal-club";
import { theme } from "@/theme/theme";
import { Button, EmptyState, Text } from "@/ui";
import { playerHomeCopy } from "./player-home-copy";
import { resolvePlayerHome } from "./player-home-model";
import {
  ClubChoices,
  Competitions,
  EaCard,
  Hero,
  Invitations,
  LastMatch,
  Performance,
} from "./player-home-sections";
import { RosterInvitationActions } from "./roster-invitation-actions";
import { usePlayerHome } from "./use-player-home";

/**
 * Personal home on `/player`. The `club` route param selects the club; without it the club this
 * session last chose, or else the first associated club, becomes the selection (FTR-PLAYER-006),
 * written back to the route.
 */
export function PlayerHomeScreen({ language }: { language: MobileLanguage }) {
  const router = useRouter();
  const { club } = useLocalSearchParams<{ club?: string }>();
  const copy = playerHomeCopy(language);
  const home = usePlayerHome(club || undefined, useRememberedPersonalClub());
  const open = (route: string) => router.push(nativeRoute(route));
  const selectClub = (externalClubId: string) => {
    rememberPersonalClub(externalClubId);
    router.setParams({ club: externalClubId });
  };

  if (home.unauthorized) {
    return <Redirect href={LOGIN_ROUTE} />;
  }
  if (!club && home.initialClub) {
    return <Redirect href={nativeRoute(`/player?club=${encodeURIComponent(home.initialClub)}`)} />;
  }

  if (!home.snapshot) {
    return home.failed && !home.loading ? (
      <EmptyState
        title={copy.loadFailedTitle}
        description={copy.loadFailedDescription}
        action={<Button label={copy.retry} onPress={home.retry} />}
      />
    ) : (
      <View accessibilityRole="progressbar" accessibilityLabel={copy.loading}>
        <ActivityIndicator color={theme.colors.primary} />
        <Text color="muted-foreground" style={{ textAlign: "center" }}>
          {copy.loading}
        </Text>
      </View>
    );
  }

  const model = resolvePlayerHome(home.snapshot);
  const clubs =
    home.snapshot.profile.kind === "ready" ? home.snapshot.profile.data.externalClubs : [];
  const slot = { copy, language, retry: home.retry, refreshing: home.loading };

  if (!clubs.length && model.kind === "select-club") {
    const es = language === "es";
    return (
      <View style={{ gap: 12, paddingTop: 8, flexGrow: 1 }}>
        <Text role="page" accessibilityRole="header">
          {copy.title}
        </Text>
        <PlayerEmptyState
          illustration="team"
          title={es ? "¿Dónde juegas?" : "Where do you play?"}
          description={
            es
              ? "Añade tu club de EA para ver sus partidos. Después podrás registrar tu ID para ver tu rendimiento."
              : "Add your EA club to see its matches. Then add your ID to see your performance."
          }
        >
          <Button
            label={es ? "Buscar mi club" : "Find my club"}
            onPress={() => open("/player/ea-clubs")}
          />
          <Button
            variant="ghost"
            label={es ? "Tengo una invitación" : "I have an invitation"}
            onPress={() => open("/player/invitations")}
          />
        </PlayerEmptyState>
      </View>
    );
  }
  const next = model.hero.kind === "next-encounter" ? model.hero.encounter : null;
  const kickoff = next?.scheduledStartAt ? new Date(next.scheduledStartAt).getTime() : null;
  const now = new Date().getTime();
  const preview = kickoff !== null && kickoff >= now && kickoff - now <= 120 * 60 * 1000;
  const last = <LastMatch slot={model.bottomLeft} {...slot} />;
  return (
    <View style={{ gap: 18 }}>
      <View style={{ gap: theme.spacing[1], paddingTop: 2, marginBottom: -6 }}>
        <View
          style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}
        >
          <Text role="page" accessibilityRole="header">
            {copy.title}
          </Text>
          <Button
            accent
            endIcon="chevron-right"
            label={language === "es" ? "Actividad" : "Activity"}
            variant="ghost"
            onPress={() => open("/player/activity")}
          />
        </View>
        {home.loading ? (
          <Text role="caption" color="muted-foreground" accessibilityLiveRegion="polite">
            {copy.updating}
          </Text>
        ) : null}
      </View>
      {model.headerCta === "refresh-matches" ? (
        <Button label={copy.refreshMatches} loading={home.loading} onPress={home.retry} />
      ) : null}
      {!preview ? last : null}
      <Hero model={model} clubs={clubs} onSelect={selectClub} {...slot} />
      {preview ? last : null}
      <Performance slot={model.performance} {...slot} />
      {model.performance.kind === "stats" ? (
        <Button
          variant="outline"
          endIcon="arrow"
          style={{ marginBottom: theme.spacing[8] }}
          label={language === "es" ? "Ver mis estadísticas" : "View my statistics"}
          onPress={() => open("/player/statistics")}
        />
      ) : null}
      {!model.selectedClub && model.kind !== "dashboard" ? (
        <Button
          label={language === "es" ? "Buscar mi club" : "Find my club"}
          onPress={() => open("/player/ea-clubs")}
        />
      ) : null}
      <Invitations slot={model.invitations} {...slot} />
      {home.snapshot.invitations.kind === "ready" ? (
        <RosterInvitationActions
          invitations={home.snapshot.invitations.data.invitations}
          language={language}
          refresh={home.retry}
        />
      ) : null}
      {model.selectedClub ? (
        <Text role="title">{copy.activity(model.selectedClub.externalClubName)}</Text>
      ) : null}
      <EaCard slot={model.eaCard} {...slot} />
      {clubs.length > 0 && model.kind === "dashboard" ? (
        <ClubChoices
          clubs={clubs}
          copy={copy}
          selected={model.selectedClub?.externalClubId}
          onSelect={selectClub}
        />
      ) : null}

      <Competitions
        slot={model.bottomRight}
        onOpen={(competition) =>
          open(
            competitionHref({
              organizationId: competition.organizationId,
              competitionId: competition.id,
            }),
          )
        }
        {...slot}
      />
    </View>
  );
}
