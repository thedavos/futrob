import { CaretDownIcon, CaretUpIcon, CaretUpDownIcon } from "@phosphor-icons/react";
import type * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  TableHead,
  vis,
} from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { COLUMN_LABEL } from "./competition-team-stats-metric.tsx";
import type { TeamStatsSort, TeamStatsSortColumn } from "./competition-team-stats-model.ts";
import { styles } from "./competition-team-stats-table.styles.ts";
export function SortHeader({
  active,
  className,
  column,
  label,
  numeric = false,
  onToggle,
  t,
}: {
  readonly active: TeamStatsSort;
  readonly className?: stylex.StyleXStyles;
  readonly column: TeamStatsSortColumn;
  readonly label: string;
  readonly numeric?: boolean;
  readonly onToggle: (column: TeamStatsSortColumn) => void;
  readonly t: Translator;
}) {
  const common = column === "matchesPlayed" || column === "minutes";
  const short =
    column === "team" || column === "goals" || column === "shots" || column === "mvpAwards"
      ? label
      : t(`competition.teamStats.short.${column}`);
  const isActive = active.column === column;
  const ascending = active.direction === "asc";
  const Glyph = ascending ? CaretUpIcon : CaretDownIcon;
  const shared = active.column === "minutes" || active.column === "matchesPlayed";
  return (
    <TableHead
      aria-sort={isActive ? (ascending ? "ascending" : "descending") : "none"}
      scope="col"
      className={[styles.cell, numeric && styles.numeric, common && styles.common, className]}
    >
      {column === "team" ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            {...applyStyles(
              styles.sortButton,
              styles.phoneSort,
              (isActive || shared) && styles.sortActive,
            )}
          >
            {shared ? t(`competition.teamStats.short.${active.column}`) : label}
            {isActive || shared ? (
              <Glyph aria-hidden size={12} />
            ) : (
              <CaretUpDownIcon aria-hidden size={12} />
            )}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {(["team", "matchesPlayed", "minutes"] as const).map((option) => (
              <DropdownMenuItem key={option} onClick={() => onToggle(option)}>
                {option === "team" ? label : t(COLUMN_LABEL[option])}
                {active.column === option ? <Glyph aria-hidden size={14} /> : null}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      <button
        aria-label={label}
        title={label}
        onClick={() => onToggle(column)}
        type="button"
        {...applyStyles(
          styles.sortButton,
          column === "team" && styles.commonSort,
          numeric && styles.sortEnd,
          isActive && styles.sortActive,
        )}
      >
        {common ? (
          short
        ) : (
          <>
            <span {...applyStyles(styles.wide)}>{label}</span>
            <span {...applyStyles(styles.narrow)}>{short}</span>
          </>
        )}
        {isActive ? (
          <span {...applyStyles(vis.srOnly)}>
            {t(
              ascending
                ? "competition.teamStats.sort.ascending"
                : "competition.teamStats.sort.descending",
            )}
          </span>
        ) : null}
        {isActive ? <Glyph aria-hidden {...applyStyles(styles.sortIcon)} /> : null}
      </button>
    </TableHead>
  );
}
