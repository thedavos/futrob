"use client";

import { useId, useState } from "react";
import type {
  CompetitionStandingSnapshotDto,
  CompetitionStandingTableDto,
} from "@futrob/api-contracts";
import { ClockIcon, FlagCheckeredIcon, TableIcon } from "@phosphor-icons/react";
import {
  applyStyles,
  Button,
  Caption,
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
  typography,
  vis,
} from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import {
  playoffCut,
  standingsTableKey,
  standingsTableRows,
  standingsTables,
  swissStandingsProgress,
  type TeamNames,
} from "./competition-standings-model.ts";
import {
  FigureSeparator,
  figureStyle,
  SECONDARY_FIGURES,
  StandingsRow,
  type PreFormFigureId,
  type StandingsFormats,
} from "./competition-standings-row.tsx";
import { styles } from "./competition-standings.styles.ts";
import { getDateTimeFormat, getNumberFormat } from "@/shared/presentation/intl-formatters.ts";

const LEAGUE_PRE_FORM: readonly PreFormFigureId[] = [
  "played",
  "wins",
  "draws",
  "losses",
  "goalsFor",
  "goalsAgainst",
  "goalDifference",
];

const SWISS_PRE_FORM: readonly PreFormFigureId[] = [
  "played",
  "wins",
  "draws",
  "losses",
  "goalsFor",
  "goalsAgainst",
  "goalDifference",
  "buchholz",
];

export function CompetitionStandingsTable({
  names,
  snapshot,
  t,
}: {
  readonly names: TeamNames;
  readonly snapshot: CompetitionStandingSnapshotDto;
  readonly t: Translator;
}) {
  const headingId = useId();
  const tableId = useId();
  // In narrow containers the table prioritises identity and points; this keeps W/D/L/GF/GA one tap away.
  const [allColumns, setAllColumns] = useState(false);
  const formats: StandingsFormats = {
    integer: getNumberFormat(t.locale),
    signed: getNumberFormat(t.locale, { signDisplay: "exceptZero" }),
  };
  const updated = getDateTimeFormat(t.locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(snapshot.updatedAt));
  const tables = standingsTables(snapshot);
  const preFormFigures = snapshot.swiss ? SWISS_PRE_FORM : LEAGUE_PRE_FORM;
  const progress = swissStandingsProgress(snapshot.swiss);
  const tiebreakCopy =
    snapshot.formulaVersion === "swiss-points-buchholz-gd-gf-v1"
      ? t("standings.tiebreak.swiss")
      : t("standings.tiebreak.league");

  return (
    <section aria-labelledby={headingId} {...applyStyles(styles.section)}>
      <div {...applyStyles(styles.metaBar)}>
        <h2 id={headingId} {...applyStyles(typography.title, styles.heading)}>
          {t("standings.detail.title")}
        </h2>
        {progress && <SwissProgress progress={progress} t={t} />}
        <Caption as="span" className={styles.formLegend}>
          <ClockIcon size={15} aria-hidden />
          {t("standings.detail.form")}
        </Caption>
        <Caption as="span" className={styles.shortForm}>
          {t("standings.detail.shortForm")}
        </Caption>
      </div>
      {tables.map((table) => (
        <StandingsTableSection
          allColumns={allColumns}
          formats={formats}
          headingId={headingId}
          id={`${tableId}-${standingsTableKey(table)}`}
          key={standingsTableKey(table)}
          names={names}
          preFormFigures={preFormFigures}
          t={t}
          table={table}
        />
      ))}

      <div {...applyStyles(styles.metaBar)}>
        <details>
          <summary {...applyStyles(typography.caption, styles.rules)}>
            {t("standings.detail.rules")}
          </summary>
          <Caption
            as="p"
            title={t("standings.table.formula", { version: snapshot.formulaVersion })}
          >
            {tiebreakCopy}
          </Caption>
          {snapshot.swiss && <Caption as="p">{t("standings.swiss.tiebreak")}</Caption>}
        </details>
        <Caption as="span">
          <time dateTime={snapshot.updatedAt}>
            {t("standings.table.updated", { time: updated })}
          </time>
        </Caption>
      </div>
      <Button
        aria-controls={tables.map((table) => `${tableId}-${standingsTableKey(table)}`).join(" ")}
        aria-expanded={allColumns}
        className={styles.columnsToggle}
        onClick={() => setAllColumns((value) => !value)}
        variant="outline"
      >
        <TableIcon aria-hidden="true" size={16} />
        {allColumns ? t("standings.columns.showFewer") : t("standings.columns.showAll")}
      </Button>
    </section>
  );
}

/**
 * One table: a league or Swiss stage, or one group with its own positions and cut (#359).
 * A group table is named by its letter; a single table keeps the page heading as its name.
 */
function StandingsTableSection({
  allColumns,
  formats,
  headingId,
  id,
  names,
  preFormFigures,
  t,
  table,
}: {
  readonly allColumns: boolean;
  readonly formats: StandingsFormats;
  readonly headingId: string;
  readonly id: string;
  readonly names: TeamNames;
  readonly preFormFigures: readonly PreFormFigureId[];
  readonly t: Translator;
  readonly table: CompetitionStandingTableDto;
}) {
  const groupHeadingId = useId();
  const rows = standingsTableRows(table, names);
  const cut = playoffCut(table);
  const title = table.groupLabel ? t("standings.group.title", { label: table.groupLabel }) : null;
  const cutCopy =
    cut === null
      ? null
      : table.stageKind === "groups"
        ? t("standings.groupCut", { count: cut })
        : t("standings.playoffCut", { count: cut });

  return (
    <div {...applyStyles(styles.groupTable)}>
      {title ? (
        <h3 id={groupHeadingId} {...applyStyles(typography.title)}>
          {title}
        </h3>
      ) : null}
      <Table
        className={[styles.table, allColumns && styles.fullTable]}
        containerClassName={styles.tableContainer}
        containerLabelledBy={title ? groupHeadingId : headingId}
        id={id}
      >
        <TableHeader>
          <TableRow>
            <TableHead className={[styles.headCell, styles.headPosition]} scope="col">
              <abbr title={t("standings.col.position.full")} {...applyStyles(styles.abbr)}>
                {t("standings.col.position")}
              </abbr>
            </TableHead>
            <TableHead className={[styles.headCell, styles.headTeam]} scope="col">
              {t("standings.col.team")}
            </TableHead>
            {preFormFigures.map((figure) => (
              <TableHead
                align="end"
                className={[
                  styles.headCell,
                  figureStyle(figure),
                  !allColumns && SECONDARY_FIGURES.has(figure) && styles.headSecondary,
                ]}
                key={figure}
                scope="col"
              >
                <abbr title={t(`standings.col.${figure}.full`)} {...applyStyles(styles.abbr)}>
                  <FigureSeparator figure={figure} />
                  {t(`standings.col.${figure}`)}
                </abbr>
              </TableHead>
            ))}
            <TableHead align="end" className={[styles.headCell, styles.headForm]} scope="col">
              <abbr title={t("standings.col.form.full")} {...applyStyles(styles.abbr)}>
                {t("standings.col.form")}
              </abbr>
            </TableHead>
            <TableHead align="end" className={[styles.headCell, styles.headPoints]} scope="col">
              <abbr title={t("standings.col.points.full")} {...applyStyles(styles.abbr)}>
                {t("standings.col.points")}
              </abbr>
            </TableHead>
            <TableHead
              className={[styles.headCell, styles.arrowCell, styles.endHeader]}
              scope="col"
            >
              <span {...applyStyles(vis.srOnly)}>{t("standings.summary.label")}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((entry) => (
            <StandingsRow
              allColumns={allColumns}
              entry={entry}
              formats={formats}
              key={entry.row.teamId}
              preFormFigures={preFormFigures}
              t={t}
            />
          ))}
        </TableBody>
      </Table>
      {cutCopy && (
        <div {...applyStyles(styles.footer)}>
          <div {...applyStyles(styles.legend)}>
            <span {...applyStyles(typography.caption, styles.legendItem, styles.cutNote)}>
              <span aria-hidden="true" {...applyStyles(styles.legendBar)} />
              {cutCopy}
            </span>
            <span {...applyStyles(typography.caption, styles.legendItem)}>
              <span aria-hidden="true" {...applyStyles(styles.legendDash)} />
              {t("standings.legend.cut")}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

function SwissProgress({
  progress,
  t,
}: {
  readonly progress: NonNullable<ReturnType<typeof swissStandingsProgress>>;
  readonly t: Translator;
}) {
  switch (progress.kind) {
    case "final":
      return (
        <span {...applyStyles(typography.label, styles.swissFinal)}>
          <FlagCheckeredIcon aria-hidden size={16} />
          {t("standings.swiss.final")}
        </span>
      );
    case "round":
      return (
        <span {...applyStyles(typography.label, styles.swissProgress)}>
          {t("standings.swiss.round", { current: progress.current, total: progress.total })}
        </span>
      );
    case "between":
      return (
        <span {...applyStyles(typography.label, styles.swissProgress)}>
          {t("standings.swiss.completed", {
            completed: progress.completed,
            total: progress.total,
          })}
        </span>
      );
    default: {
      const exhaustive: never = progress;
      return exhaustive;
    }
  }
}
