import { EmailField, PasswordField, AccountLink, FormError } from "@/modules/identity/auth-fields";
import { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { BrandBar } from "@/modules/identity/player-welcome";
import { OnboardingArt, StadiumBackdrop } from "@/ui/player-art";
import { Button, Screen, Text } from "@/ui";
import { theme } from "@/theme/theme";
import { signInEmail, AuthError, AUTH_ERROR_GENERIC } from "@/modules/identity/auth-api";
import { saveSession } from "@/modules/identity/session-store";
import { validateEmail, validateRequired } from "@/modules/identity/auth-validation";
import { localizeAuthMessage, useMobileCopy } from "@/modules/identity/mobile-copy";

interface FieldErrors {
  email?: string | null;
  password?: string | null;
}

export default function LoginScreen() {
  const router = useRouter();
  const { language, t } = useMobileCopy();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleLogin() {
    const errors: FieldErrors = {
      email: localizeAuthMessage(validateEmail(email.trim()), language),
      // Existing credentials may predate the policy for new passwords.
      password: localizeAuthMessage(validateRequired(password), language),
    };
    setFieldErrors(errors);
    if (errors.email || errors.password) {
      return;
    }

    setFormError(null);
    setSubmitting(true);
    try {
      const session = await signInEmail({ email: email.trim(), password });
      await saveSession(session);
      router.replace("/");
    } catch (error) {
      setFormError(
        localizeAuthMessage(
          error instanceof AuthError ? error.message : AUTH_ERROR_GENERIC,
          language,
        ),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Screen scroll centered={false} gutter={24} background={<StadiumBackdrop />}>
      <View style={{ gap: theme.spacing[5], maxWidth: 400, width: "100%", alignSelf: "center" }}>
        <BrandBar back={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
        <View style={{ gap: theme.spacing[1] }}>
          <View style={{ marginTop: 8, marginBottom: 16 }}>
            <OnboardingArt name="shirt" size={104} />
          </View>
          <Text role="page" accessibilityRole="header">
            {t("loginTitle")}
          </Text>
          <Text role="description" color="muted-foreground">
            {t("loginSubtitle")}
          </Text>
        </View>

        <FormError message={formError} />

        <View style={{ gap: theme.spacing[5] }}>
          <EmailField
            editable={!submitting}
            error={fieldErrors.email}
            value={email}
            onChangeText={setEmail}
          />
          <PasswordField
            editable={!submitting}
            error={fieldErrors.password}
            value={password}
            onChangeText={setPassword}
          />
          <Text
            accessibilityRole="link"
            onPress={() => router.push("/(auth)/forgot-password")}
            color="primary"
            style={{ fontFamily: theme.fontFamily.bold, paddingVertical: 11, marginVertical: -12 }}
          >
            {t("forgotPassword")}
          </Text>
        </View>

        <View style={{ gap: theme.spacing[5] }}>
          <Button label={t("login")} loading={submitting} onPress={handleLogin} />

          <AccountLink
            prompt={t("noAccount")}
            label={language === "es" ? "Crear cuenta gratis" : "Create free account"}
            onPress={() => router.replace("/(auth)/signup")}
          />
        </View>
      </View>
    </Screen>
  );
}
