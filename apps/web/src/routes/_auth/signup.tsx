import { createFileRoute } from "@tanstack/react-router";
import { AuthFormHeader } from "@/modules/identity/presentation/auth-form-header.tsx";
import { SignupForm } from "@/modules/identity/presentation/signup-form.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_auth/signup")({
  head: localizedHead("auth.signup.documentTitle", {
    descriptionKey: "auth.signup.metaDescription",
  }),
  component: SignupPage,
});

function SignupPage() {
  const { t } = useI18n();
  return (
    <>
      <AuthFormHeader description={t("auth.signup.description")} title={t("auth.signup.title")} />
      <SignupForm />
    </>
  );
}
