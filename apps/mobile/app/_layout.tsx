import { Platform } from "react-native";
import { theme } from "@/theme/theme";
import { useState } from "react";
import { useExternalSync } from "@futrob/ui/hooks/use-external-sync";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { useFonts } from "expo-font";
import { createMobileQueryClient } from "@/modules/query/create-query-client";
import { SessionQueryClientProvider } from "@/modules/query/session-query-client-provider";
import { captureUnexpectedError, initMobileSentry, wrapRootLayout } from "@/observability/sentry";
import satoshiRegular from "../assets/fonts/Satoshi-Regular.ttf";
import satoshiMedium from "../assets/fonts/Satoshi-Medium.ttf";
import satoshiBold from "../assets/fonts/Satoshi-Bold.ttf";

initMobileSentry();

SplashScreen.preventAutoHideAsync().catch(() => {});

const authTransition =
  Platform.OS === "ios"
    ? { animation: "fade" as const, animationDuration: theme.navigationDurationMs }
    : undefined;

function RootLayout() {
  const [queryClient] = useState(createMobileQueryClient);
  const [fontsLoaded, fontError] = useFonts({
    "Satoshi-Regular": satoshiRegular,
    "Satoshi-Medium": satoshiMedium,
    "Satoshi-Bold": satoshiBold,
  });

  useExternalSync(() => {
    if (fontError) captureUnexpectedError(fontError);
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded, fontError]);

  return (
    <SessionQueryClientProvider client={queryClient}>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="(auth)/login" options={authTransition} />
        <Stack.Screen name="(auth)/signup" options={authTransition} />
        <Stack.Screen name="(auth)/forgot-password" options={authTransition} />
        <Stack.Screen name="(auth)/reset-password" options={authTransition} />
        <Stack.Screen name="(onboarding)/welcome" />
        <Stack.Screen name="(onboarding)/[step]" />
        <Stack.Screen name="(home)/index" />
      </Stack>
    </SessionQueryClientProvider>
  );
}

export default wrapRootLayout(RootLayout);
