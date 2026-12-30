import { Image, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { imageSource, PhotoShade } from "@/ui/player-art";
import tunnel from "../../../assets/player/tunnel-hero.jpg";
import { Button, Icon, Logo, Text } from "@/ui";
import { theme } from "@/theme/theme";
import { useMobileCopy } from "./mobile-copy";
import { LOGIN_ROUTE } from "./session-gate";

export function BrandBar({ back, step }: { back?: () => void; step?: number }) {
  const { language, toggleLanguage } = useMobileCopy();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        marginRight: -8,
        paddingTop: theme.spacing[1],
        marginBottom: -4,
        marginLeft: -8,
      }}
    >
      {back ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={language === "es" ? "Atrás" : "Back"}
          onPress={back}
          style={{ width: 44, height: 44, marginRight: -19, justifyContent: "center" }}
        >
          <Icon name="back" size={23} color="foreground" />
        </Pressable>
      ) : null}
      <Logo height={28} />
      <Text role="heading" style={{ flex: 1, fontSize: 23, lineHeight: 28, letterSpacing: -0.8 }}>
        Futrob
      </Text>
      {step ? (
        <Text role="small" color="muted-foreground">
          {language === "es" ? `Paso ${step} de 3` : `Step ${step} of 3`}
        </Text>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={language.toUpperCase()}
          onPress={toggleLanguage}
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "flex-end",
            gap: 4,
            minWidth: 44,
            minHeight: 44,
          }}
        >
          <Text role="strong">{language.toUpperCase()}</Text>
          <Icon name="chevron-down" size={13} color="foreground" />
        </Pressable>
      )}
    </View>
  );
}

export function PlayerWelcome() {
  const { language, t } = useMobileCopy();
  const es = language === "es";
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ backgroundColor: theme.colors.background }}
      contentContainerStyle={{ flexGrow: 1 }}
    >
      <View style={{ width: "100%", height: "62.2%", position: "absolute", overflow: "hidden" }}>
        <Image
          source={imageSource(tunnel)}
          style={{ width: "100%", height: "100%", alignSelf: "center", resizeMode: "cover" }}
        />
        <PhotoShade vertical shadeTop />
      </View>
      <View
        style={{
          flex: 1,
          paddingHorizontal: 24,
          paddingTop: insets.top + theme.spacing[1],
          paddingBottom: Math.max(insets.bottom, 48),
          gap: 12,
        }}
      >
        <BrandBar />
        <View style={{ flex: 1, minHeight: 220 }} />
        <Text
          role="heading"
          accessibilityRole="header"
          style={{
            fontSize: 36,
            lineHeight: 38.5,
            marginBottom: 2,
            maxWidth: 261,
            letterSpacing: -1.15,
          }}
        >
          {es ? "Tu historia en\nFC Clubs" : "Your FC Clubs story"}
        </Text>
        <Text role="description" color="muted-foreground" style={{ marginBottom: 24 }}>
          {es
            ? "Revisa tus partidos, sigue tus números y descubre cómo juegas con tu club."
            : "Review your matches, track your stats and see how you play with your club."}
        </Text>
        <View style={{ gap: 10 }}>
          <Button
            endIcon="arrow"
            label={es ? "Crear cuenta gratis" : "Create free account"}
            onPress={() => router.push("/(auth)/signup")}
          />
          <Button variant="outline" label={t("login")} onPress={() => router.push(LOGIN_ROUTE)} />
        </View>
      </View>
    </ScrollView>
  );
}
