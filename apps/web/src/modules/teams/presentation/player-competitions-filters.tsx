import { OptionSelect } from "@/shared/presentation/option-select.tsx";
import { ShieldIcon, FunnelSimpleIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles } from "@futrob/ui";
import { FilterSearch } from "@/shared/presentation/filters/filter-search.tsx";
import { FilterTabs } from "@/shared/presentation/filters/filter-tabs.tsx";
import { FilterBar, type FilterBarChip } from "@/shared/presentation/filters/filter-bar.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  playerCompetitionTabs,
  type filterPlayerCompetitions,
  type PlayerCompetitionsSearch,
} from "./player-competitions-model.ts";

const small = "@container (max-width: 35rem)";
const styles = stylex.create({
  toolbar: { display: "flex", width: "100%", gap: "0.5rem", alignItems: "center" },
  search: { flexGrow: 1, minWidth: 0 },
  team: {
    maxWidth: { default: "12rem", [small]: "3.25rem" },
    gap: "0.25rem",
    paddingInline: { default: "0.75rem", [small]: "0.375rem" },
    flexShrink: 0,
  },
  value: {
    display: { default: "block", [small]: "none" },
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  icon: { display: { default: "none", [small]: "flex" } },
});
export function PlayerCompetitionFilters({
  model,
  onChange,
}: {
  readonly model: ReturnType<typeof filterPlayerCompetitions>;
  readonly onChange: (search: PlayerCompetitionsSearch) => void;
}) {
  const { t } = useI18n();
  const { teams, team, q, tab, groups, showSearch, showTabs } = model;
  const update = (patch: PlayerCompetitionsSearch) =>
    onChange({ q, team, tab: tab === "all" ? undefined : tab, ...patch });
  const teamLabel = t("encounters.list.filters.team");
  const items = [
    { value: "", label: t("encounters.list.filters.allTeams") },
    ...Array.from(teams, ([value, label]) => ({ value, label })),
  ];
  const chips: FilterBarChip[] = [];
  if (team)
    chips.push({
      id: "team",
      icon: ShieldIcon,
      name: teamLabel,
      value: teams.get(team) ?? "",
      onRemove: () => update({ team: undefined }),
    });
  const activeLabel = groups.active.some(({ competition }) => competition?.status !== "published")
    ? t("org.competitions.tabs.active")
    : t("player.home.competitions.status.published");
  const label = (value: (typeof playerCompetitionTabs)[number]) =>
    value === "active" ? activeLabel : t(`org.competitions.tabs.${value}`);
  if (!showSearch && !showTabs && teams.size < 2) return null;
  return (
    <FilterBar
      chips={chips}
      active={!!q || tab !== "all"}
      label={t("org.competitions.filter.label")}
      onClear={() => onChange({})}
    >
      {showTabs ? (
        <FilterTabs
          label={t("org.competitions.tabs.label")}
          value={tab}
          items={playerCompetitionTabs.map((value) => ({
            value,
            label: label(value),
            count: groups[value].length,
          }))}
          onChange={(value) => update({ tab: value === "all" ? undefined : value })}
        />
      ) : null}
      {showSearch || teams.size > 1 ? (
        <div {...applyStyles(styles.toolbar)}>
          {showSearch ? (
            <div {...applyStyles(styles.search)}>
              <FilterSearch
                label={t("player.competitions.search")}
                value={q ?? ""}
                maxLength={120}
                onValueChange={(q) => update({ q: q || undefined })}
              />
            </div>
          ) : null}
          {teams.size > 1 ? (
            <OptionSelect
              items={items}
              value={team ?? ""}
              onValueChange={(value) => update({ team: value || undefined })}
              dense
              aria-label={teamLabel}
              className={styles.team}
              valueClassName={styles.value}
              teamOptions
              allTeamsValue=""
              icon={
                <span {...applyStyles(styles.icon)}>
                  <FunnelSimpleIcon aria-hidden size={17} />
                </span>
              }
            />
          ) : null}
        </div>
      ) : null}
    </FilterBar>
  );
}
