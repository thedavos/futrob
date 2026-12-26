import { dataRows } from "@/shared/presentation/data-view/data-rows.styles.ts";
import type { RankingKindDto, RankingRowDto } from "@futrob/api-contracts";
import { rankingHasPer90, rankingPer90 } from "@futrob/sdk";
import { CrownSimpleIcon, PlusIcon } from "@phosphor-icons/react";
import { applyStyles, Caption, Skeleton, TableCell, TableRow, Text, typography } from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { WorkspaceClubCrest } from "@/shared/presentation/club-crest-avatar.tsx";
import { styles } from "./competition-rankings-page.styles.ts";
import { NotMeasured } from "../not-measured.tsx";
import type { RankingComparisonControls } from "./competition-rankings-comparison.tsx";
import type { RankingSelection } from "./competition-rankings-table.tsx";
import {
  formatRankingValue,
  rankingPlayerName,
  type RankingFormatters,
  type RankingNames,
} from "./competition-rankings-view.ts";

export function RankingRow({
  comparison,
  formatters,
  kind,
  loadingNames,
  names,
  row,
  selection,
  t,
}: {
  readonly comparison: RankingComparisonControls;
  readonly formatters: RankingFormatters;
  readonly kind: RankingKindDto;
  readonly loadingNames: boolean;
  readonly names: RankingNames;
  readonly row: RankingRowDto;
  readonly selection: RankingSelection;
  readonly t: Translator;
}) {
  const player = rankingPlayerName(names, row);
  const team = row.teamId ? names.teams.get(row.teamId) : undefined;
  const selected = selection.selectedId === row.playerProfileId;
  const leader = row.position === 1;
  const timed = formatters.minutes(row.minutes) !== null;
  const rate = timed ? rankingPer90(kind, row) : null;
  const slot =
    comparison?.pair.A === row.playerProfileId
      ? "A"
      : comparison?.pair.B === row.playerProfileId
        ? "B"
        : null;
  const select = () => selection.onSelect(row.playerProfileId);
  return (
    <TableRow
      aria-selected={selected}
      className={[styles.selectableRow, leader && !selected && styles.leader]}
      data-ranking-row=""
      data-state={selected ? "selected" : undefined}
      onClick={select}
      onKeyDown={(event) => {
        if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          select();
        }
      }}
      tabIndex={0}
    >
      <TableCell
        align="end"
        className={[styles.position, styles.positionCell, leader && styles.lime]}
      >
        <span {...applyStyles(dataRows.rank, leader && dataRows.leader)}>
          {leader ? <CrownSimpleIcon size={14} aria-hidden {...applyStyles(styles.extra)} /> : null}
          {formatters.integer.format(row.position)}
        </span>
      </TableCell>
      <TableCell className={styles.playerCell}>
        {loadingNames ? (
          <span aria-label={t("competition.rankings.names.loading")} role="img">
            <Skeleton {...applyStyles(styles.nameSkeleton)} />
          </span>
        ) : (
          <div {...applyStyles(styles.player)}>
            {team ? (
              <WorkspaceClubCrest imageUrl={null} name={team} className={styles.smallCrest} />
            ) : null}
            <div {...applyStyles(styles.identity)}>
              <Text
                className={
                  player
                    ? selected
                      ? styles.playerNameSelected
                      : styles.playerName
                    : styles.unnamed
                }
                tone="default"
              >
                {player ?? t("competition.rankings.player.unnamed")}
              </Text>
              <Caption as="span" className={styles.teamName}>
                {row.teamId === null
                  ? t("competition.rankings.team.none")
                  : (team ?? t("competition.rankings.team.unnamed"))}
              </Caption>
            </div>
          </div>
        )}
      </TableCell>
      <TableCell align="end" className={styles.secondary}>
        {formatters.integer.format(row.matchesPlayed)}
      </TableCell>
      <TableCell align="end" className={[styles.secondary, styles.extra]}>
        {formatters.minutes(row.minutes) ?? <NotMeasured t={t} />}
      </TableCell>
      {rankingHasPer90(kind) ? (
        <TableCell align="end" className={[styles.secondary, styles.extra]}>
          {rate !== null ? formatters.rate.format(rate) : timed ? "—" : <NotMeasured t={t} />}
        </TableCell>
      ) : null}
      <TableCell align="end" className={[styles.metric, leader && styles.lime]}>
        {formatRankingValue(kind, row.value, formatters)}
      </TableCell>
      {comparison ? (
        <TableCell className={styles.action}>
          <button
            type="button"
            aria-pressed={slot ? comparison.target === slot : undefined}
            aria-label={
              slot
                ? t("competition.rankings.select", {
                    slot,
                    player: player ?? t("competition.rankings.player.unnamed"),
                  })
                : t("competition.rankings.add", {
                    slot: comparison.target,
                    player: player ?? t("competition.rankings.player.unnamed"),
                    position: formatters.integer.format(row.position),
                  })
            }
            {...applyStyles(styles.hit)}
            onClick={(event) => {
              event.stopPropagation();
              if (slot) comparison.setTarget(slot);
              else comparison.choose(comparison.target, row.playerProfileId);
            }}
          >
            <span
              {...applyStyles(
                typography.caption,
                styles.badge,
                slot === "A" && styles.lime,
                slot === "B" && styles.blue,
              )}
            >
              {slot ?? <PlusIcon aria-hidden size={16} />}
            </span>
          </button>
        </TableCell>
      ) : null}
    </TableRow>
  );
}
