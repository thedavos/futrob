import { isUnauthorized } from "@/modules/api/futrob-client";
import { ClubChoices } from "./club-choices";
import { Avatar, ClubMark } from "@/ui/player-art";
import { useSessionUser } from "@/modules/identity/use-session-user";

import { memo, useState } from "react";
import { Pressable, View } from "react-native";
import { Redirect, useRouter } from "expo-router";
import {
  isSameWorkspaceContext,
  resolvePersonalExternalClubId,
  workspaceContextName,
  workspaceContextPath,
  type WorkspaceContext,
  type WorkspaceOptions,
} from "@futrob/sdk";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { nativeRoute } from "@/modules/identity/native-route";
import { LOGIN_ROUTE } from "@/modules/identity/session-gate";
import { theme } from "@/theme/theme";
import {
  Button,
  Dialog,
  ErrorState,
  Icon,
  List,
  ListItem,
  ListSection,
  LoadingState,
  Logo,
  Text,
} from "@/ui";
import { navigationCopy } from "./navigation-copy";
import { rememberPersonalClub } from "./personal-club";
import { useWorkspaceOptions } from "./use-workspace-options";

/**
 * The single context selector (design.md, «Selector de contexto (único)»), always reachable
 * from the shell header. Choosing an item switches the whole context; switching tabs never
 * does. Opening it reads the actor's spaces again.
 */
export const ContextSelector = memo(function ContextSelector({
  context: requested,
  profile = false,
}: {
  context: WorkspaceContext;
  profile?: boolean;
}) {
  const router = useRouter();
  const { language } = useMobileCopy();
  const copy = navigationCopy(language);
  const user = useSessionUser();
  const options = useWorkspaceOptions();
  const [open, setOpen] = useState(false);

  if (isUnauthorized(options.error)) {
    return <Redirect href={LOGIN_ROUTE} />;
  }

  const context = withDefaultClub(requested, options.data);
  const selectedClub =
    context.kind === "personal"
      ? options.data?.clubs.find((item) => item.externalClubId === context.externalClubId)
      : undefined;
  const kindLabel = copy.context[context.kind];
  const name = workspaceContextName(context, options.data);
  const title = name ?? kindLabel;
  const selectorTitle =
    context.kind === "personal"
      ? language === "es"
        ? "Cambiar de club"
        : "Switch club"
      : copy.selectorTitle;
  const branded = context.kind === "personal" && (!name || profile);

  function select(next: WorkspaceContext) {
    setOpen(false);
    if (next.kind === "personal" && next.externalClubId) {
      rememberPersonalClub(next.externalClubId);
    }
    if (!isSameWorkspaceContext(next, context)) {
      router.replace(nativeRoute(workspaceContextPath(next)));
    }
  }

  return (
    <>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          minHeight: 54,
          paddingTop: branded ? 2 : theme.spacing[1],
          gap: 8,
          marginRight: profile ? -12 : -2,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy.switchContext(title)}
          onPress={() => {
            setOpen(true);
            void options.refetch();
          }}
          style={({ pressed }) => ({
            flex: 1,
            minHeight: theme.controlHeight,
            flexDirection: "row",
            alignItems: "center",
            gap: branded ? 10 : theme.spacing[2],
            paddingHorizontal: theme.spacing[2],
            marginHorizontal: -theme.spacing[2],
            borderRadius: theme.corner.md,
            backgroundColor: pressed ? theme.colors.muted : "transparent",
          })}
        >
          {!branded && name && context.kind === "personal" ? (
            <ClubMark club={selectedClub ?? { name }} size={28} />
          ) : (
            <View style={{ width: 28, alignItems: "center" }}>
              <Logo height={28} />
            </View>
          )}
          <View style={{ flexShrink: 1 }}>
            {name && context.kind !== "personal" ? (
              <Text role="caption" color="muted-foreground" numberOfLines={1}>
                {kindLabel}
              </Text>
            ) : null}
            <Text
              role="label"
              style={{
                fontSize: branded ? 23 : 15,
                letterSpacing: branded ? -0.8 : 0,
                lineHeight: branded ? 28 : 21,
                fontFamily: theme.fontFamily.bold,
              }}
              numberOfLines={1}
            >
              {branded ? "Futrob" : title}
            </Text>
          </View>
          {!branded ? <Icon name="chevron-down" color="foreground" /> : null}
        </Pressable>
        {context.kind === "personal" ? (
          <>
            {(["activity", "more"] as const)
              .filter((id) => (profile ? id === "activity" : name || id !== "activity"))
              .map((id) => (
                <Pressable
                  key={id}
                  accessibilityRole="button"
                  accessibilityLabel={
                    id === "activity"
                      ? copy.destinations.activity[0]
                      : language === "es"
                        ? "Mi perfil"
                        : "My profile"
                  }
                  onPress={() => router.push(nativeRoute("/player/" + id))}
                  style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
                >
                  {id === "activity" ? (
                    <Icon size={23} name="bell" color="foreground" />
                  ) : user?.name ? (
                    <Avatar name={user.name} size={40} />
                  ) : (
                    <Icon size={30} name="more" color="primary" />
                  )}
                </Pressable>
              ))}
          </>
        ) : null}
      </View>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={selectorTitle}
        customHeader={context.kind === "personal"}
        actions={
          context.kind === "personal" ? (
            <>
              <Button
                variant="outline"
                label={language === "es" ? "Añadir otro club" : "Add another club"}
                onPress={() => {
                  setOpen(false);
                  router.push(nativeRoute("/player/ea-clubs?add=1"));
                }}
              />
              <Button
                variant="ghost"
                label={language === "es" ? "Cancelar" : "Cancel"}
                onPress={() => setOpen(false)}
              />
            </>
          ) : null
        }
        closeLabel={copy.close}
      >
        {context.kind === "personal" ? (
          <Text accessibilityRole="header" role="heading">
            {selectorTitle}
          </Text>
        ) : null}
        {options.data ? (
          <ContextOptions
            context={context}
            options={options.data}
            language={language}
            onSelect={select}
          />
        ) : options.isError ? (
          <ErrorState
            title={copy.optionsErrorTitle}
            description={copy.optionsErrorDescription}
            retryLabel={copy.retry}
            retrying={options.isFetching}
            onRetry={() => void options.refetch()}
          />
        ) : (
          <LoadingState label={copy.optionsLoading} />
        )}
      </Dialog>
    </>
  );
});

/** Without a chosen club, the personal space is the first associated club (as on web). */
function withDefaultClub(
  context: WorkspaceContext,
  options: WorkspaceOptions | undefined,
): WorkspaceContext {
  if (context.kind !== "personal" || context.externalClubId || !options) return context;
  const externalClubId = resolvePersonalExternalClubId(
    undefined,
    options.clubs.map((club) => club.externalClubId),
  );
  return externalClubId ? { kind: "personal", externalClubId } : context;
}

function ContextOptions({
  context,
  options,
  language,
  onSelect,
}: {
  context: WorkspaceContext;
  options: WorkspaceOptions;
  language: "es" | "en";
  onSelect: (context: WorkspaceContext) => void;
}) {
  const copy = navigationCopy(language);
  const active = (candidate: WorkspaceContext) => isSameWorkspaceContext(candidate, context);
  // The chosen club is the personal space's active item; without one, the space itself is.
  const competitions =
    context.kind === "organization"
      ? options.competitions
      : options.competitions.filter((item) => item.role !== "staff");
  if (context.kind === "personal" && options.clubs.length) {
    return (
      <ClubChoices
        clubs={options.clubs}
        selected={context.externalClubId}
        onSelect={(item) => onSelect(item.context)}
      />
    );
  }
  const personalActive =
    context.kind === "personal" && !options.clubs.some((club) => active(club.context));

  return (
    <>
      <List>
        <ListItem
          title={copy.context.personal}
          selected={personalActive}
          onPress={() => onSelect({ kind: "personal" })}
        />
      </List>
      {context.kind !== "personal" ? (
        <ListSection title={copy.groups.competitions}>
          {competitions.length === 0 ? (
            <Text role="caption" color="text-tertiary">
              {copy.empty.competitions}
            </Text>
          ) : (
            <List>
              {competitions.map((item) => (
                <ListItem
                  key={item.competitionId}
                  title={item.name}
                  description={copy.roles[item.role]}
                  selected={active(item.context)}
                  onPress={() => onSelect(item.context)}
                />
              ))}
            </List>
          )}
        </ListSection>
      ) : null}
      <ListSection title={copy.groups.clubs}>
        {options.clubs.length === 0 ? (
          <Text role="caption" color="text-tertiary">
            {copy.empty.clubs}
          </Text>
        ) : (
          <List>
            {options.clubs.map((item) => (
              <ListItem
                key={item.externalClubId}
                leading={<ClubMark club={item} />}
                description={"ID " + item.externalClubId}
                title={item.name}
                selected={active(item.context)}
                onPress={() => onSelect(item.context)}
              />
            ))}
          </List>
        )}
      </ListSection>
      {context.kind === "organization" ? (
        <ListSection title={copy.groups.organizations}>
          {options.organizations.length === 0 ? (
            <Text role="caption" color="text-tertiary">
              {copy.empty.organizations}
            </Text>
          ) : (
            <List>
              {options.organizations.map((item) => (
                <ListItem
                  key={item.organizationId}
                  title={item.name}
                  description={copy.roles[item.role]}
                  selected={active(item.context)}
                  onPress={() => onSelect(item.context)}
                />
              ))}
            </List>
          )}
        </ListSection>
      ) : null}
    </>
  );
}
