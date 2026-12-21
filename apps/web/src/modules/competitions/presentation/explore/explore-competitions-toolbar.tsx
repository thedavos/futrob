"use client";

import { useRef, useState } from "react";
import {
  competitionFormatSchema,
  competitionRegionSchema,
  exploreCompetitionsSortSchema,
} from "@futrob/api-contracts";
import { GAME_PLATFORM_VALUES } from "@futrob/shared-kernel";
import {
  applyStyles,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  useExternalSync,
} from "@futrob/ui";
import {
  GameControllerIcon,
  GlobeHemisphereWestIcon,
  TrophyIcon,
  SortAscendingIcon,
} from "@phosphor-icons/react";
import {
  competitionPlatformLabel,
  competitionRegionLabel,
} from "@/modules/competitions/presentation/competition-labels.ts";
import { FilterSearch } from "@/shared/presentation/filters/filter-search.tsx";
import { FilterPanel } from "@/shared/presentation/filters/filter-panel.tsx";
import { FilterTabs } from "@/shared/presentation/filters/filter-tabs.tsx";
import { FilterBar, type FilterBarChip } from "@/shared/presentation/filters/filter-bar.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { styles } from "./explore-competitions-page.styles.ts";
import {
  clearedExploreSearch,
  EXPLORE_STATUS_FILTERS,
  toExploreSearchParams,
  type ExploreCompetitionsSearch,
} from "./explore-search.ts";

const statuses = ["all", ...EXPLORE_STATUS_FILTERS] as const;
const sorts = exploreCompetitionsSortSchema.options;
const icons = { format: TrophyIcon, region: GlobeHemisphereWestIcon, platform: GameControllerIcon };
type Props = {
  readonly total?: number;
  readonly search: ExploreCompetitionsSearch;
  readonly onSearchChange: (next: ExploreCompetitionsSearch) => void;
  readonly t: Translator;
};

export function ExploreCompetitionsToolbar({ search, onSearchChange, t, total }: Props) {
  const [query, setQuery] = useState(search.q ?? "");
  const [prevSearchQuery, setPrevSearchQuery] = useState(search.q);
  if (search.q !== prevSearchQuery) {
    setPrevSearchQuery(search.q);
    setQuery(search.q ?? "");
  }
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useExternalSync(() => {
    return () => {
      if (debounceRef.current !== null) clearTimeout(debounceRef.current);
    };
  }, [search.q]);

  function patch(next: ExploreCompetitionsSearch) {
    if (debounceRef.current !== null) clearTimeout(debounceRef.current);
    const updated = toExploreSearchParams({ ...search, q: query.trim() || undefined, ...next });
    setQuery(updated.q ?? "");
    onSearchChange(updated);
  }

  function onQueryInput(next: string) {
    setQuery(next);
    if (debounceRef.current !== null) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      const q = next.trim() || undefined;
      if (q !== search.q) onSearchChange(toExploreSearchParams({ ...search, q }));
    }, 300);
  }

  const chips: FilterBarChip[] = [];
  function addChip(id: keyof typeof icons, name: string, value: string) {
    chips.push({ id, name, value, icon: icons[id], onRemove: () => patch({ [id]: undefined }) });
  }
  if (search.format)
    addChip(
      "format",
      t("player.competitions.explore.format.label"),
      t(`competitionRules.format.${search.format}`),
    );
  if (search.region)
    addChip(
      "region",
      t("player.competitions.explore.region.label"),
      competitionRegionLabel(search.region, t),
    );
  if (search.platform)
    addChip(
      "platform",
      t("player.competitions.explore.platform.label"),
      competitionPlatformLabel(search.platform),
    );

  const sortOptions = sorts.map((value) => ({
    value,
    label: t(`player.competitions.explore.sort.${value}`),
  }));
  return (
    <FilterBar
      chips={chips}
      active={!!(search.q || search.status)}
      label={t("org.competitions.filter.label")}
      onClear={() => {
        if (debounceRef.current !== null) clearTimeout(debounceRef.current);
        setQuery("");
        onSearchChange(clearedExploreSearch(search));
      }}
    >
      <FilterTabs
        label={t("player.competitions.explore.status.label")}
        value={search.status ?? "all"}
        items={statuses.map((value) => ({
          value,
          label: t(`player.competitions.explore.status.${value}`),
          count: value === (search.status ?? "all") ? total : undefined,
        }))}
        onChange={(status) => patch({ status: status === "all" ? undefined : status })}
      />
      <div {...applyStyles(styles.toolbarRow)}>
        <div {...applyStyles(styles.search)}>
          <FilterSearch
            label={t("player.competitions.explore.search.label")}
            placeholder={t("player.competitions.explore.search.placeholder")}
            maxLength={120}
            value={query}
            onValueChange={(value) => (value ? onQueryInput(value) : patch({ q: undefined }))}
          />
        </div>
        <FilterPanel
          fields={{
            format: {
              label: t("player.competitions.explore.format.label"),
              value: search.format,
              options: [
                { value: "", label: t("player.competitions.explore.format.all") },
                ...competitionFormatSchema.options.map((value) => ({
                  value,
                  label: t(`competitionRules.format.${value}`),
                })),
              ],
            },
            platform: {
              label: t("player.competitions.explore.platform.label"),
              value: search.platform,
              options: [
                { value: "", label: t("player.competitions.explore.platform.all") },
                ...GAME_PLATFORM_VALUES.map((value) => ({
                  value,
                  label: competitionPlatformLabel(value),
                })),
              ],
            },
            region: {
              label: t("player.competitions.explore.region.label"),
              value: search.region,
              options: [
                { value: "", label: t("player.competitions.explore.region.all") },
                ...competitionRegionSchema.options.map((value) => ({
                  value,
                  label: competitionRegionLabel(value, t),
                })),
              ],
            },
          }}
          onApply={(draft) =>
            patch({
              format: competitionFormatSchema.options.find((value) => value === draft.format),
              platform: GAME_PLATFORM_VALUES.find((value) => value === draft.platform),
              region: competitionRegionSchema.options.find((value) => value === draft.region),
            })
          }
        />
        <Select
          items={sortOptions}
          value={search.sort ?? "updated-desc"}
          onValueChange={(sort) => {
            if (sort) patch({ sort });
          }}
        >
          <SelectTrigger
            dense
            aria-label={t("player.competitions.explore.sort.label")}
            title={t(`player.competitions.explore.sort.${search.sort ?? "updated-desc"}`)}
            className={[styles.sort, search.sort === "name-asc" && styles.alphabetical]}
          >
            <SortAscendingIcon aria-hidden size={18} />
            <span {...applyStyles(styles.desktop)}>
              <SelectValue />
            </span>
          </SelectTrigger>
          <SelectContent>
            {sortOptions.map(({ label, value }) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </FilterBar>
  );
}
