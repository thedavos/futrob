import { OptionSelect } from "@/shared/presentation/option-select.tsx";
import { FilterChoices } from "@/shared/presentation/filters/filter-tabs.tsx";
import { applyStyles } from "@futrob/ui";
import { ShieldIcon } from "@phosphor-icons/react";
import {
  FilterBar,
  FilterBarField,
  type FilterBarChip,
} from "@/shared/presentation/filters/filter-bar.tsx";
import { styles } from "./competition-disputes-page.styles.ts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import {
  NO_DISPUTE_FILTERS,
  type CompetitionDisputesFilters,
  type DisputeStatusFilter,
  type DisputeTeamOption,
} from "./competition-disputes-filters.ts";

const ALL_VALUE = "__all__";

export function teamName(name: string | null, t: Translator) {
  return name ?? t("disputes.list.team.unnamed");
}

/** Status and Team controls for the disputes queue; `applied` already drops stale Teams. */
export function DisputeFilterBar({
  applied,
  counts,
  teams,
  onFiltersChange,
  t,
}: {
  readonly counts: Readonly<Record<DisputeStatusFilter, number>>;
  readonly applied: CompetitionDisputesFilters;
  readonly teams: readonly DisputeTeamOption[];
  readonly onFiltersChange: (filters: CompetitionDisputesFilters) => void;
  readonly t: Translator;
}) {
  const teamLabel = (team: DisputeTeamOption) => teamName(team.name, t);
  const chips: FilterBarChip[] = [];
  const selectedTeam = teams.find((team) => team.teamId === applied.teamId);
  if (selectedTeam) {
    chips.push({
      id: "team",
      icon: ShieldIcon,
      name: t("disputes.filter.team"),
      value: teamLabel(selectedTeam),
      onRemove: () => onFiltersChange({ ...applied, teamId: null }),
    });
  }
  const statusItems = [
    {
      value: ALL_VALUE,
      label: t("disputes.list.all"),
      count: counts.disputed + counts.organizer_review,
    },
    { value: "disputed", label: t("disputes.list.status.disputed"), count: counts.disputed },
    {
      value: "organizer_review",
      label: t("disputes.list.inReview"),
      count: counts.organizer_review,
    },
  ] as const;
  const teamItems = [
    { value: ALL_VALUE, label: t("disputes.filter.allTeams") },
    ...teams.map((team) => ({ value: team.teamId, label: teamLabel(team) })),
  ];

  return (
    <FilterBar
      chips={chips}
      active={!!applied.status}
      label={t("disputes.filter.label")}
      onClear={() => onFiltersChange(NO_DISPUTE_FILTERS)}
    >
      <div {...applyStyles(styles.filters)}>
        <FilterChoices
          label={t("disputes.filter.status")}
          value={applied.status ?? ALL_VALUE}
          items={statusItems}
          onChange={(status) =>
            onFiltersChange({ ...applied, status: status === ALL_VALUE ? null : status })
          }
        />
        <FilterBarField>
          <OptionSelect
            items={teamItems}
            onValueChange={(value) =>
              onFiltersChange({
                ...applied,
                teamId: !value || value === ALL_VALUE ? null : value,
              })
            }
            value={applied.teamId ?? ALL_VALUE}
            aria-label={t("disputes.filter.team")}
            dense
            teamOptions
            allTeamsValue={ALL_VALUE}
            icon={<ShieldIcon aria-hidden size={16} />}
          />
        </FilterBarField>
      </div>
    </FilterBar>
  );
}
