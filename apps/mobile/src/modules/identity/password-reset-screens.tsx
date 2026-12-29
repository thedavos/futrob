import { LOGIN_ROUTE } from "./session-gate";
import { EmailField, FormError } from "./auth-fields";
import { useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { BrandBar } from "./player-welcome";
import { OnboardingArt, StadiumBackdrop } from "@/ui/player-art";
import { Button, EmptyState, Input, Screen, Text } from "@/ui";
import { theme } from "@/theme/theme";
import {
  AUTH_ERROR_GENERIC,
  AuthError,
  INVALID_RESET_TOKEN,
  requestPasswordReset,
  resetPassword,
} from "@/modules/identity/auth-api";
import { AUTH_PASSWORD_HINT, validateEmail, validatePassword } from "./auth-validation";
import { localizeAuthMessage, useMobileCopy, type MobileCopyKey } from "./mobile-copy";

function Frame({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  return (
    <Screen scroll centered={false} gutter={24} background={<StadiumBackdrop />}>
      <View style={{ gap: theme.spacing[5], maxWidth: 400, width: "100%", alignSelf: "center" }}>
        <View style={{ gap: theme.spacing[2] }}>
          <BrandBar
            back={() => (router.canGoBack() ? router.back() : router.replace(LOGIN_ROUTE))}
          />
          <View style={{ marginTop: theme.spacing[5], marginBottom: theme.spacing[3] }}>
            <OnboardingArt name="permissions" size={116} />
          </View>
          <Text role="page">{title}</Text>
          {subtitle ? (
            <Text role="description" style={{ marginTop: -4 }} color="muted-foreground">
              {subtitle}
            </Text>
          ) : null}
        </View>
        {children}
      </View>
    </Screen>
  );
}

/** Asks for a reset link. The confirmation never says whether the account exists. */
export function ForgotPasswordScreen() {
  const router = useRouter();
  const { language, t } = useMobileCopy();
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const backToLogin = (
    <Button
      variant="ghost"
      label={t("backToLogin")}
      onPress={() => router.dismissTo(LOGIN_ROUTE)}
    />
  );

  async function handleSubmit() {
    const invalid = localizeAuthMessage(validateEmail(email.trim()), language);
    setEmailError(invalid);
    if (invalid) return;
    setFormError(null);
    setSubmitting(true);
    try {
      await requestPasswordReset(email.trim());
      setSent(true);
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

  if (sent) {
    return (
      <Frame title={t("forgotTitle")}>
        <EmptyState title={t("linkSentTitle")} description={t("linkSent")} action={backToLogin} />
      </Frame>
    );
  }

  return (
    <Frame title={t("forgotTitle")} subtitle={t("forgotSubtitle")}>
      <FormError message={formError} />
      <EmailField editable={!submitting} error={emailError} value={email} onChangeText={setEmail} />
      <View style={{ gap: theme.spacing[5] }}>
        <Button label={t("sendLink")} loading={submitting} onPress={handleSubmit} />
        {backToLogin}
      </View>
    </Frame>
  );
}

type ResetOutcome = "form" | "done" | "invalid";

/**
 * Opened by the `futrob://reset-password` deep link, which keeps the token the email carried.
 * A used or expired link (`error`, or `INVALID_TOKEN` on submit) offers to ask for another.
 */
export function ResetPasswordScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ token?: string; error?: string }>();
  const token = params.token ? params.token : null;
  const { language, t } = useMobileCopy();
  const [outcome, setOutcome] = useState<ResetOutcome>(
    token === null || params.error ? "invalid" : "form",
  );
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const notice = (title: MobileCopyKey, description: MobileCopyKey, action: React.ReactNode) => (
    <Frame title={t("resetTitle")}>
      <EmptyState title={t(title)} description={t(description)} action={action} />
    </Frame>
  );

  if (outcome === "invalid" || token === null) {
    return notice(
      "invalidLinkTitle",
      "invalidLink",
      <Button
        label={t("requestAnotherLink")}
        onPress={() => router.replace("/(auth)/forgot-password")}
      />,
    );
  }
  if (outcome === "done") {
    return notice(
      "passwordUpdatedTitle",
      "passwordUpdated",
      <Button label={t("login")} onPress={() => router.replace(LOGIN_ROUTE)} />,
    );
  }

  async function handleSubmit(resetToken: string) {
    const invalid = localizeAuthMessage(validatePassword(password), language);
    setPasswordError(invalid);
    if (invalid) return;
    setFormError(null);
    setSubmitting(true);
    try {
      // The reset ends the account's sessions on the server; a stored bearer of that account
      // gets 401 on its next request, which already sends this app back to sign-in.
      await resetPassword({ token: resetToken, newPassword: password });
      setOutcome("done");
    } catch (error) {
      if (error instanceof AuthError && error.code === INVALID_RESET_TOKEN) {
        setOutcome("invalid");
        return;
      }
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
    <Frame title={t("resetTitle")}>
      <FormError message={formError} />
      <View style={{ gap: theme.spacing[2] }}>
        <Input
          label={t("newPassword")}
          placeholder={t("newPasswordPlaceholder")}
          secureTextEntry
          autoComplete="password-new"
          textContentType="newPassword"
          editable={!submitting}
          error={passwordError}
          value={password}
          onChangeText={setPassword}
        />
        {passwordError ? null : (
          <Text role="caption" color="muted-foreground">
            {localizeAuthMessage(AUTH_PASSWORD_HINT, language)}
          </Text>
        )}
      </View>
      <Button label={t("savePassword")} loading={submitting} onPress={() => handleSubmit(token)} />
    </Frame>
  );
}
