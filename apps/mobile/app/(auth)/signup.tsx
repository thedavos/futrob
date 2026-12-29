import { EmailField, PasswordField, AccountLink, FormError } from "@/modules/identity/auth-fields";
import { useState } from "react";
import { Linking, Text as RNText, View } from "react-native";
import { useRouter } from "expo-router";
import { BrandBar } from "@/modules/identity/player-welcome";
import { Button, Input, Screen, Text } from "@/ui";
import { theme } from "@/theme/theme";
import { signUpEmail, AuthError, AUTH_ERROR_GENERIC } from "@/modules/identity/auth-api";
import { saveSession } from "@/modules/identity/session-store";
import {
  validateEmail,
  validatePassword,
  validateRequired,
} from "@/modules/identity/auth-validation";
import { localizeAuthMessage, useMobileCopy } from "@/modules/identity/mobile-copy";

const TERMS_URL = "https://futrob.com/terms";
const PRIVACY_URL = "https://futrob.com/privacy";

interface FieldErrors {
  name?: string | null;
  email?: string | null;
  password?: string | null;
}

export default function SignupScreen() {
  const router = useRouter();
  const { language, t } = useMobileCopy();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSignup() {
    const errors: FieldErrors = {
      name: localizeAuthMessage(validateRequired(name.trim()), language),
      email: localizeAuthMessage(validateEmail(email.trim()), language),
      password: localizeAuthMessage(validatePassword(password), language),
    };
    setFieldErrors(errors);
    if (errors.name || errors.email || errors.password) {
      return;
    }

    setFormError(null);
    setSubmitting(true);
    try {
      const session = await signUpEmail({
        name: name.trim(),
        email: email.trim(),
        password,
      });
      await saveSession(session);
      // A new actor starts in onboarding; pending invitation is consumed there.
      router.replace("/(onboarding)/welcome");
    } catch (error) {
      if (error instanceof AuthError && error.code === "USER_ALREADY_EXISTS") {
        setFieldErrors({ email: localizeAuthMessage(error.message, language) });
      } else {
        setFormError(
          localizeAuthMessage(
            error instanceof AuthError ? error.message : AUTH_ERROR_GENERIC,
            language,
          ),
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Screen scroll centered={false} gutter={24}>
      <View style={{ gap: theme.spacing[5], maxWidth: 400, width: "100%", alignSelf: "center" }}>
        <BrandBar back={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
        <View style={{ gap: theme.spacing[1], marginTop: theme.spacing[2] }}>
          <Text role="page" accessibilityRole="header">
            {t("signupTitle")}
          </Text>
          <Text role="description" color="muted-foreground">
            {t("signupSubtitle")}
          </Text>
        </View>

        <FormError message={formError} />

        <View style={{ gap: theme.spacing[5] }}>
          <Input
            icon="person"
            label={t("name")}
            placeholder={t("namePlaceholder")}
            autoCapitalize="words"
            autoComplete="name"
            textContentType="name"
            editable={!submitting}
            error={fieldErrors.name}
            value={name}
            onChangeText={setName}
          />
          <EmailField
            editable={!submitting}
            error={fieldErrors.email}
            value={email}
            onChangeText={setEmail}
          />
          <PasswordField
            create
            editable={!submitting}
            error={fieldErrors.password}
            value={password}
            onChangeText={setPassword}
          />
        </View>

        <View style={{ gap: theme.spacing[5] }}>
          <Text
            role="small"
            color="muted-foreground"
            style={{ fontFamily: theme.fontFamily.regular, lineHeight: 19 }}
          >
            {t("signupConsentLead")}{" "}
            <RNText
              accessibilityRole="link"
              onPress={() => void Linking.openURL(TERMS_URL)}
              style={{
                color: theme.colors["muted-foreground"],
                textDecorationLine: "underline",
              }}
            >
              {t("terms")}
            </RNText>
            {t("signupConsentJoiner")}
            <RNText
              accessibilityRole="link"
              onPress={() => void Linking.openURL(PRIVACY_URL)}
              style={{
                color: theme.colors["muted-foreground"],
                textDecorationLine: "underline",
              }}
            >
              {t("privacy")}
            </RNText>
            {t("signupConsentEnd")}
          </Text>
          <Button label={t("signup")} loading={submitting} onPress={handleSignup} />

          <AccountLink
            prompt={t("hasAccount")}
            label={t("login")}
            onPress={() => router.replace("/(auth)/login")}
          />
        </View>
      </View>
    </Screen>
  );
}
