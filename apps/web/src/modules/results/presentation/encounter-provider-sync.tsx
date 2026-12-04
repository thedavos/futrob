import { Alert, AlertDescription, Button, Caption } from "@futrob/ui";
import { CloudArrowDownIcon } from "@phosphor-icons/react";
import { PlanUpsellAlert } from "@/modules/billing/presentation/plan-upsell-alert.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import type { ProviderSyncState } from "./encounter-provider-sync-queries.ts";

/**
 * «Sincronizar con EA» asks EA for new matches and spends the organization's quota; the
 * refresh beside it only rereads candidates already stored.
 */
export function ProviderSyncButton({
  state,
  t,
}: {
  readonly state: ProviderSyncState;
  readonly t: Translator;
}) {
  const syncing = state.requesting || state.status?.state === "syncing";
  const coolingDown =
    (state.status?.state === "succeeded" || state.status?.state === "failed") &&
    state.status.cooldownUntil !== null;
  return (
    <Button disabled={syncing || coolingDown} onClick={state.request} variant="secondary">
      <CloudArrowDownIcon aria-hidden="true" />
      {syncing ? t("encounter.sync.syncing") : t("encounter.sync.action")}
    </Button>
  );
}

/** What the last sync did, and when the next one may start. Announced as it changes. */
export function ProviderSyncNotice({
  clock,
  state,
  t,
}: {
  readonly clock: Intl.DateTimeFormat;
  readonly state: ProviderSyncState;
  readonly t: Translator;
}) {
  const time = (iso: string) => clock.format(new Date(iso));
  const { failure, status } = state;
  return (
    <div aria-live="polite">
      {failure && "upsell" in failure ? (
        <PlanUpsellAlert code={failure.upsell} organizationId={state.organizationId} />
      ) : null}
      {failure && "code" in failure ? (
        <Alert variant="warning">
          <AlertDescription>{t.error(failure.code)}</AlertDescription>
        </Alert>
      ) : null}
      {status ? <SyncStatus status={status} t={t} time={time} /> : null}
    </div>
  );
}

function SyncStatus({
  status,
  t,
  time,
}: {
  readonly status: NonNullable<ProviderSyncState["status"]>;
  readonly t: Translator;
  readonly time: (iso: string) => string;
}) {
  switch (status.state) {
    case "idle":
      return null;
    case "syncing":
      return status.nextRetryAt ? (
        <Alert variant="warning">
          <AlertDescription>
            {t("encounter.sync.retrying", { time: time(status.nextRetryAt) })}
          </AlertDescription>
        </Alert>
      ) : (
        <Caption>{t("encounter.sync.inProgress")}</Caption>
      );
    case "succeeded":
      return (
        <Caption>
          {t("encounter.sync.lastSynced", { time: time(status.lastCompletedAt) })}
          {status.cooldownUntil
            ? ` ${t("encounter.sync.cooldown", { time: time(status.cooldownUntil) })}`
            : null}
        </Caption>
      );
    case "failed":
      return (
        <Alert variant="warning">
          <AlertDescription>
            {t("encounter.sync.failed")}{" "}
            {status.cooldownUntil
              ? t("encounter.sync.cooldown", { time: time(status.cooldownUntil) })
              : t("encounter.sync.retryNow")}
          </AlertDescription>
        </Alert>
      );
    default: {
      const exhaustive: never = status;
      return exhaustive;
    }
  }
}
