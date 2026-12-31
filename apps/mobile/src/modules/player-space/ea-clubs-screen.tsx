import { isUnauthorized } from "@/modules/api/futrob-client";
import { ClubChoices } from "@/modules/navigation/club-choices";
import { useLocalSearchParams, useRouter } from "expo-router";
import { nativeRoute } from "@/modules/identity/native-route";
import { Badge, ClubMark } from "@/ui/player-art";
import { useState } from "react";
import { View } from "react-native";
import {
  CLUB_SEARCH_QUERY_MAX_LENGTH,
  EA_SEARCH_PLATFORM_OPTIONS,
  eaSearchPlatformFromGamePlatform,
  type EaSearchPlatform,
  type ExternalClubDto,
} from "@futrob/api-contracts";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { rememberPersonalClub } from "@/modules/navigation/personal-club";
import { StackFrame } from "@/modules/navigation/stack-frame";
import { theme } from "@/theme/theme";
import {
  Icon,
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  Input,
  List,
  ListItem,
  ListSection,
  LoadingState,
  Text,
} from "@/ui";
import { clubPlatformLabel, playerSpaceCopy } from "./player-space-copy";
import { useAssociateClub, useClubSearch, usePersonalClub } from "./player-space-data";
import { LoginRedirect } from "@/modules/identity/login-redirect";

type Copy = ReturnType<typeof playerSpaceCopy>;

/** Hard cap on clubs shown after a search, as on web. */
const MAX_RESULTS = 3;

/**
 * Clubes EA: the clubs associated with the player. Choosing one makes it the personal space's
 * club for every personal tab; «Añadir club» searches EA and associates a new one.
 */
export function EaClubsScreen() {
  const router = useRouter();
  const { language } = useMobileCopy();
  const copy = playerSpaceCopy(language);
  const params = useLocalSearchParams<{ add?: string; choose?: string }>();
  const choosing = params.choose === "1";
  const personal = usePersonalClub(choosing);
  const es = language === "es";
  const [switching, setSwitching] = useState(false);
  const account = personal.profile.data?.gameAccounts[0];
  const [adding, setAdding] = useState(params.add === "1");

  if (isUnauthorized(personal.profile.error)) return <LoginRedirect />;

  function selectClub(id: string) {
    rememberPersonalClub(id);
    setSwitching(false);
    if (choosing) router.replace(nativeRoute("/player/statistics"));
  }
  function body() {
    if (personal.profile.isError) {
      return (
        <ErrorState
          title={copy.clubs.error}
          description={copy.matches.errorDescription}
          retryLabel={copy.retry}
          retrying={personal.profile.isFetching}
          onRetry={() => void personal.profile.refetch()}
        />
      );
    }
    if (personal.profile.isPending || (choosing && personal.profile.isFetching))
      return <LoadingState label={copy.clubs.loading} />;
    const add = (
      <Button
        variant={personal.clubs.length === 0 ? "primary" : "secondary"}
        label={copy.clubs.add}
        onPress={() => setAdding(true)}
      />
    );
    if (personal.clubs.length === 0) {
      return (
        <EmptyState
          title={copy.clubs.emptyTitle}
          description={copy.clubs.emptyDescription}
          action={add}
        />
      );
    }
    return (
      <>
        <List>
          {personal.clubs.map((club) => {
            const selected = club.externalClubId === personal.clubId;
            return (
              <ListItem
                key={club.externalClubId}
                leading={
                  <ClubMark
                    size={26}
                    club={{ name: club.externalClubName, imageUrl: club.imageUrl }}
                  />
                }
                title={club.externalClubName}
                description={
                  "ID " +
                  club.externalClubId +
                  " · " +
                  clubPlatformLabel(club.platform, copy.platforms)
                }
                trailing={selected ? <Badge accent>{es ? "Activo" : "Active"}</Badge> : undefined}
                selected={selected}
                onPress={() => selectClub(club.externalClubId)}
              />
            );
          })}
        </List>
        <Button
          variant="outline"
          label={es ? "Cambiar de club" : "Switch club"}
          onPress={() => setSwitching(true)}
        />
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Icon name="info" size={18} />
          <Text
            role="small"
            color="muted-foreground"
            style={{ flex: 1, fontFamily: theme.fontFamily.regular }}
          >
            {es
              ? "Cambiar de club actualiza Inicio, Partidos y Estadísticas."
              : "Changing clubs updates Home, Matches and Stats."}
          </Text>
        </View>
        <Dialog
          title={es ? "Cambiar de club" : "Switch club"}
          customHeader
          open={switching}
          closeLabel={es ? "Cerrar" : "Close"}
          onClose={() => setSwitching(false)}
          actions={
            <>
              <Button
                variant="outline"
                label={es ? "Añadir otro club" : "Add another club"}
                onPress={() => {
                  setSwitching(false);
                  setAdding(true);
                }}
              />
              <Button
                variant="ghost"
                label={es ? "Cancelar" : "Cancel"}
                onPress={() => setSwitching(false)}
              />
            </>
          }
        >
          <Text role="heading">{es ? "Cambiar de club" : "Switch club"}</Text>
          <ClubChoices
            clubs={personal.clubs.map((c) => ({ ...c, name: c.externalClubName }))}
            selected={personal.clubId}
            onSelect={(c) => selectClub(c.externalClubId)}
          />
        </Dialog>
      </>
    );
  }

  return (
    <StackFrame
      title={language === "es" ? "Datos de juego" : "Game data"}
      fallbackHref="/player/more"
    >
      <Text role="title" style={{ lineHeight: 22.5 }}>
        {language === "es" ? "Cuenta de EA" : "EA account"}
      </Text>
      <List>
        <ListItem
          leading={<Icon name="gamepad" size={22} />}
          trailing={<Icon name="edit" size={18} />}
          title={account?.identifier ?? copy.gameAccounts.title}
          description={account ? copy.platforms[account.platform] : copy.gameAccounts.title}
          onPress={() => router.push(nativeRoute("/player/game-accounts"))}
        />
      </List>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          marginVertical: -10,
        }}
      >
        <Text role="title">{es ? "Mis clubes" : "My clubs"}</Text>
        {personal.clubs.length ? (
          <Button
            variant="ghost"
            accessibilityLabel={copy.clubs.add}
            label={es ? "Añadir" : "Add"}
            accent
            endIcon="chevron-right"
            onPress={() => setAdding(true)}
          />
        ) : null}
      </View>
      {body()}
      {adding ? (
        <AddClubDialog
          copy={copy}
          associatedIds={personal.clubs.map((club) => club.externalClubId)}
          defaultPlatform={eaSearchPlatformFromGamePlatform(
            personal.profile.data?.gameAccounts[0]?.platform ?? null,
          )}
          onClose={() => setAdding(false)}
        />
      ) : null}
    </StackFrame>
  );
}

function AddClubDialog({
  copy,
  associatedIds,
  defaultPlatform,
  onClose,
}: {
  copy: Copy;
  associatedIds: readonly string[];
  defaultPlatform: EaSearchPlatform;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [platform, setPlatform] = useState<EaSearchPlatform>(defaultPlatform);
  const [submitted, setSubmitted] = useState<{ query: string; platform: string } | null>(null);
  const results = useClubSearch(submitted);
  const associate = useAssociateClub();

  if (isUnauthorized(results.error) || isUnauthorized(associate.error)) return <LoginRedirect />;

  function search() {
    const query = name.trim();
    if (!query) return;
    // Asking again for what just failed keeps the same query key: nothing would refetch it.
    if (results.isError && submitted?.query === query && submitted.platform === platform) {
      void results.refetch();
      return;
    }
    setSubmitted({ query, platform });
  }

  function choose(club: ExternalClubDto) {
    associate.mutate(
      {
        providerKey: club.providerKey,
        externalClubId: club.externalClubId,
        platform: club.platform,
        gameEdition: club.gameEdition,
        name: club.name,
        imageUrl: club.imageUrl,
      },
      { onSuccess: onClose },
    );
  }

  function found() {
    if (submitted === null) return null;
    if (results.isError) {
      return (
        <Text role="caption" color="destructive" accessibilityRole="alert">
          {copy.clubs.searchError}
        </Text>
      );
    }
    if (!results.data) return <LoadingState label={copy.clubs.searching} rows={2} />;
    const clubs = results.data.clubs.slice(0, MAX_RESULTS);
    if (clubs.length === 0) {
      return (
        <Text role="caption" color="muted-foreground">
          {copy.clubs.noResults}
        </Text>
      );
    }
    return (
      <List>
        {clubs.map((club) => {
          const associated = associatedIds.includes(club.externalClubId);
          return (
            <ListItem
              key={club.externalClubId}
              leading={<ClubMark club={club} />}
              title={club.name}
              description={
                associated
                  ? copy.clubs.associated
                  : clubPlatformLabel(club.platform, copy.platforms)
              }
              disabled={associated || associate.isPending}
              onPress={() => choose(club)}
            />
          );
        })}
      </List>
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={copy.clubs.addTitle}
      description={copy.clubs.addDescription}
      closeLabel={copy.clubs.close}
    >
      <View style={{ gap: theme.spacing[4] }}>
        <Input
          label={copy.clubs.searchLabel}
          value={name}
          maxLength={CLUB_SEARCH_QUERY_MAX_LENGTH}
          onChangeText={setName}
          autoCorrect={false}
          returnKeyType="search"
          onSubmitEditing={search}
        />
        <ListSection title={copy.clubs.platformLabel}>
          <List label={copy.clubs.platformLabel}>
            {EA_SEARCH_PLATFORM_OPTIONS.map((option) => (
              <ListItem
                key={option.value}
                title={option.label}
                selected={platform === option.value}
                onPress={() => setPlatform(option.value)}
              />
            ))}
          </List>
        </ListSection>
        <Button
          variant="secondary"
          label={copy.clubs.search}
          loading={submitted !== null && results.isFetching}
          onPress={search}
        />
        {found()}
        {associate.isError ? (
          <Text role="caption" color="destructive" accessibilityRole="alert">
            {copy.clubs.associateFailed}
          </Text>
        ) : null}
      </View>
    </Dialog>
  );
}
