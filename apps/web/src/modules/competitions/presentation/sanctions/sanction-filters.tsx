import { applyStyles } from "@futrob/ui";
import { FilterBar, type FilterBarChip } from "@/shared/presentation/filters/filter-bar.tsx";
import { FilterPanel } from "@/shared/presentation/filters/filter-panel.tsx";
import { FilterSearch } from "@/shared/presentation/filters/filter-search.tsx";
import { FilterTabs } from "@/shared/presentation/filters/filter-tabs.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { SanctionSearch, groupSanctions } from "./sanction-search.ts";
import { SANCTION_TYPES, sanctionTypeLabel } from "./sanction-view.ts";
import { styles } from "./sanction-groups.styles.ts";

const statuses = ["all", "active", "revoked"] as const;
const targets = ["team", "player"] as const;

export function SanctionFilters({
  search,
  counts,
  onChange,
}: {
  readonly search: SanctionSearch;
  readonly counts: ReturnType<typeof groupSanctions>["counts"];
  readonly onChange: (next: SanctionSearch) => void;
}) {
  const { t } = useI18n();

  const change = (patch: SanctionSearch) => onChange({ ...search, ...patch });
  const chips: FilterBarChip[] = [];
  if (search.type)
    chips.push({
      id: "type",
      name: t("sanctions.impose.type"),
      value: sanctionTypeLabel(search.type, t),
      onRemove: () => change({ type: undefined }),
    });
  if (search.target)
    chips.push({
      id: "target",
      name: t("sanctions.column.target"),
      value: t(`sanctions.target.${search.target}`),
      onRemove: () => change({ target: undefined }),
    });
  return (
    <FilterBar
      label={t("sanctions.filter.label")}
      chips={chips}
      active={!!(search.q || search.status)}
      onClear={() => onChange({})}
    >
      <FilterTabs
        label={t("sanctions.column.status")}
        value={search.status ?? "all"}
        items={statuses.map((value) => ({
          value,
          label: t(`sanctions.filter.${value}`),
          count: counts[value],
        }))}
        onChange={(value) => change({ status: value === "all" ? undefined : value })}
      />
      <div {...applyStyles(styles.toolbar)}>
        <FilterSearch
          label={t("sanctions.filter.search")}
          value={search.q ?? ""}
          maxLength={120}
          onValueChange={(q) => change({ q: q || undefined })}
        />
        <FilterPanel
          fields={{
            type: {
              label: t("sanctions.impose.type"),
              value: search.type,
              options: [
                { value: "", label: t("sanctions.filter.types") },
                ...SANCTION_TYPES.map((value) => ({ value, label: sanctionTypeLabel(value, t) })),
              ],
            },
            target: {
              label: t("sanctions.column.target"),
              value: search.target,
              options: [
                { value: "", label: t("sanctions.filter.targets") },
                ...targets.map((value) => ({ value, label: t(`sanctions.target.${value}`) })),
              ],
            },
          }}
          onApply={(draft) =>
            change({
              type: SANCTION_TYPES.find((v) => v === draft.type),
              target: targets.find((v) => v === draft.target),
            })
          }
        />
      </div>
    </FilterBar>
  );
}
