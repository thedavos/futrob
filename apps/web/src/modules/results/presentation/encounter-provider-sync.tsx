import { Link } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import { providerSyncCooldown } from "@futrob/sdk";
import {
  applyStyles,
  Button,
  Caption,
  Progress,
  ProgressIndicator,
  ProgressTrack,
  typography,
} from "@futrob/ui";
import {
  ArrowRightIcon,
  CaretDownIcon,
  CheckCircleIcon,
  ClockCountdownIcon,
  ClockIcon,
  CloudArrowDownIcon,
  DatabaseIcon,
  GaugeIcon,
  LockIcon,
  PulseIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { PlanUpsellAlert } from "@/modules/billing/presentation/plan-upsell-alert.tsx";
import { planUpsellKey } from "@/modules/billing/presentation/plan-copy.ts";
import { EaLogo } from "@/shared/presentation/ea-logo.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { ShellPitch } from "@/shared/presentation/shell/shell-pitch.tsx";
import type { ProviderSyncState } from "./encounter-provider-sync-queries.ts";
import { syncStyles as styles } from "./encounter-provider-sync.styles.ts";

type SyncProps = {
  readonly state: ProviderSyncState;
  readonly clock: Intl.DateTimeFormat;
  readonly t: Translator;
};

const indicators = {
  available: CloudArrowDownIcon,
  syncing: PulseIcon,
  waiting: ClockCountdownIcon,
  succeeded: CheckCircleIcon,
  failed: WarningCircleIcon,
  denied: LockIcon,
  plan: GaugeIcon,
};

type Presentation = {
  readonly kind: keyof typeof indicators;
  readonly title: string;
  readonly detail: string;
};

function describeSync({ state, clock, t }: SyncProps): Presentation {
  const time = (iso: string) => clock.format(new Date(iso));
  const { status, failure, requesting } = state;
  if (requesting || status?.state === "syncing") {
    if (!requesting && status?.state === "syncing" && status.nextRetryAt) {
      return {
        kind: "waiting",
        title: t("encounter.sync.noResponse"),
        detail: t("encounter.sync.retrying", { time: time(status.nextRetryAt) }),
      };
    }
    return {
      kind: "syncing",
      title: t("encounter.sync.checking"),
      detail: t("encounter.sync.inProgress"),
    };
  }
  if (failure && "upsell" in failure) {
    const exhausted = failure.upsell === "game_data.sync_quota_exhausted";
    return {
      kind: "plan",
      title: t(exhausted ? "encounter.sync.exhausted" : "encounter.sync.limit"),
      detail: exhausted ? t("encounter.sync.kept") : t(planUpsellKey(failure.upsell)),
    };
  }
  if (failure) {
    const denied = failure.code === "game_data.encounter_sync_forbidden";
    return {
      kind: denied ? "denied" : "failed",
      title: t("encounter.sync.failed"),
      detail: t.error(failure.code),
    };
  }
  switch (status?.state) {
    case "failed":
      return {
        kind: "failed",
        title: t("encounter.sync.failed"),
        detail: t("encounter.sync.kept"),
      };
    case "succeeded":
      return {
        kind: "succeeded",
        title: t("encounter.sync.lastSynced", { time: time(status.lastCompletedAt) }),
        detail: t("encounter.sync.compare"),
      };
    case "idle":
    case undefined:
      return {
        kind: "available",
        title: t("encounter.sync.available"),
        detail: t("encounter.sync.usage"),
      };
  }
}

function SyncAction({
  state,
  clock,
  t,
  kind,
}: SyncProps & { readonly kind: Presentation["kind"] }) {
  if (kind === "denied") return null;
  if (kind === "plan") {
    return (
      <Button
        dense
        variant="secondary"
        role="link"
        render={<Link params={{ orgId: state.organizationId }} to="/orgs/$orgId/settings/plan" />}
      >
        {t("billing.upsell.action")}
        <ArrowRightIcon aria-hidden />
      </Button>
    );
  }
  const cooldown = providerSyncCooldown(state.status);
  const syncing = kind === "syncing" || kind === "waiting";
  const disabled = syncing || cooldown !== null;
  const label = syncing
    ? t(kind === "waiting" ? "encounter.sync.waiting" : "encounter.sync.syncing")
    : cooldown
      ? t("encounter.sync.cooldown", { time: clock.format(new Date(cooldown)) })
      : t(kind === "failed" ? "encounter.sync.retryNow" : "encounter.sync.action");
  return (
    <Button dense disabled={disabled} onClick={state.request} className={styles.action}>
      {disabled ? <ClockIcon aria-hidden /> : <CloudArrowDownIcon aria-hidden />}
      {label}
    </Button>
  );
}

/** A new EA request consumes quota. Refreshing the stored candidates is independent. */
export function ProviderSyncPanel({
  updatedAt,
  ...props
}: SyncProps & { readonly updatedAt: number }) {
  const { state, t, clock } = props;
  const { kind, title, detail } = describeSync(props);
  const Indicator = indicators[kind];
  const running = kind === "syncing" || kind === "waiting";
  const partialLimit =
    running && state.failure && "upsell" in state.failure ? state.failure.upsell : null;
  const tone =
    kind === "succeeded"
      ? styles.success
      : kind === "syncing" || kind === "available"
        ? styles.info
        : styles.warning;
  return (
    <div {...applyStyles(styles.panel)}>
      <div {...applyStyles(styles.band, tone)}>
        <ShellPitch {...applyStyles(styles.pitch)} />
        <div {...applyStyles(styles.line)}>
          <div {...applyStyles(styles.identity)}>
            <span {...applyStyles(styles.emblem)}>
              <EaLogo width={23} height={23} {...applyStyles(styles.logo)} />
              <Indicator aria-hidden weight="fill" size={17} {...applyStyles(styles.indicator)} />
            </span>
            <div aria-live="polite" aria-atomic="true" {...applyStyles(styles.copy)}>
              <span {...applyStyles(typography.subtitle, styles.title)}>{title}</span>
              <Caption>{detail}</Caption>
            </div>
          </div>
          <SyncAction {...props} kind={kind} />
        </div>
        {kind === "syncing" && (
          <Progress value={null} aria-label={t("encounter.sync.syncing")}>
            <ProgressTrack className={styles.track}>
              <ProgressIndicator className={styles.progress} />
            </ProgressTrack>
          </Progress>
        )}
      </div>
      {partialLimit && (
        <PlanUpsellAlert code={partialLimit} organizationId={state.organizationId} />
      )}
      <details {...applyStyles(styles.details, stylex.defaultMarker())}>
        <summary {...applyStyles(typography.caption, styles.summary)}>
          <span {...applyStyles(styles.meta)}>
            <DatabaseIcon size={14} aria-hidden />
            {t("encounter.candidates.updated", { time: clock.format(new Date(updatedAt)) })}
          </span>
          <span {...applyStyles(styles.toggle)}>
            {t("encounter.sync.details")}
            <CaretDownIcon size={14} aria-hidden {...applyStyles(styles.caret)} />
          </span>
        </summary>
        <div {...applyStyles(typography.caption, styles.help)}>
          <p>
            <strong>{t("encounter.sync.action")}</strong> {t("encounter.sync.explainRequest")}
          </p>
          <p>
            <strong>{t("encounter.candidates.refresh")}</strong>{" "}
            {t("encounter.sync.explainRefresh")}
          </p>
          <p>{t("encounter.candidates.description")}</p>
        </div>
      </details>
    </div>
  );
}
