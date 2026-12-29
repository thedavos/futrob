import { TournamentHeader } from "@/modules/competition/tournament-header";
import { useRouter, usePathname, useGlobalSearchParams } from "expo-router";
import { forwardRef } from "react";
import { Platform, Pressable, View } from "react-native";
import { TabList, TabSlot, TabTrigger, Tabs, type TabTriggerSlotProps } from "expo-router/ui";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { workspaceContextPath, type WorkspaceContext } from "@futrob/sdk";
import { GateBoundary } from "@/modules/identity/gate-boundary";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { nativeRoute } from "@/modules/identity/native-route";
import { theme } from "@/theme/theme";
import { Icon, Text } from "@/ui";
import { ContextSelector } from "./context-selector";
import { contextTabs, type ContextTabId } from "./nav-registry";
import { navigationCopy } from "./navigation-copy";
import { useContextAccess } from "./use-context-access";

/**
 * Shell of one context: header with the context selector, the focused tab, and the bottom
 * tab bar. Mount it from the context's `(tabs)/_layout.tsx`. Detail screens live outside the
 * `(tabs)` group so they stack above the shell.
 */
export function ContextTabsLayout({ context }: { context: WorkspaceContext }) {
  return (
    <GateBoundary mode="ready">
      <ContextShell context={context} />
    </GateBoundary>
  );
}

function ContextShell({ context }: { context: WorkspaceContext }) {
  const insets = useSafeAreaInsets();
  const { language } = useMobileCopy();
  const copy = navigationCopy(language);
  const tabs = contextTabs(context, useContextAccess(context));

  const competition = context.kind === "competition";
  const pathname = usePathname();
  const { plus } = useGlobalSearchParams<{ plus?: string }>();
  const analysis = pathname === "/player/statistics" && plus === "1";
  const tournament = competition && /\/(standings|fixture)\/?$/.test(pathname);
  const router = useRouter();
  return (
    <Tabs style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <View
        style={{
          paddingTop: insets.top,
          paddingBottom: 0,
          paddingLeft: Math.max(insets.left, theme.spacing[4]),
          paddingRight: Math.max(insets.right, theme.spacing[4]),
          borderBottomWidth: tournament || context.kind === "personal" ? 0 : 1,
          borderBottomColor: theme.colors["border-subtle"],
        }}
      >
        {analysis ? null : tournament ? (
          <View style={{ gap: 16, paddingTop: 8, paddingBottom: 16 }}>
            <TournamentHeader
              scope={context}
              section={pathname.endsWith("/fixture") ? "fixture" : "standings"}
            />
          </View>
        ) : (
          <ContextSelector context={context} profile={pathname === "/player/more"} />
        )}
      </View>
      {competition ? null : <TabSlot />}
      <TabList asChild>
        <View
          accessibilityRole="tablist"
          accessibilityLabel={copy.tabBar}
          style={
            tournament
              ? {
                  flexDirection: "row",
                  marginHorizontal: 16,
                  borderBottomWidth: 1,
                  borderColor: theme.colors.border,
                }
              : competition
                ? { flexDirection: "row" }
                : barStyle(insets)
          }
        >
          {tabs.map((tab) => (
            <TabTrigger key={tab.id} name={tab.id} href={nativeRoute(tab.href)} asChild>
              <ContextTabButton
                compact={competition}
                icon={tab.id}
                label={
                  competition && tab.id === "fixture"
                    ? language === "es"
                      ? "Partidos"
                      : "Matches"
                    : context.kind === "personal"
                      ? personalLabel(copy, tab.id)
                      : competition && tab.id === "standings"
                        ? language === "es"
                          ? "Tabla"
                          : "Table"
                        : copy.tabs[tab.id]
                }
                allowed={
                  tab.allowed && (!tournament || tab.id === "fixture" || tab.id === "standings")
                }
              />
            </TabTrigger>
          ))}
          {competition ? (
            <Pressable
              accessibilityRole="tab"
              accessibilityLabel={copy.destinations.team[0]}
              style={{ flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center" }}
              onPress={() =>
                router.push(nativeRoute(workspaceContextPath(context) + "/team?view=player"))
              }
            >
              <Text role="label" color="muted-foreground" style={{ fontSize: 13, lineHeight: 20 }}>
                {copy.destinations.team[0]}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </TabList>
      {competition ? <TabSlot /> : null}
      {competition ? <PlayerBar active="competitions" /> : null}
    </Tabs>
  );
}

type ContextTabButtonProps = TabTriggerSlotProps & {
  compact?: boolean;
  icon: ContextTabId;
  label: string;
  allowed: boolean;
};

/** Compact tournament tabs use an underline. Player tabs use a lime icon and label. */
const ContextTabButton = forwardRef<View, ContextTabButtonProps>(function ContextTabButton(
  { compact, icon, label, allowed, isFocused = false, onPress, onLongPress },
  ref,
) {
  const iconOnly = compact && (icon === "overview" || icon === "more");
  if (!allowed && !isFocused) {
    return <View ref={ref} style={{ display: "none" }} />;
  }
  return (
    <Pressable
      ref={ref}
      accessibilityRole="tab"
      accessibilityLabel={label}
      aria-selected={isFocused}
      onPress={onPress}
      onLongPress={onLongPress}
      style={{
        flex: iconOnly ? 0 : 1,
        minWidth: iconOnly ? 44 : undefined,
        minHeight: theme.controlHeight,
        borderBottomColor: theme.colors.primary,
        borderBottomWidth: compact && isFocused ? 2 : 0,
        alignItems: "center",
        justifyContent: "center",
        gap: 4,
      }}
    >
      {compact && !iconOnly ? null : (
        <Icon name={icon} size={23} color={isFocused ? "primary" : "muted-foreground"} />
      )}
      {iconOnly ? null : (
        <Text
          role="label"
          color={isFocused ? "primary" : "muted-foreground"}
          numberOfLines={1}
          adjustsFontSizeToFit={!compact}
          minimumFontScale={0.75}
          style={{
            fontFamily: theme.fontFamily.bold,
            fontSize: compact ? 14 : 11.5,
            lineHeight: compact ? 20 : 15,
            letterSpacing: 0,
            paddingHorizontal: theme.spacing[1],
          }}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
});

function personalLabel(copy: ReturnType<typeof navigationCopy>, id: ContextTabId) {
  return id === "more" || id === "competitions" ? copy.playerTabs[id] : copy.tabs[id];
}
function barStyle(insets: ReturnType<typeof useSafeAreaInsets>) {
  // Leave room for the iOS home indicator without reserving the entire inset below the labels.
  // Android's navigation buttons need the full system inset.
  const paddingBottom =
    Platform.OS === "ios" && insets.bottom > 0
      ? Math.max(theme.spacing[4], insets.bottom - theme.spacing[4])
      : Math.max(theme.spacing[2], insets.bottom);
  return {
    flexDirection: "row" as const,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    backgroundColor: theme.colors.sidebar,
    paddingTop: 9,
    paddingBottom,
    paddingLeft: Math.max(5, insets.left),
    paddingRight: Math.max(5, insets.right),
  };
}
/** On a detail route the player tabs target the personal shell outside this stack. */
export function PlayerBar({
  active,
  onNavigate,
}: {
  active: ContextTabId;
  onNavigate?: () => void;
}) {
  const router = useRouter();
  const { language } = useMobileCopy();
  const copy = navigationCopy(language);
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={copy.tabBar}
      style={barStyle(useSafeAreaInsets())}
    >
      {contextTabs({ kind: "personal" }, undefined).map((tab) => (
        <ContextTabButton
          key={tab.id}
          allowed={tab.allowed}
          icon={tab.id}
          label={personalLabel(copy, tab.id)}
          isFocused={tab.id === active}
          onPress={() => {
            onNavigate?.();
            router.replace(nativeRoute(tab.href));
          }}
        />
      ))}
    </View>
  );
}
