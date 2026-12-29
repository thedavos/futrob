import { PlayerBar } from "@/modules/navigation/context-tabs-layout";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { nativeRoute } from "@/modules/identity/native-route";
import { theme } from "@/theme/theme";
import { Icon, Screen, Text } from "@/ui";
import { accountCopy } from "./account-copy.ts";

export function useAccountCopy() {
  const mobile = useMobileCopy();
  return { ...mobile, copy: accountCopy(mobile.language) };
}

export function AccountFrame({
  title,
  children,
  backHref = "/account",
  accessibilityLabel,
}: {
  title: string;
  children: ReactNode;
  backHref?: string;
  accessibilityLabel?: string;
}) {
  const router = useRouter();
  const { copy } = useAccountCopy();
  return (
    <Screen scroll centered={false} contentPadding={8} bottomBar={<PlayerBar active="more" />}>
      <View style={{ gap: theme.spacing[4], maxWidth: 520, width: "100%", alignSelf: "center" }}>
        <View
          style={{ flexDirection: "row", alignItems: "center", gap: theme.spacing[1], top: -2 }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={copy.back}
            onPress={() =>
              router.canGoBack() ? router.back() : router.replace(nativeRoute(backHref))
            }
            style={{ width: 44, height: 44, justifyContent: "center" }}
          >
            <Icon name="back" size={23} color="foreground" />
          </Pressable>
          <Text role="title" accessibilityLabel={accessibilityLabel} accessibilityRole="header">
            {title}
          </Text>
        </View>
        {children}
      </View>
    </Screen>
  );
}

export function Status({ children }: { children: string }) {
  return (
    <Text color="muted-foreground" accessibilityLiveRegion="polite">
      {children}
    </Text>
  );
}

export function Problem({ children }: { children: string }) {
  return (
    <Text color="danger" accessibilityRole="alert" accessibilityLiveRegion="assertive">
      {children}
    </Text>
  );
}

export function Loading({ label }: { label: string }) {
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label}>
      <ActivityIndicator color={theme.colors.primary} />
    </View>
  );
}
