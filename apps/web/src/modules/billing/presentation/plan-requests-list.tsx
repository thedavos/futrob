import { FilterSearch } from "@/shared/presentation/filters/filter-search.tsx";
import { useId, useState } from "react";
import type { ListPlanRequestsResponse } from "@futrob/api-contracts";
import {
  CaretRightIcon,
  CaretUpIcon,
  PlusIcon,
  ShieldStarIcon,
  TrophyIcon,
} from "@phosphor-icons/react";
import {
  applyStyles,
  Badge,
  Button,
  Caption,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  typography,
} from "@futrob/ui";
import {
  FilterBar,
  FilterBarField,
  type FilterBarChip,
} from "@/shared/presentation/filters/filter-bar.tsx";
import { OrganizationAvatar } from "@/modules/organizations/presentation/organization-avatar.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { useAssignPlanMutation } from "./billing-queries.ts";
import { formatPlanDate, planNameKey } from "./plan-copy.ts";
import { styles } from "./plan-admin.styles.ts";

import { AssignmentEditor } from "./plan-assignment-editor.tsx";
type Requests = ListPlanRequestsResponse["requests"];
type RequestRow = Requests[number];
export type PlanAdminSearch = { q?: string; plan?: RequestRow["planKey"]; tab?: "player-plus" };
type Selection = { kind: "manual" } | { kind: "request"; id: string } | null;

function normalize(value: string) {
  return value
    .normalize("NFD")
    .replaceAll(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

export function PlanRequestsList({
  requests,
  search,
  onChange,
}: {
  readonly requests: Requests;
  readonly search: PlanAdminSearch;
  readonly onChange: (search: PlanAdminSearch) => void;
}) {
  const { t, locale } = useI18n();
  const [selected, select] = useState<Selection>(null);
  const assign = useAssignPlanMutation();
  const editorId = useId();
  const query = normalize(search.q ?? "");
  const visible = requests.filter(
    (r) =>
      (!search.plan || search.plan === r.planKey) &&
      (!query || [r.organizationName, r.organizationId].some((v) => normalize(v).includes(query))),
  );
  const manual = selected?.kind === "manual";
  function open(next: Selection) {
    if (assign.isPending) return;
    assign.reset();
    select(next);
  }
  function filter(next: PlanAdminSearch) {
    if (!manual) open(null);
    onChange(next);
  }
  const chips: FilterBarChip[] = [];
  if (search.plan)
    chips.push({
      id: "plan",
      name: t("billing.admin.queue.plan"),
      value: t(planNameKey(search.plan)),
      onRemove: () => filter({ ...search, plan: undefined }),
    });
  const options = [
    { label: t("billing.admin.queue.all"), value: "all" },
    { label: t("billing.plan.name.pro"), value: "pro" },
    { label: t("billing.plan.name.league"), value: "league" },
  ];
  function editor(request?: RequestRow) {
    return (
      <AssignmentEditor
        key={request?.requestedAt}
        id={editorId}
        request={request}
        requests={requests}
        assign={assign}
        onClose={() => open(null)}
        onSuccess={() => select(null)}
      />
    );
  }
  return (
    <section aria-label={t("billing.admin.queue.title")} {...applyStyles(styles.stack)}>
      <FilterBar
        label={t("billing.admin.queue.filter")}
        chips={chips}
        active={!!search.q}
        onClear={() => filter({})}
      >
        <FilterBarField className={styles.search}>
          <FilterSearch
            maxLength={160}
            label={t("billing.admin.queue.search")}
            value={search.q ?? ""}
            onValueChange={(q) => filter({ ...search, q: q || undefined })}
          />
        </FilterBarField>
        <FilterBarField className={styles.filter}>
          <Select
            items={options}
            value={search.plan ?? "all"}
            onValueChange={(value) =>
              filter({ ...search, plan: value === "pro" || value === "league" ? value : undefined })
            }
          >
            <SelectTrigger dense aria-label={t("billing.admin.queue.plan")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {options.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FilterBarField>
        <Button
          dense
          variant="outline"
          type="button"
          aria-expanded={manual}
          disabled={assign.isPending}
          onClick={() => open(manual ? null : { kind: "manual" })}
        >
          <PlusIcon size={16} aria-hidden />
          {t("billing.admin.queue.manual")}
        </Button>
      </FilterBar>
      {manual && editor()}
      {visible.length === 0 ? (
        <div {...applyStyles(styles.empty)}>
          <Caption>
            {t(requests.length ? "billing.admin.queue.noMatch" : "billing.admin.queue.empty")}
          </Caption>
        </div>
      ) : (
        <div>
          <div aria-hidden {...applyStyles(styles.row, styles.columns, typography.caption)}>
            <span>{t("billing.admin.queue.organization")}</span>
            <span>{t("billing.admin.queue.plan")}</span>
            <span>{t("billing.admin.queue.date")}</span>
            <span {...applyStyles(styles.end)}>{t("billing.admin.queue.action")}</span>
          </div>
          <ul {...applyStyles(styles.list)}>
            {visible.map((r) => {
              const expanded = selected?.kind === "request" && selected.id === r.organizationId;
              const plan = t(planNameKey(r.planKey));
              const date = formatPlanDate(r.requestedAt, locale);
              const Icon = r.planKey === "pro" ? ShieldStarIcon : TrophyIcon;
              return (
                <li key={r.organizationId} {...applyStyles(styles.item)}>
                  <button
                    type="button"
                    disabled={assign.isPending}
                    aria-expanded={expanded}
                    aria-controls={expanded ? editorId : undefined}
                    aria-label={
                      expanded
                        ? t("common.close")
                        : t("billing.admin.queue.assign", {
                            organization: r.organizationName,
                            plan,
                          })
                    }
                    aria-description={date}
                    onClick={() =>
                      open(expanded ? null : { kind: "request", id: r.organizationId })
                    }
                    {...applyStyles(styles.row, styles.request, expanded && styles.selected)}
                  >
                    <span {...applyStyles(styles.line)}>
                      <span {...applyStyles(styles.crest)}>
                        <OrganizationAvatar name={r.organizationName} size="row" />
                      </span>
                      <span {...applyStyles(typography.label)}>
                        {r.organizationName}
                        <span {...applyStyles(styles.mobileDate, typography.caption)}>{date}</span>
                      </span>
                    </span>
                    <Badge variant={r.planKey === "pro" ? "primary" : "info"}>
                      <Icon aria-hidden size={14} />
                      {plan}
                    </Badge>
                    <time dateTime={r.requestedAt} {...applyStyles(typography.body, styles.date)}>
                      {date}
                    </time>
                    <span {...applyStyles(styles.link, styles.end, typography.label)}>
                      {expanded ? t("common.close") : t("billing.admin.queue.assignLabel")}
                      {expanded ? (
                        <CaretUpIcon aria-hidden size={16} />
                      ) : (
                        <CaretRightIcon aria-hidden size={16} />
                      )}
                    </span>
                  </button>
                  {expanded && editor(r)}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
