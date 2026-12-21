import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import {
  ArrowsClockwiseIcon,
  CaretDownIcon,
  CheckCircleIcon,
  CircuitryIcon,
  ClockCounterClockwiseIcon,
  ClockIcon,
  GaugeIcon,
  HardDrivesIcon,
  ListNumbersIcon,
  PulseIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import {
  applyStyles,
  Button,
  PageHeader,
  PageHeaderTitle,
  SectionTitle,
  Stat,
  StatGroup,
  StatLabel,
  typography,
  vis,
  type Icon,
} from "@futrob/ui";
import { addDays, compareTime } from "@futrob/shared-kernel";
import type { GameDataProviderKeyQuery } from "@futrob/api-contracts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { AdminAccessDenied } from "@/shared/presentation/admin/superuser-gate.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { MetricStatValue } from "@/shared/presentation/stats/metric-stat-value.tsx";
import { ShellPitch } from "@/shared/presentation/shell/shell-pitch.tsx";
import { StatusBadge } from "@/shared/presentation/status/status-badge.tsx";
import {
  latestCallResult,
  providerHealthView,
  type ProviderHealthView,
} from "./provider-health-model.ts";
import { styles } from "./provider-health-page.styles.ts";
import { useProviderHealthQuery } from "./provider-health-queries.ts";
import { ProviderHealthSkeleton } from "./provider-health-skeleton.tsx";
import { getDateTimeFormat, getNumberFormat } from "@/shared/presentation/intl-formatters.ts";

const PROVIDER_KEY: GameDataProviderKeyQuery = "ea-clubs";

/**
 * The `/admin` layout mounts this page only for a superuser; a 403 from the endpoint covers
 * access revoked since that check.
 */
export function ProviderHealthPage() {
  const { t } = useI18n();
  const query = useProviderHealthQuery(PROVIDER_KEY);
  const retry = () => {
    void query.refetch();
  };
  const denied = query.data === null;
  const pageLoading = query.data === undefined && !query.isError;

  let body: ReactNode;
  if (denied) {
    body = <AdminAccessDenied />;
  } else if (query.data) {
    body = (
      <>
        {query.isError ? (
          <RetryAlert
            message={t("providerHealth.refreshError")}
            retry={retry}
            t={t}
            variant="warning"
          />
        ) : null}
        <ProviderHealthContent view={providerHealthView(query.data)} />
      </>
    );
  } else if (query.isError) {
    body = <RetryAlert message={t("providerHealth.error")} retry={retry} t={t} />;
  } else {
    body = <ProviderHealthSkeleton />;
  }

  return (
    <main {...applyStyles(styles.main)}>
      <span aria-atomic="true" role="status" {...applyStyles(vis.srOnly)}>
        {pageLoading ? t("providerHealth.loading") : ""}
      </span>
      <PageHeader className={styles.header}>
        <div>
          <PageHeaderTitle>{t("providerHealth.title")}</PageHeaderTitle>
          <div {...applyStyles(typography.caption, styles.line, styles.subtitle)}>
            <ClockIcon aria-hidden size={14} />
            {t("providerHealth.subtitle")}
          </div>
        </div>
        <Button
          dense
          className={styles.refresh}
          aria-label={t("providerHealth.refresh")}
          disabled={query.isFetching}
          onClick={retry}
          type="button"
          variant="outline"
        >
          <ArrowsClockwiseIcon aria-hidden />
          <span {...applyStyles(styles.wide)}>{t("providerHealth.refresh")}</span>
        </Button>
      </PageHeader>
      <div aria-busy={pageLoading || undefined} {...applyStyles(styles.body)}>
        {body}
      </div>
    </main>
  );
}

type SnapshotProps = { readonly view: ProviderHealthView };

function ProviderHealthContent({ view }: SnapshotProps) {
  const { locale, t } = useI18n();
  const dateTime = getDateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  const time = getDateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  return (
    <>
      <Scoreboard view={view} />
      {!view.empty && (
        <>
          {view.successRate !== null && <CallResults view={view} />}
          <CacheBreakdown view={view} />
        </>
      )}
      <Diagnostics view={view} />
      <footer {...applyStyles(typography.caption, styles.between, styles.footer)}>
        <span {...applyStyles(styles.line)}>
          <ClockIcon aria-hidden size={14} />
          {dateTime.formatRange(view.windowStartedAt, view.observedAt)}
        </span>
        <span {...applyStyles(styles.line)}>
          <ArrowsClockwiseIcon aria-hidden size={14} />
          {t("providerHealth.window.observedAt", { time: time.format(view.observedAt) })}
        </span>
      </footer>
    </>
  );
}

function Scoreboard({ view }: SnapshotProps) {
  const { t, locale } = useI18n();
  const numbers = getNumberFormat(locale);
  const percent = getNumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });
  return (
    <section {...applyStyles(styles.board)} aria-label={t("providerHealth.metrics")}>
      <div {...applyStyles(styles.hero)}>
        <ShellPitch {...applyStyles(styles.pitch)} />
        <div {...applyStyles(styles.line, styles.status)}>
          <StatusBadge domain="providerHealth" status={view.status} />
          <span {...applyStyles(typography.body, styles.circuit)}>
            {t(`providerHealth.circuit.${view.circuitState}`)}
          </span>
        </div>
        <h2 {...applyStyles(typography.heading, styles.headline)}>
          {view.empty && view.status === "unknown"
            ? t("providerHealth.empty.title")
            : t(`providerHealth.headline.${view.status}`)}
        </h2>
        <p {...applyStyles(typography.body, styles.explanation)}>
          {view.status === "unknown"
            ? view.empty
              ? t("providerHealth.empty.description")
              : t("providerHealth.cacheOnly")
            : t(`providerHealth.summary.${view.circuitState}`)}
        </p>
      </div>
      {!view.empty && (
        <StatGroup layout="triple" className={styles.strip}>
          <Metric
            icon={ListNumbersIcon}
            label={t("providerHealth.metric.sample")}
            value={numbers.format(view.sampleSize)}
          />
          <Metric
            icon={PulseIcon}
            label={t("providerHealth.metric.successRate")}
            value={view.successRate === null ? null : percent.format(view.successRate)}
          />
          <Metric
            icon={GaugeIcon}
            label={t("providerHealth.metric.latency")}
            value={
              view.averageLatencyMs === null
                ? null
                : `${numbers.format(view.averageLatencyMs)} ${t("providerHealth.metric.unit.ms")}`
            }
          />
        </StatGroup>
      )}
    </section>
  );
}

function Metric({
  icon: Glyph,
  label,
  value,
}: {
  readonly icon: Icon;
  readonly label: string;
  readonly value: string | null;
}) {
  const { t } = useI18n();
  return (
    <Stat className={styles.metric}>
      <StatLabel className={styles.line}>
        <Glyph aria-hidden size={15} {...applyStyles(styles.wide)} />
        {label}
      </StatLabel>
      <MetricStatValue
        className={styles.metricValue}
        emptyLabel={t("providerHealth.metric.unavailable")}
        value={value}
      />
    </Stat>
  );
}

function CallResults({ view }: SnapshotProps) {
  const { t, locale } = useI18n();
  const numbers = getNumberFormat(locale);
  const date = getDateTimeFormat(locale, { month: "short", day: "numeric" });
  const time = getDateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  return (
    <section>
      <div {...applyStyles(styles.between)}>
        <SectionTitle className={typography.title}>{t("providerHealth.calls.title")}</SectionTitle>
        {compareTime(addDays(view.windowStartedAt, 1), view.observedAt) === 0 && (
          <span {...applyStyles(typography.caption, styles.period)}>
            {t("providerHealth.period")}
          </span>
        )}
      </div>
      <div aria-hidden {...applyStyles(styles.track)}>
        {view.successCount > 0 && (
          <span {...applyStyles(styles.segment(view.successCount), styles.correct)} />
        )}
        {view.failureCount > 0 && (
          <span {...applyStyles(styles.segment(view.failureCount), styles.failed)} />
        )}
      </div>
      <div {...applyStyles(typography.caption, styles.between, styles.muted)}>
        <span {...applyStyles(styles.line)}>
          <span {...applyStyles(styles.dot, styles.correct)} />
          {t("providerHealth.calls.success")}
          <strong {...applyStyles(styles.number)}>{numbers.format(view.successCount)}</strong>
        </span>
        <span {...applyStyles(styles.line)}>
          <span {...applyStyles(styles.dot, styles.failed)} />
          {t("providerHealth.calls.failure")}
          <strong {...applyStyles(styles.number)}>{numbers.format(view.failureCount)}</strong>
        </span>
      </div>
      <div {...applyStyles(styles.events)}>
        {(["lastSuccess", "lastFailure"] as const).map((key) => {
          const success = key === "lastSuccess";
          const Glyph = success ? CheckCircleIcon : WarningCircleIcon;
          const stamp = success ? view.lastSuccessfulAt : view.lastFailureAt;
          return (
            <div key={key} {...applyStyles(styles.event)}>
              <Glyph
                aria-hidden
                size={19}
                {...applyStyles(
                  !stamp ? styles.muted : success ? styles.positive : styles.negative,
                )}
              />
              <div {...applyStyles(styles.timestamp)}>
                <span {...applyStyles(typography.caption, styles.muted)}>
                  {t(`providerHealth.calls.${key}`)}
                </span>
                {stamp ? (
                  <time
                    dateTime={stamp.toISOString()}
                    {...applyStyles(typography.body, styles.number)}
                  >
                    {date.format(stamp)} · {time.format(stamp)}
                  </time>
                ) : (
                  <span {...applyStyles(typography.body, styles.muted)}>
                    {t("providerHealth.calls.never")}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Disclosure({
  icon: Glyph,
  title,
  children,
  hint,
}: {
  readonly icon: Icon;
  readonly title: string;
  readonly children: ReactNode;
  readonly hint?: string;
}) {
  return (
    <details {...applyStyles(styles.fold, stylex.defaultMarker())}>
      <summary {...applyStyles(typography.body, styles.summary)}>
        <Glyph aria-hidden size={16} />
        <span>{title}</span>
        {hint && (
          <span {...applyStyles(typography.caption, styles.muted)}>
            · <span>{hint}</span>
          </span>
        )}
        <CaretDownIcon aria-hidden size={15} {...applyStyles(styles.caret)} />
      </summary>
      <div {...applyStyles(typography.body, styles.detail)}>{children}</div>
    </details>
  );
}

function CacheBreakdown({ view }: SnapshotProps) {
  const { t, locale } = useI18n();
  const numbers = getNumberFormat(locale);
  const percent = getNumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });
  return (
    <div {...applyStyles(styles.divider)}>
      <Disclosure
        icon={HardDrivesIcon}
        title={t("providerHealth.cache.title")}
        hint={
          view.cacheHitRate === null
            ? t("providerHealth.metric.unavailable")
            : t("providerHealth.cache.rate", { rate: percent.format(view.cacheHitRate) })
        }
      >
        {view.cacheHitRate === null ? (
          t("providerHealth.cache.empty")
        ) : (
          <>
            <dl {...applyStyles(styles.counts)}>
              {(["hits", "stale", "misses"] as const).map((key) => (
                <div key={key} {...applyStyles(styles.between)}>
                  <dt>{t(`providerHealth.cache.${key}`)}</dt>
                  <dd {...applyStyles(styles.number)}>{numbers.format(view.cache[key])}</dd>
                </div>
              ))}
            </dl>
            <p {...applyStyles(typography.caption)}>{t("providerHealth.cache.note")}</p>
          </>
        )}
      </Disclosure>
    </div>
  );
}

function Diagnostics({ view }: SnapshotProps) {
  const { t } = useI18n();
  return (
    <section>
      <SectionTitle className={typography.title}>
        {t("providerHealth.diagnosis.title")}
      </SectionTitle>
      <div {...applyStyles(styles.divider, styles.diagnostics)}>
        <Disclosure icon={CircuitryIcon} title={t(`providerHealth.circuit.${view.circuitState}`)}>
          {t(`providerHealth.diagnosis.${view.circuitState}`)}
        </Disclosure>
        <Disclosure icon={ClockCounterClockwiseIcon} title={t("providerHealth.diagnosis.results")}>
          {t(`providerHealth.diagnosis.${latestCallResult(view)}`)}{" "}
          {view.failureCount > 0 && t("providerHealth.diagnosis.failures")}
        </Disclosure>
        <Disclosure icon={ClockIcon} title={t("providerHealth.diagnosis.sample")}>
          {t("providerHealth.diagnosis.explanation")}
        </Disclosure>
      </div>
    </section>
  );
}
