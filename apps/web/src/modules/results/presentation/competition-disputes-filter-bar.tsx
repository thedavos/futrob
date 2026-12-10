import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@futrob/ui";
import {
  FilterBar,
  FilterBarField,
  type FilterBarChip,
} from "@/shared/presentation/filters/filter-bar.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import {
  NO_DISPUTE_FILTERS,
  type CompetitionDisputesFilters,
  type DisputeStatusFilter,
  type DisputeTeamOption,
} from "./competition-disputes-filters.ts";

const ALL_VALUE = "__all__";
const STATUSES = ["disputed", "organizer_review"] as const satisfies readonly DisputeStatusFilter[];

export function teamName(name: string | null, t: Translator) {
  return name ?? t("disputes.list.team.unnamed");
}

/** Status and Team controls for the disputes queue; `applied` already drops stale Teams. */
export function DisputeFilterBar({
  applied,
  teams,
  onFiltersChange,
  t,
}: {
  readonly applied: CompetitionDisputesFilters;
  readonly teams: readonly DisputeTeamOption[];
  readonly onFiltersChange: (filters: CompetitionDisputesFilters) => void;
  readonly t: Translator;
}) {
  const teamLabel = (team: DisputeTeamOption) => teamName(team.name, t);
  const chips: FilterBarChip[] = [];
  if (applied.status) {
    chips.push({
      id: "status",
      name: t("disputes.filter.status"),
      value: t(`disputes.list.status.${applied.status}`),
      onRemove: () => onFiltersChange({ ...applied, status: null }),
    });
  }
  const selectedTeam = teams.find((team) => team.teamId === applied.teamId);
  if (selectedTeam) {
    chips.push({
      id: "team",
      name: t("disputes.filter.team"),
      value: teamLabel(selectedTeam),
      onRemove: () => onFiltersChange({ ...applied, teamId: null }),
    });
  }
  const statusItems = [
    { value: ALL_VALUE, label: t("disputes.filter.allStatuses") },
    ...STATUSES.map((status) => ({ value: status, label: t(`disputes.list.status.${status}`) })),
  ];
  const teamItems = [
    { value: ALL_VALUE, label: t("disputes.filter.allTeams") },
    ...teams.map((team) => ({ value: team.teamId, label: teamLabel(team) })),
  ];

  return (
    <FilterBar
      chips={chips}
      label={t("disputes.filter.label")}
      onClear={() => onFiltersChange(NO_DISPUTE_FILTERS)}
    >
      <FilterBarField>
        <Select
          items={statusItems}
          onValueChange={(value) =>
            onFiltersChange({
              ...applied,
              status: STATUSES.find((status) => status === value) ?? null,
            })
          }
          value={applied.status ?? ALL_VALUE}
        >
          <SelectTrigger aria-label={t("disputes.filter.status")} dense>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {statusItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FilterBarField>
      <FilterBarField>
        <Select
          items={teamItems}
          onValueChange={(value) =>
            onFiltersChange({
              ...applied,
              teamId: !value || value === ALL_VALUE ? null : value,
            })
          }
          value={applied.teamId ?? ALL_VALUE}
        >
          <SelectTrigger aria-label={t("disputes.filter.team")} dense>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {teamItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FilterBarField>
    </FilterBar>
  );
}
