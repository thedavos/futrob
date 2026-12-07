import { createFileRoute } from "@tanstack/react-router";
import { AuthFormHeader } from "@/modules/identity/presentation/auth-form-header.tsx";
import { ForgotPasswordForm } from "@/modules/identity/presentation/password-reset-forms.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_auth/forgot-password")({
  head: localizedHead("auth.forgotPassword.documentTitle", { noindex: true }),
  component: ForgotPasswordPage,
});

function ForgotPasswordPage() {
  const { t } = useI18n();
  return (
    <>
      <AuthFormHeader
        description={t("auth.forgotPassword.description")}
        title={t("auth.forgotPassword.title")}
      />
      <ForgotPasswordForm />
    </>
  );
}
