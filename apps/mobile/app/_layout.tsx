import { useState } from "react";
import { useExternalSync } from "@futrob/ui/hooks/use-external-sync";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { useFonts } from "expo-font";
import { createMobileQueryClient } from "@/modules/query/create-query-client";
import { SessionQueryClientProvider } from "@/modules/query/session-query-client-provider";
import { initMobileSentry, wrapRootLayout } from "@/observability/sentry";
import satoshiRegular from "../assets/fonts/Satoshi-Regular.ttf";
import satoshiMedium from "../assets/fonts/Satoshi-Medium.ttf";
import satoshiBold from "../assets/fonts/Satoshi-Bold.ttf";

initMobileSentry();

SplashScreen.preventAutoHideAsync().catch(() => {});

function RootLayout() {
  const [queryClient] = useState(createMobileQueryClient);
  const [fontsLoaded] = useFonts({
    "Satoshi-Regular": satoshiRegular,
    "Satoshi-Medium": satoshiMedium,
    "Satoshi-Bold": satoshiBold,
  });

  useExternalSync(() => {
    if (fontsLoaded) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded]);

  return (
    <SessionQueryClientProvider client={queryClient}>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="(auth)/login" />
        <Stack.Screen name="(auth)/signup" />
        <Stack.Screen name="(auth)/forgot-password" />
        <Stack.Screen name="(auth)/reset-password" />
        <Stack.Screen name="(onboarding)/welcome" />
        <Stack.Screen name="(onboarding)/[step]" />
        <Stack.Screen name="(home)/index" />
      </Stack>
    </SessionQueryClientProvider>
  );
}

export default wrapRootLayout(RootLayout);
