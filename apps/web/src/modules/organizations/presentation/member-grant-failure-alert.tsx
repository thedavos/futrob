import { Alert, AlertDescription } from "@futrob/ui";
import { FutrobApiError } from "@futrob/sdk";
import { PlanUpsellAlert } from "@/modules/billing/presentation/plan-upsell-alert.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";

/** A failed grant or revocation: a plan limit points to the plan, the rest explain themselves. */
type GrantFailure =
  | { readonly kind: "upsell"; readonly code: string }
  | { readonly kind: "message"; readonly key: ParameterlessMessageKey; readonly retry: boolean };

function grantFailure(error: Error): GrantFailure {
  if (!(error instanceof FutrobApiError)) {
    return { kind: "message", key: "organizations.members.grants.failure.failed", retry: true };
  }
  if (error.status === 402) return { kind: "upsell", code: error.code };
  if (error.code === "authorization.last_organizer") {
    return {
      kind: "message",
      key: "organizations.members.grants.failure.lastOrganizer",
      retry: false,
    };
  }
  if (error.code === "authorization.grant_not_found") {
    return { kind: "message", key: "organizations.members.grants.revoke.gone", retry: false };
  }
  if (error.status === 403) {
    return { kind: "message", key: "organizations.members.grants.failure.forbidden", retry: false };
  }
  return { kind: "message", key: "organizations.members.grants.failure.failed", retry: true };
}

export function GrantFailureAlert({
  error,
  organizationId,
  retry,
}: {
  readonly error: Error;
  readonly organizationId: string;
  readonly retry: () => void;
}) {
  const { t } = useI18n();
  const failure = grantFailure(error);
  if (failure.kind === "upsell") {
    return <PlanUpsellAlert code={failure.code} organizationId={organizationId} />;
  }
  if (failure.retry) return <RetryAlert message={t(failure.key)} retry={retry} t={t} />;
  return (
    <Alert variant="destructive">
      <AlertDescription>{t(failure.key)}</AlertDescription>
    </Alert>
  );
}
