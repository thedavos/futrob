import { storeKey } from "@/modules/player-insights/player-store";
import { PlayerStoreActions } from "@/modules/player-insights/player-store-actions";
import { useSessionUser } from "@/modules/identity/use-session-user";
import { playerRoute } from "@/modules/navigation/player-route";
import { PlusPreview } from "@/modules/player-insights/plus-preview";
import { useState } from "react";
import { Scene, Badge, Avatar } from "@/ui/player-art";
import {
  usePersonalClub,
  useEntryInvitations,
  useRosterInvitations,
} from "@/modules/player-space/player-space-data";
import { usePlayerPlusAccess, playerPlusScope } from "@/modules/player-insights/player-plus-data";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { nativeRoute } from "@/modules/identity/native-route";
import { logout } from "@/modules/identity/session-lifecycle";
import { HOME_ROUTE } from "@/modules/identity/session-gate";
import type { WorkspaceContext } from "@futrob/sdk";
import { Button, Icon, Dialog, List, ListItem, ListSection, Screen, Text } from "@/ui";
import { contextLinks, moreDestinations } from "./nav-registry";
import { navigationCopy } from "./navigation-copy";
import { useContextAccess } from "./use-context-access";

/**
 * «Más»: the context's destinations that do not earn a tab (see `contextLinks`), then account
 * actions, the same in every context.
 */
export function MoreScreen({ context }: { context: WorkspaceContext }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const { language, t, toggleLanguage } = useMobileCopy();
  const copy = navigationCopy(language);
  const access = useContextAccess(context);
  const player = context.kind === "personal";
  const destinations = moreDestinations(context, access);
  const links = contextLinks(context, access);

  return (
    <Screen scroll edges={["left", "right"]} centered={false}>
      <View
        style={{
          gap: player ? 12 : 14,
          paddingTop: player ? 10 : 0,
          maxWidth: 520,
          width: "100%",
          alignSelf: "center",
        }}
      >
        <Text role="page" accessibilityRole="header">
          {context.kind === "personal"
            ? language === "es"
              ? "Mi perfil"
              : "My profile"
            : copy.more.title}
        </Text>
        {context.kind === "personal" ? <PlayerIdentity /> : null}
        <List>
          <ListItem
            leading={<Icon name="more" size={22} />}
            title={player ? (language === "es" ? "Mi cuenta" : "My account") : copy.more.account}
            accessibilityLabel={copy.more.account}
            onPress={() => router.push(nativeRoute("/account"))}
          />
          <ListItem
            leading={<Icon name="language" size={22} />}
            title={player ? (language === "es" ? "Idioma" : "Language") : t("language")}
            trailing={
              player ? (
                <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
                  <Text role="small" color="muted-foreground">
                    {language === "es" ? "Español" : "English"}
                  </Text>
                  <Icon name="chevron-right" />
                </View>
              ) : null
            }
            accessibilityLabel={t("language")}
            onPress={toggleLanguage}
          />
        </List>
        <Button variant="outline" label={copy.more.signOut} onPress={() => setConfirm(true)} />
        {destinations.length > 0 ? (
          <List>
            {destinations.map((destination) => {
              const [title, description] = copy.destinations[destination.id];
              return (
                <ListItem
                  leading={
                    <Icon
                      size={19}
                      name={
                        destination.id === "teams"
                          ? "team"
                          : destination.id === "activity"
                            ? "bell"
                            : destination.id === "explore"
                              ? "search"
                              : "id"
                      }
                    />
                  }
                  key={destination.id}
                  title={title}
                  description={context.kind === "personal" ? undefined : description}
                  onPress={() => router.push(nativeRoute(playerRoute(destination.href)))}
                />
              );
            })}
          </List>
        ) : null}
        {links.length > 0 ? (
          <ListSection title={copy.context[context.kind]}>
            <List>
              {links.map((link) => (
                <ListItem
                  key={link.id}
                  title={copy.links[link.id]}
                  onPress={() => router.push(nativeRoute(playerRoute(link.href)))}
                />
              ))}
            </List>
          </ListSection>
        ) : null}
        <Dialog
          customHeader
          open={confirm}
          title={language === "es" ? "¿Cerrar sesión?" : "Sign out?"}
          closeLabel={copy.close}
          onClose={() => setConfirm(false)}

          actions={
            <>
              <Button
                variant="destructive"
                label={copy.more.signOut}
                onPress={() => void logout(() => router.replace(HOME_ROUTE))}
              />
              <Button
                variant="ghost"
                label={language === "es" ? "Cancelar" : "Cancel"}
                onPress={() => setConfirm(false)}
              />
            </>
          }
        >
          <Text role="page">{language === "es" ? "¿Cerrar sesión?" : "Sign out?"}</Text>
          <Text role="description" color="muted-foreground" style={{ marginTop: -12 }}>
            {language === "es"
              ? "Tendrás que iniciar sesión de nuevo para ver tus partidos en este dispositivo."
              : "Sign in again to see your matches on this device."}
          </Text>
        </Dialog>
      </View>
    </Screen>
  );
}

function PlayerIdentity() {
  const user = useSessionUser();
  const entries = useEntryInvitations().data?.invitations.filter(
    (i) => i.status === "pending",
  ).length;
  const invitations = useRosterInvitations().data?.invitations.filter(
    (i) => i.status === "pending",
  ).length;
  const { language } = useMobileCopy();
  const { profile, club, clubId } = usePersonalClub();
  const { active, free, personal, pausedStore } = usePlayerPlusAccess(
    playerPlusScope(profile.data, clubId),
    Boolean(storeKey()),
  );
  const router = useRouter();
  return (
    <>
      <Scene>
        <Avatar name={user?.name || "Futrob"} />
        <View style={{ gap: 4 }}>
          <Text role="heading">
            {user?.name || profile.data?.gameAccounts[0]?.identifier || "Futrob"}
          </Text>
          <Text role="small" color="muted-foreground">
            {[profile.data?.gameAccounts[0]?.identifier, club?.externalClubName]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        </View>
        {active ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Badge plus>Player Plus</Badge>
            <Badge tone="success">{language === "es" ? "Activo" : "Active"}</Badge>
          </View>
        ) : free ? (
          <Badge>Free</Badge>
        ) : null}
      </Scene>
      <List>
        <ListItem
          leading={<Icon name="gamepad" size={22} />}
          description={
            profile.data
              ? [
                  language === "es"
                    ? `${profile.data.gameAccounts.length} cuenta${profile.data.gameAccounts.length === 1 ? "" : "s"}`
                    : `${profile.data.gameAccounts.length} account(s)`,
                  `${profile.data.externalClubs.length} ${profile.data.externalClubs.length === 1 ? "club" : language === "es" ? "clubes" : "clubs"}`,
                ].join(" · ")
              : undefined
          }
          title={language === "es" ? "Datos de juego" : "Game data"}
          onPress={() => router.push(nativeRoute("/player/ea-clubs"))}
        />
        <ListItem
          leading={<Icon name="mail" size={22} />}
          description={
            invitations === undefined
              ? undefined
              : language === "es"
                ? `${invitations} de equipo${entries ? ` · ${entries} de competición` : ""}`
                : `Team invites · ${invitations}${entries ? ` · Competitions · ${entries}` : ""}`
          }
          title={language === "es" ? "Invitaciones" : "Invitations"}
          onPress={() => router.push(nativeRoute("/player/invitations"))}
        />
        {free && !pausedStore ? (
          <PlusPreview profile />
        ) : active ? (
          <ListItem
            leading={<Icon name="bolt" size={22} />}
            title="Player Plus"
            description={language === "es" ? "Ver mis análisis" : "View my analysis"}
            onPress={() => router.push(nativeRoute("/player/statistics?plus=1"))}
          />
        ) : null}
      </List>
      {(personal || pausedStore) && storeKey() ? <PlayerStoreActions manage /> : null}
    </>
  );
}
