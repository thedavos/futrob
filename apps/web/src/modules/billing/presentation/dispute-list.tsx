import { FilterSearch } from "@/shared/presentation/filters/filter-search.tsx";
import { FilterPanel } from "@/shared/presentation/filters/filter-panel.tsx";
import { useId, useState } from "react";
import type { DisputeRow } from "@futrob/api-contracts";
import {
  CalendarBlankIcon,
  CaretRightIcon,
  CaretUpIcon,
  CheckCircleIcon,
  ClockIcon,
  FileTextIcon,
  ReceiptIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import {
  applyStyles,
  Caption,
  EmptyState,
  EmptyStateCopy,
  EmptyStateTitle,
  typography,
  vis,
} from "@futrob/ui";
import {
  FilterBar,
  FilterBarField,
  type FilterBarChip,
} from "@/shared/presentation/filters/filter-bar.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { StatusBadge } from "@/shared/presentation/status/status-badge.tsx";
import { styles } from "./plan-admin.styles.ts";
import { ui } from "./dispute-center.styles.ts";
import {
  formatAmount,
  groupCases,
  providers,
  statuses,
  type DeadlineGroup,
} from "./dispute-queue.ts";
import { Report } from "./dispute-report.tsx";

const icons = {
  soon: ClockIcon,
  overdue: WarningCircleIcon,
  later: CalendarBlankIcon,
  review: FileTextIcon,
  submitted: CheckCircleIcon,
  finished: CheckCircleIcon,
};
const normalize = (value: string) =>
  value.trim().normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function DisputeList({ rows, now }: { rows: readonly DisputeRow[]; now: number }) {
  const { t } = useI18n();
  const [selected, setSelected] = useState("");
  const [filters, setFilters] = useState({ q: "", status: "all", provider: "all" });
  const { q, provider, status } = filters;
  const id = useId();
  const change = (next: Partial<typeof filters>) => {
    setFilters({ ...filters, ...next });
    setSelected("");
  };
  const clear = () => change({ q: "", status: "all", provider: "all" });
  const fields = [
    {
      key: "provider" as const,
      label: t("billing.disputes.provider"),
      items: [
        { value: "all", label: t("billing.disputes.allProviders") },
        ...Object.entries(providers).map(([value, label]) => ({ value, label })),
      ],
    },
    {
      key: "status" as const,
      label: t("billing.disputes.status"),
      items: [
        { value: "all", label: t("billing.disputes.allStates") },
        ...statuses.map((value) => ({ value, label: t(`billing.disputes.${value}`) })),
      ],
    },
  ] as const;
  const query = normalize(q);
  const chips: FilterBarChip[] = fields.flatMap(({ key, label, items }) =>
    filters[key] === "all"
      ? []
      : [
          {
            id: key,
            name: label,
            value: items.find((item) => item.value === filters[key])?.label ?? "",
            onRemove: () => change({ [key]: "all" }),
          },
        ],
  );
  const filtered = rows.filter(
    (r) =>
      (provider === "all" || provider === r.provider) &&
      (status === "all" || status === r.status) &&
      (!query ||
        [r.externalId, r.reason, r.reference ?? ""].some((v) => normalize(v).includes(query))),
  );
  if (!rows.length)
    return (
      <EmptyState visual={ReceiptIcon}>
        <EmptyStateCopy>
          <EmptyStateTitle>{t("billing.disputes.empty")}</EmptyStateTitle>
        </EmptyStateCopy>
      </EmptyState>
    );
  return (
    <section {...applyStyles(styles.stack)}>
      <FilterBar label={t("billing.disputes.filter")} chips={chips} active={!!q} onClear={clear}>
        <FilterBarField className={styles.caseSearch}>
          <FilterSearch
            value={q}
            maxLength={160}
            label={t("billing.disputes.search")}
            onValueChange={(q) => change({ q })}
          />
        </FilterBarField>
        <FilterPanel
          fields={{
            provider: { label: fields[0].label, options: fields[0].items, value: provider },
            status: { label: fields[1].label, options: fields[1].items, value: status },
          }}
          onApply={(next) =>
            change({ provider: next.provider || "all", status: next.status || "all" })
          }
        />
      </FilterBar>
      <Caption>
        {t("billing.disputes.scope")} · {filtered.length} / {rows.length}
      </Caption>
      {filtered.length === 0 ? (
        <EmptyState visual="filtered">
          <EmptyStateCopy>
            <EmptyStateTitle>{t("billing.disputes.noMatch")}</EmptyStateTitle>
          </EmptyStateCopy>
        </EmptyState>
      ) : (
        <div>
          <div
            aria-hidden
            {...applyStyles(styles.columns, ui.grid, ui.headings, typography.caption)}
          >
            <span>{t("billing.disputes.caseColumn")}</span>
            <span>{t("billing.disputes.status")}</span>
            <span {...applyStyles(ui.right)}>{t("billing.disputes.amount")}</span>
            <span {...applyStyles(ui.right)}>{t("billing.disputes.timeColumn")}</span>
          </div>
          {groupCases(filtered, now).map(({ group, items }) => {
            const Icon = icons[group];
            return (
              <section key={group} aria-labelledby={id + group}>
                <h2
                  id={id + group}
                  {...applyStyles(
                    ui.heading,
                    typography.label,
                    group === "soon" && ui.urgent,
                    group === "overdue" && ui.expired,
                  )}
                >
                  <Icon aria-hidden size={16} />
                  {t(`billing.disputes.${group}`)}
                  <span {...applyStyles(styles.muted, typography.caption)}>{items.length}</span>
                </h2>
                <ul {...applyStyles(styles.list)}>
                  {items.map((row) => {
                    const key = row.provider + ":" + row.externalId;
                    return (
                      <CaseItem
                        key={key}
                        row={row}
                        group={group}
                        active={selected === key}
                        toggle={() => setSelected(selected === key ? "" : key)}
                      />
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </section>
  );
}

function CaseItem({
  row,
  group,
  active,
  toggle,
}: {
  row: DisputeRow;
  group: DeadlineGroup;
  active: boolean;
  toggle: () => void;
}) {
  const { t, locale } = useI18n();
  const id = useId();
  const Caret = active ? CaretUpIcon : CaretRightIcon;
  const pending = row.status === "open" && !row.submitted;
  const due = row.deadline
    ? new Date(row.deadline).toLocaleString(locale, {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;
  return (
    <li {...applyStyles(styles.item)}>
      <button
        type="button"
        aria-expanded={active}
        aria-controls={active ? id : undefined}
        onClick={toggle}
        {...applyStyles(ui.grid, styles.request, active && styles.selected)}
      >
        <span {...applyStyles(styles.line)}>
          <span {...applyStyles(ui.mark)}>
            <ReceiptIcon size={18} aria-hidden />
          </span>
          <span {...applyStyles(ui.summary)}>
            <span {...applyStyles(vis.srOnly)}>
              {t(active ? "common.close" : "billing.disputes.report")}{" "}
            </span>
            <span {...applyStyles(typography.label)}>{row.reason}</span>
            <span {...applyStyles(typography.caption, styles.muted)}>
              {providers[row.provider]} · {row.externalId}
            </span>
          </span>
        </span>
        <span {...applyStyles(ui.status)}>
          <StatusBadge appearance="inline" domain="billingDispute" status={row.status} />
        </span>
        <span {...applyStyles(typography.label, ui.right, ui.amount)}>
          {formatAmount(row.amount, row.currency, locale)}
        </span>
        <span
          {...applyStyles(
            typography.caption,
            styles.muted,
            ui.deadline,
            group === "soon" && ui.urgent,
            group === "overdue" && ui.expired,
            row.submitted && ui.sent,
          )}
        >
          {row.submitted ? (
            <>
              <CheckCircleIcon aria-hidden size={14} />
              {t("billing.disputes.submitted")}
            </>
          ) : pending && due ? (
            <>
              <ClockIcon aria-hidden size={14} />
              <time dateTime={row.deadline ?? undefined}>{due}</time>
            </>
          ) : pending ? (
            t("billing.disputes.noDate")
          ) : (
            "—"
          )}
        </span>
        <Caret size={16} aria-hidden {...applyStyles(ui.icon)} />
      </button>
      {active && (
        <div id={id} {...applyStyles(styles.panel)}>
          <Report row={row} expired={group === "overdue"} />
        </div>
      )}
    </li>
  );
}
