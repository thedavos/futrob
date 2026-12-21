"use client";

import { dataRows } from "@/shared/presentation/data-view/data-rows.styles.ts";
import { useId, useState } from "react";
import { CaretDownIcon, CaretUpIcon } from "@phosphor-icons/react";
import type { CompetitionStandingRowDto } from "@futrob/api-contracts";
import { applyStyles, Badge, Caption, Score, Skeleton, TableCell, TableRow, vis } from "@futrob/ui";
import { WorkspaceClubCrest } from "@/shared/presentation/club-crest-avatar.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import type { StandingsTableRow, StandingsTeamName } from "./competition-standings-model.ts";
import { styles } from "./competition-standings.styles.ts";

export type PreFormFigureId =
  | "played"
  | "wins"
  | "draws"
  | "losses"
  | "goalsFor"
  | "goalsAgainst"
  | "goalDifference"
  | "buchholz";

export const SECONDARY_FIGURES: ReadonlySet<PreFormFigureId> = new Set([
  "wins",
  "draws",
  "losses",
  "goalsFor",
  "goalsAgainst",
]);

export type StandingsFormats = {
  readonly integer: Intl.NumberFormat;
  readonly signed: Intl.NumberFormat;
};

// Keep one semantic header per number even when grouping the balance visually.
export function figureStyle(figure: PreFormFigureId) {
  if (figure === "wins" || figure === "goalsFor") return styles.groupStart;
  if (figure === "draws" || figure === "losses" || figure === "goalsAgainst") return styles.paired;
}
export function FigureSeparator({ figure }: { readonly figure: PreFormFigureId }) {
  if (figure !== "draws" && figure !== "losses" && figure !== "goalsAgainst") return null;
  return (
    <span aria-hidden="true" {...applyStyles(styles.separator)}>
      {figure === "goalsAgainst" ? ":" : "·"}
    </span>
  );
}

type FormResult = CompetitionStandingRowDto["form"][number];

const FORM_SLOTS = 5;

const FORM_RESULT_STYLE = {
  win: styles.formWin,
  draw: styles.formDraw,
  loss: styles.formLoss,
} as const satisfies Record<FormResult, (typeof styles)[keyof typeof styles]>;

function figureValue(
  figure: PreFormFigureId,
  row: CompetitionStandingRowDto,
  formats: StandingsFormats,
): string | null {
  switch (figure) {
    case "buchholz":
      return row.swiss ? formats.integer.format(row.swiss.buchholz) : null;
    case "goalDifference":
      return formats.signed.format(row.goalDifference);
    case "played":
    case "wins":
    case "draws":
    case "losses":
    case "goalsFor":
    case "goalsAgainst":
      return formats.integer.format(row[figure]);
    default: {
      const exhaustive: never = figure;
      return exhaustive;
    }
  }
}

export function StandingsRow({
  allColumns,
  entry,
  formats,
  preFormFigures,
  t,
}: {
  /** Shows W/D/L/GF/GA below `md`, where they are otherwise left out to prioritise points. */
  readonly allColumns: boolean;
  readonly entry: StandingsTableRow;
  readonly formats: StandingsFormats;
  readonly preFormFigures: readonly PreFormFigureId[];
  readonly t: Translator;
}) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const Caret = open ? CaretUpIcon : CaretDownIcon;
  const { row } = entry;
  const label =
    entry.team.kind === "name" ? entry.team.value : formats.integer.format(row.position);
  const cell = [styles.cell, open && styles.openCell] as const;
  const deducted = row.pointsDeducted ?? 0;

  return (
    <>
      <TableRow
        className={[
          styles.row,
          row.position === 1 && styles.top,
          open && dataRows.expanded,
          !open && entry.lastAboveCut && styles.aboveCut,
        ]}
      >
        <TableCell className={[...cell, styles.position]}>
          <Score
            as="span"
            size="table"
            {...applyStyles(
              styles.positionValue,
              dataRows.rank,
              entry.inHighlightedZone && dataRows.leader,
            )}
          >
            {formats.integer.format(row.position)}
          </Score>
        </TableCell>
        <TableCell className={[...cell, styles.teamCell]}>
          <div {...applyStyles(styles.identity)}>
            <TeamName deducted={deducted} formats={formats} team={entry.team} t={t} />
            {!open && <FormStrip form={row.form} narrow t={t} />}
          </div>
          {row.swiss && (row.swiss.byes > 0 || row.swiss.withdrawn) ? (
            <span {...applyStyles(styles.swissDetail)}>
              {row.swiss.withdrawn ? (
                <Badge variant="warning">{t("standings.swiss.withdrawn")}</Badge>
              ) : null}
              {row.swiss.byes > 0 ? (
                <Caption as="span">{t("standings.swiss.byes", { count: row.swiss.byes })}</Caption>
              ) : null}
            </span>
          ) : null}
        </TableCell>
        {preFormFigures.map((figure) => (
          <TableCell
            align="end"
            className={[
              ...cell,
              figureStyle(figure),
              !allColumns && SECONDARY_FIGURES.has(figure) && styles.secondaryCell,
            ]}
            key={figure}
          >
            <Score
              align="end"
              as="span"
              className={
                figure === "goalDifference" && row.goalDifference > 0
                  ? styles.figurePositive
                  : styles.figure
              }
              size="table"
            >
              <FigureSeparator figure={figure} />
              {figureValue(figure, row, formats) ?? "—"}
            </Score>
          </TableCell>
        ))}
        <TableCell align="end" className={[...cell, styles.formCell]}>
          <FormStrip form={row.form} t={t} />
        </TableCell>
        <TableCell align="end" className={[...cell]}>
          <Score
            align="end"
            as="span"
            className={[styles.points, row.position === 1 && styles.leaderPoints]}
            size="table"
          >
            {formats.integer.format(row.points)}
          </Score>
        </TableCell>
        <TableCell className={[...cell, styles.arrowCell]}>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={open ? panelId : undefined}
            aria-label={t("standings.detail.team", { team: label })}
            onClick={() => setOpen((value) => !value)}
            {...applyStyles(styles.toggle, open && dataRows.accent)}
          >
            <Caret size={14} aria-hidden />
          </button>
        </TableCell>
      </TableRow>
      {open && (
        <TableRow className={[dataRows.detail, entry.lastAboveCut && styles.aboveCut]}>
          <TableCell className={styles.detail} colSpan={preFormFigures.length + 5}>
            <dl id={panelId} {...applyStyles(styles.facts)}>
              {preFormFigures
                .filter((field) => SECONDARY_FIGURES.has(field))
                .map((field) => (
                  <div key={field} {...applyStyles(styles.fact)}>
                    <dt {...applyStyles(styles.factLabel)}>{t(`standings.col.${field}.full`)}</dt>
                    <dd {...applyStyles(styles.factValue)}>
                      <Score as="span" size="table">
                        {figureValue(field, row, formats)}
                      </Score>
                    </dd>
                  </div>
                ))}
              <div {...applyStyles(styles.fact, styles.factForm)}>
                <dt {...applyStyles(styles.factLabel)}>{t("standings.col.form")}</dt>
                <dd {...applyStyles(styles.factValue)}>
                  <FormStrip form={row.form} t={t} />
                </dd>
              </div>
            </dl>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}

function FormStrip({
  form,
  narrow = false,
  t,
}: {
  readonly form: CompetitionStandingRowDto["form"];
  readonly narrow?: boolean;
  readonly t: Translator;
}) {
  const empty = Math.max(0, FORM_SLOTS - form.length);
  return (
    <span {...applyStyles(styles.form, narrow && styles.formNarrow)}>
      <span {...applyStyles(vis.srOnly)}>{t("standings.col.form.full")}: </span>
      {form.map((result, index) => (
        <span
          // Results are positional: the same result can repeat, and order is the meaning.
          key={index}
          {...applyStyles(
            styles.formResult,
            FORM_RESULT_STYLE[result],
            index === form.length - 1 && styles.formLatest,
          )}
        >
          <span aria-hidden="true">{t(`standings.form.${result}.short`)}</span>
          <span {...applyStyles(vis.srOnly)}>
            {t(`standings.form.${result}`)}
            {index < form.length - 1 ? ", " : ""}
          </span>
        </span>
      ))}
      {Array.from({ length: empty }, (_, index) => (
        <span
          aria-hidden="true"
          key={`empty-${index}`}
          {...applyStyles(styles.formResult, styles.formEmpty)}
        >
          ·
        </span>
      ))}
    </span>
  );
}

function TeamName({
  deducted,
  formats,
  team,
  t,
}: {
  readonly deducted: number;
  readonly formats: StandingsFormats;
  readonly team: StandingsTeamName;
  readonly t: Translator;
}) {
  const deductionBadge =
    deducted > 0 ? (
      <Badge
        title={t("standings.sanction.deducted.title", { points: formats.integer.format(deducted) })}
        variant="warning"
      >
        {t("standings.sanction.deducted", { points: formats.integer.format(deducted) })}
      </Badge>
    ) : null;

  switch (team.kind) {
    case "name":
      return (
        <span {...applyStyles(styles.team)}>
          <WorkspaceClubCrest className={styles.crest} imageUrl={null} name={team.value} />
          <span {...applyStyles(styles.teamCopy)}>
            <span {...applyStyles(styles.teamName)}>{team.value}</span>
            {deductionBadge}
          </span>
        </span>
      );
    case "loading":
      return (
        <span role="status" aria-label={t("standings.team.loading")}>
          <Skeleton {...applyStyles(styles.teamSkeleton)} />
        </span>
      );
    case "unresolved":
      return (
        <span {...applyStyles(styles.team)}>
          <span aria-hidden="true" {...applyStyles(styles.crest, styles.crestPlaceholder)} />
          <span {...applyStyles(styles.teamCopy)}>
            <span {...applyStyles(styles.teamUnresolved)}>{t("standings.team.unresolved")}</span>
            {deductionBadge}
          </span>
        </span>
      );
    default: {
      const exhaustive: never = team;
      return exhaustive;
    }
  }
}
