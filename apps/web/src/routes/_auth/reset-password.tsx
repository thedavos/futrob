import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { AuthFormHeader } from "@/modules/identity/presentation/auth-form-header.tsx";
import { ResetPasswordForm } from "@/modules/identity/presentation/password-reset-forms.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

/** The auth worker lands here with `token`, or with `error=INVALID_TOKEN` for a dead link. */
const resetSearchSchema = z.object({
  token: z.string().min(1).optional().catch(undefined),
  error: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/_auth/reset-password")({
  validateSearch: (search) => resetSearchSchema.parse(search),
  head: localizedHead("auth.resetPassword.documentTitle", { noindex: true }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const { token, error } = Route.useSearch();
  const { t } = useI18n();
  return (
    <>
      <AuthFormHeader title={t("auth.resetPassword.title")} />
      <ResetPasswordForm key={token} invalid={error !== undefined} token={token} />
    </>
  );
}
