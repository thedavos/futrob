import { PlayerBar } from "@/modules/navigation/context-tabs-layout";
import type { ReactNode } from "react";
import { View, Pressable } from "react-native";
import { useRouter } from "expo-router";
import { GateBoundary } from "@/modules/identity/gate-boundary";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { nativeRoute } from "@/modules/identity/native-route";
import { theme } from "@/theme/theme";
import { Icon, Screen, Text } from "@/ui";

/**
 * A protected detail or operation screen that stacks above a context shell: back, title and
 * content. Without history (a deep link), back goes to `fallbackHref`.
 */
export function StackFrame({
  title,
  fallbackHref,
  children,
  header,
  action,
}: {
  title: string;
  fallbackHref: string;
  children: ReactNode;
  header?: ReactNode;
  action?: ReactNode;
}) {
  const router = useRouter();
  const { t } = useMobileCopy();
  return (
    <GateBoundary mode="ready">
      <Screen
        scroll
        centered={false}
        bottomBar={
          <PlayerBar
            active={
              fallbackHref === "/player"
                ? "home"
                : fallbackHref === "/player/matches"
                  ? "matches"
                  : fallbackHref.includes("/competitions")
                    ? "competitions"
                    : "more"
            }
          />
        }
      >
        <View style={{ gap: theme.spacing[4], maxWidth: 520, width: "100%", alignSelf: "center" }}>
          {header ?? (
            <View style={{ flexDirection: "row", alignItems: "center", minHeight: 48 }}>
              <Pressable
                style={{ width: 44, marginRight: -5, minHeight: 44, justifyContent: "center" }}
                accessibilityRole="button"
                accessibilityLabel={t("back")}
                onPress={() =>
                  router.canGoBack() ? router.back() : router.replace(nativeRoute(fallbackHref))
                }
              >
                <Icon name="back" size={23} color="foreground" />
              </Pressable>
              <Text role="title" accessibilityRole="header" style={{ flexShrink: 1 }}>
                {title}
              </Text>
              {action ? <View style={{ marginLeft: "auto" }}>{action}</View> : null}
            </View>
          )}
          {children}
        </View>
      </Screen>
    </GateBoundary>
  );
}
