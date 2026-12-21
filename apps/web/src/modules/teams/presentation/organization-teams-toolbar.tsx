"use client";

import { OptionSelect } from "@/shared/presentation/option-select.tsx";
import { FilterSearch } from "@/shared/presentation/filters/filter-search.tsx";
import type { CompetitionDto } from "@futrob/api-contracts";
import { FunnelSimpleIcon, TrophyIcon } from "@phosphor-icons/react";
import {
  applyStyles,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { OrganizationTeamsFilter } from "./organization-teams-model.ts";
import { pageStyles as styles } from "./organization-teams.styles.ts";

const STATUS_OPTIONS = ["all", "pending", "approved", "rejected", "none"] as const;

export function OrganizationTeamsToolbar({
  activeFilter,
  applyFilters,
  competitions,
  complete,
  showFilters,
}: {
  readonly activeFilter: OrganizationTeamsFilter;
  readonly applyFilters: (next: OrganizationTeamsFilter) => void;
  readonly competitions: readonly CompetitionDto[];
  readonly complete: boolean;
  readonly showFilters: boolean;
}) {
  const { t } = useI18n();
  const { query, status: statusFilter, competitionId: effectiveCompetition } = activeFilter;
  const competitionItems = [
    { value: "all", label: t("org.teams.filter.allCompetitions") },
    ...competitions.map((competition) => ({
      value: competition.id,
      label: competition.name,
    })),
  ];

  const statuses = STATUS_OPTIONS.filter(
    (option) => option !== "none" || effectiveCompetition === "all",
  ).map((value) => ({ value, label: t(`org.teams.filter.${value}`) }));
  return (
    <div role="search" {...applyStyles(styles.toolbar)}>
      <div {...applyStyles(styles.search)}>
        <FilterSearch
          label={t("org.teams.search")}
          value={query}
          onValueChange={(query) => applyFilters({ ...activeFilter, query })}
        />
      </div>
      {showFilters ? (
        <>
          <Select
            items={statuses}
            value={statusFilter}
            onValueChange={(value) => {
              const status = STATUS_OPTIONS.find((option) => option === value);
              if (status) applyFilters({ ...activeFilter, status });
            }}
          >
            <SelectTrigger
              dense
              aria-label={t("org.teams.filter.statusLabel")}
              className={styles.trigger}
            >
              <FunnelSimpleIcon aria-hidden size={16} {...applyStyles(styles.controlIcon)} />
              <SelectValue {...applyStyles(styles.value)} />
            </SelectTrigger>
            <SelectContent>
              {statuses.map((item) => (
                <SelectItem
                  key={item.value}
                  value={item.value}
                  disabled={item.value === "none" && !complete}
                >
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <OptionSelect
            items={competitionItems}
            value={effectiveCompetition}
            onValueChange={(value) => {
              if (value !== null)
                applyFilters({
                  ...activeFilter,
                  competitionId: value,
                  status: statusFilter === "none" ? "all" : statusFilter,
                });
            }}

            dense
            aria-label={t("org.teams.filter.competitionLabel")}
            className={styles.trigger}
            align="end"
            icon={<TrophyIcon aria-hidden size={16} {...applyStyles(styles.controlIcon)} />}
          />
        </>
      ) : null}
    </div>
  );
}
