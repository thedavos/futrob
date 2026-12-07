import { createFileRoute } from "@tanstack/react-router";
import { AuthFormHeader } from "@/modules/identity/presentation/auth-form-header.tsx";
import { LoginForm } from "@/modules/identity/presentation/login-form.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_auth/login")({
  head: localizedHead("auth.login.documentTitle", {
    descriptionKey: "auth.login.metaDescription",
  }),
  component: LoginPage,
});

function LoginPage() {
  const { t } = useI18n();
  return (
    <>
      <AuthFormHeader description={t("auth.login.description")} title={t("auth.login.title")} />
      <LoginForm />
    </>
  );
}
