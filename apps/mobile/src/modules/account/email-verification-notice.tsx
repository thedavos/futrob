import { BrandBar } from "@/modules/identity/player-welcome";
import { useState } from "react";
import { OnboardingArt, Illustration, StadiumBackdrop } from "@/ui/player-art";
import { View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useActiveScreen } from "@/modules/query/use-active-screen";
import { mobileQueryKeys } from "@/modules/query/query-keys";
import { useSessionGeneration } from "@/modules/query/session-query-client-provider";
import { theme } from "@/theme/theme";
import { Button, Text, Dialog } from "@/ui";
import {
  AccountAuthError,
  getAccountEmailStatus,
  resendEmailVerification,
} from "./account-auth-api.ts";
import { Problem, Status, useAccountCopy } from "./account-frame.tsx";

/**
 * Persistent notice while the signed-in account has not confirmed its email (AUTH-02). It never
 * blocks the app; the link opens the web landing page and the notice goes once it is used.
 */
export function EmailVerificationNotice({
  hint,
  player = false,
}: {
  readonly hint?: string;
  player?: boolean;
}) {
  const { copy, language } = useAccountCopy();
  const [dismissed, setDismissed] = useState(false);
  const generation = useSessionGeneration();
  const queryClient = useQueryClient();
  const queryKey = mobileQueryKeys.emailVerification(generation);
  const active = useActiveScreen();
  const status = useQuery({
    queryKey,
    queryFn: getAccountEmailStatus,
    enabled: active,
    // A verification in the browser can finish at any moment; a verified email stays verified.
    staleTime: (query) => (query.state.data?.verified ? Number.POSITIVE_INFINITY : 0),
  });
  const resend = useMutation({
    mutationFn: (email: string) => resendEmailVerification(email),
    onError: (error) => {
      if (error instanceof AccountAuthError && error.code === "EMAIL_ALREADY_VERIFIED") {
        void queryClient.invalidateQueries({ queryKey });
      }
    },
  });

  // A failed status check stays quiet: the notice is a reminder, not a gate.
  const account = status.data;
  if (account == null || account.verified) return null;

  const rateLimited = resend.error instanceof AccountAuthError && resend.error.status === 429;
  const actions = (
    <>
      <Button
        variant="primary"
        label={
          resend.isPending
            ? copy.verifySending
            : player && language === "es"
              ? "Reenviar enlace"
              : copy.verifyResend
        }
        disabled={resend.isPending}
        onPress={() => resend.mutate(account.email)}
      />
      {resend.isSuccess ? <Status>{copy.verifySent}</Status> : null}
      {resend.isError ? (
        <Problem>{rateLimited ? copy.verifyRateLimited : copy.verifyError}</Problem>
      ) : null}
    </>
  );
  if (player && !dismissed) {
    const es = language === "es";
    const close = () => setDismissed(true);
    return (
      <Dialog
        fullScreen
        header={
          <View style={{ bottom: 4 }}>
            <BrandBar back={close} />
          </View>
        }
        background={<StadiumBackdrop />}
        open
        title="Futrob"
        closeLabel={es ? "Cerrar" : "Close"}
        onClose={close}
        actions={
          <>
            {actions}
            <Button
              variant="ghost"
              label={es ? "Volver a Inicio" : "Back to Home"}
              onPress={close}
            />
          </>
        }
      >
        <View style={{ marginTop: theme.spacing[2] }}>
          <OnboardingArt name="invitation" size={134} />
        </View>
        <Text role="page" style={{ textAlign: "center", marginTop: 4 }}>
          {es ? "Revisa tu correo" : "Check your email"}
        </Text>
        <Text
          color="muted-foreground"
          role="description"
          style={{ textAlign: "center", marginTop: -12 }}
        >
          {copy.verifyBody(account.email)}
        </Text>
      </Dialog>
    );
  }
  return (
    <View
      accessibilityRole="summary"
      style={{
        gap: theme.spacing[2],
        borderRadius: theme.corner.lg,
        borderWidth: 1,
        borderColor: theme.colors.warning,
        backgroundColor: theme.colors.surface,
        padding: theme.spacing[4],
      }}
    >
      <Illustration name="invitation" />
      <Text role="title">{copy.verifyTitle}</Text>
      <Text color="muted-foreground">{copy.verifyBody(account.email)}</Text>
      {hint ? <Text color="muted-foreground">{hint}</Text> : null}
      {actions}
    </View>
  );
}
