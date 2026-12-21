import { useId, useState } from "react";
import {
  ArrowsClockwiseIcon,
  CalendarBlankIcon,
  CaretDownIcon,
  CaretUpIcon,
  CheckCircleIcon,
  TrophyIcon,
  UsersThreeIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import type { GetOrganizationPlanResponse } from "@futrob/api-contracts";
import {
  Alert,
  AlertDescription,
  applyStyles,
  Caption,
  LoadingIndicator,
  Heading,
  Progress,
  ProgressIndicator,
  ProgressTrack,
  TextLink,
  typography,
  vis,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import type { PublicPlanCatalogState } from "./organization-plan-compare-dialog.tsx";
import { usageRows, type UsageId, type UsageRow } from "./organization-plan-model.ts";
import { styles } from "./organization-plan.styles.ts";
import {
  PLAN_ORDER,
  formatPlanDate,
  formatQuotaLimit,
  formatSyncQuota,
  planNameKey,
} from "./plan-copy.ts";

const icons = {
  activeCompetitions: TrophyIcon,
  staffMembers: UsersThreeIcon,
  providerSyncJobs: ArrowsClockwiseIcon,
};
type Props = {
  readonly plan: GetOrganizationPlanResponse;
  readonly catalog?: PublicPlanCatalogState;
};

function QuotaComparison({ plan, catalog, row }: Props & { readonly row: UsageRow }) {
  const { t, locale } = useI18n();
  const format = getNumberFormat(locale);
  if (!catalog || catalog.kind === "loading")
    return <LoadingIndicator label={t("billing.compare.loading")} />;
  if (catalog.kind === "error")
    return (
      <RetryAlert t={t} retry={catalog.retry} message={t("billing.compare.catalogUnavailable")} />
    );
  if (!catalog.plans.length) return <Caption>{t("billing.compare.catalogUnavailable")}</Caption>;
  return (
    <dl {...applyStyles(styles.matrix)}>
      {PLAN_ORDER.map((key) => {
        const current = key === plan.plan.key;
        const item = current ? plan.plan : catalog.plans.find((p) => p.key === key);
        if (!item) return null;
        const value = current
          ? formatQuotaLimit(row.limit, format, t)
          : row.id === "providerSyncJobs"
            ? formatSyncQuota(item, format, t)
            : formatQuotaLimit(item.entitlements.limits[row.id], format, t);
        return (
          <div key={key} {...applyStyles(styles.column, current && styles.current)}>
            <dt {...applyStyles(typography.caption, styles.columnName)}>
              {t(planNameKey(key))}
              {current ? (
                <>
                  <CheckCircleIcon size={14} aria-hidden />
                  <span {...applyStyles(vis.srOnly)}>{t("billing.plan.current")}</span>
                </>
              ) : null}
            </dt>
            <dd {...applyStyles(typography.label, styles.limit)}>{value}</dd>
          </div>
        );
      })}
    </dl>
  );
}

function UsageTile({
  row,
  open,
  toggle,
  controls,
}: {
  readonly row: UsageRow;
  readonly open: boolean;
  readonly toggle: () => void;
  readonly controls: string;
}) {
  const { t } = useI18n();
  const id = useId();
  const Icon = icons[row.id];
  const Caret = open ? CaretUpIcon : CaretDownIcon;
  const attention = row.level === "near" || row.level === "reached";
  const label = t(`billing.usage.${row.id}`);
  return (
    <li {...applyStyles(styles.tile, open && styles.selected)}>
      <div {...applyStyles(styles.meterTitle)}>
        <button
          type="button"
          aria-label={label}
          aria-expanded={open}
          aria-controls={controls}
          aria-describedby={id}
          onClick={toggle}
          {...applyStyles(typography.label, styles.toggle, open && styles.included)}
        >
          <Icon size={17} aria-hidden {...applyStyles(styles.fixedIcon)} />
          {row.id === "providerSyncJobs" ? t("billing.usage.syncShort") : label}
          <Caret size={14} aria-hidden {...applyStyles(styles.fixedIcon)} />
        </button>
        <span id={id} {...applyStyles(styles.quantity)}>
          {row.limit === null
            ? t("billing.usage.unlimited", { used: row.used })
            : t("billing.usage.value", { used: row.used, limit: row.limit })}
        </span>
      </div>
      {row.percent !== null ? (
        <Progress aria-label={label} value={row.percent}>
          <ProgressTrack className={styles.track}>
            <ProgressIndicator
              tone={
                row.level === "reached" ? "danger" : row.level === "near" ? "warning" : "default"
              }
            />
          </ProgressTrack>
        </Progress>
      ) : null}
      {row.remaining !== null ? (
        <Caption as="span" className={[styles.hint, attention && styles.attention]}>
          {attention ? <WarningIcon size={14} aria-hidden /> : null}
          {row.remaining === 0
            ? t("billing.usage.full")
            : t("billing.usage.remaining", { count: row.remaining })}
        </Caption>
      ) : null}
    </li>
  );
}

export function PlanUsage({ plan, catalog }: Props) {
  const { t, locale } = useI18n();
  const [selected, setSelected] = useState<UsageId | null>(null);
  const id = useId();
  const rows = usageRows(plan);
  const row = rows.find((r) => r.id === selected);
  const sync = plan.quotas.find((q) => q.quota === "provider_sync_jobs");
  return (
    <div {...applyStyles(styles.usage)}>
      <Heading as="h3" className={vis.srOnly}>
        {t("billing.usage.title")}
      </Heading>
      <ul {...applyStyles(styles.strip)}>
        {rows.map((r) => (
          <UsageTile
            key={r.id}
            row={r}
            controls={id}
            open={selected === r.id}
            toggle={() => setSelected(selected === r.id ? null : r.id)}
          />
        ))}
      </ul>
      <div id={id} hidden={!row}>
        {row ? (
          <section aria-label={t(`billing.usage.${row.id}`)} {...applyStyles(styles.detail)}>
            <div>
              <Heading as="h3" className={typography.label}>
                {t(`billing.usage.${row.id}`)}
              </Heading>
              <Caption as="p">{t(`billing.usage.detail.${row.id}`)}</Caption>
            </div>
            <QuotaComparison plan={plan} catalog={catalog} row={row} />
          </section>
        ) : null}
      </div>
      {rows
        .filter((r) => r.level === "reached")
        .map((r) => (
          <div key={r.id} {...applyStyles(styles.alert)}>
            <Alert variant="warning">
              <AlertDescription>{t(`billing.usage.reached.${r.id}`)}</AlertDescription>
            </Alert>
          </div>
        ))}
      <div {...applyStyles(styles.reset)}>
        {sync ? (
          <Caption className={styles.hint}>
            <CalendarBlankIcon size={16} aria-hidden />
            {t("billing.usage.resets", { date: formatPlanDate(sync.resetsAt, locale) })}
            {sync.fairUse ? ` · ${t("billing.usage.fairUse")}` : null}
          </Caption>
        ) : null}
        <TextLink render={<Link to="/pricing" />} text="caption">
          {t("billing.plan.compare")}
        </TextLink>
      </div>
    </div>
  );
}
