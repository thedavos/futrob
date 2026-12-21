import { dataRows } from "@/shared/presentation/data-view/data-rows.styles.ts";
import { Fragment, useId, useState } from "react";
import { CrownSimpleIcon, PlusIcon, CaretDownIcon } from "@phosphor-icons/react";
import type { TeamPerformanceMetric } from "@futrob/statistics";
import {
  applyStyles,
  Caption,
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
  typography,
  SectionTitle,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  vis,
} from "@futrob/ui";
import { TeamIdentity } from "./team-performance-identity.tsx";
import {
  TeamComparison,
  useTeamComparison,
  type TeamComparisonControls,
} from "./team-performance-comparison.tsx";
import { tableStyles as s } from "./team-performance-table.styles.ts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { EvidencePanel } from "./team-performance-evidence.tsx";
import {
  TEAM_PERFORMANCE_METRICS,
  teamPerformanceWeight,
  type TeamPerformanceNames,
  type TeamPerformanceRowView,
} from "./team-performance-model.ts";
import { styles } from "./team-performance-page.styles.ts";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";

const COLUMN_COUNT = TEAM_PERFORMANCE_METRICS.length + 5;

export function RankingTable({
  minimum,
  names,
  rows,
  t,
}: {
  readonly minimum: number;
  readonly names: TeamPerformanceNames;
  readonly rows: readonly TeamPerformanceRowView[];
  readonly t: Translator;
}) {
  const titleId = useId();
  const basePanelId = useId();
  const [expandedTeamId, setExpandedTeamId] = useState<string | null>(null);
  const { locale } = t;
  const comparison = useTeamComparison(rows);
  const [metric, setMetric] = useState<TeamPerformanceMetric>("recentForm");
  const integer = getNumberFormat(locale);
  const decimal = getNumberFormat(locale, { maximumFractionDigits: 1 });
  const signedDecimal = getNumberFormat(locale, {
    maximumFractionDigits: 2,
    signDisplay: "exceptZero",
  });

  return (
    <>
      {comparison ? <TeamComparison controls={comparison} t={t} /> : null}
      <section aria-labelledby={titleId} {...applyStyles(styles.section)}>
        <div {...applyStyles(s.controls)}>
          <div {...applyStyles(s.heading)}>
            <SectionTitle id={titleId}>{t("teamPerformance.label")}</SectionTitle>
          </div>
          <div {...applyStyles(s.mobileFilter)}>
            <Select
              items={TEAM_PERFORMANCE_METRICS.map((item) => ({
                value: item,
                label: t(`teamPerformance.metric.${item}`),
              }))}
              value={metric}
              onValueChange={(value) => {
                if (value) setMetric(value);
              }}
            >
              <SelectTrigger aria-label={t("teamPerformance.metricSelect")} dense>
                <SelectValue>{t(`teamPerformance.short.${metric}`)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {TEAM_PERFORMANCE_METRICS.map((item) => (
                  <SelectItem key={item} value={item}>
                    {t(`teamPerformance.metric.${item}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {comparison && comparison.teams.length > 2 ? (
            <div
              role="group"
              aria-label={t("teamPerformance.compare")}
              {...applyStyles(s.switcher)}
            >
              {(["A", "B"] as const).map((slot) => (
                <button
                  key={slot}
                  type="button"
                  aria-pressed={slot === comparison.target}
                  onClick={() => comparison.setTarget(slot)}
                  {...applyStyles(
                    typography.caption,
                    s.target,
                    comparison.target === slot && s.active,
                  )}
                >
                  {t("teamPerformance.target", { slot })}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <Table
          aria-labelledby={titleId}
          containerLabelledBy={titleId}
          dense
          className={styles.table}
        >
          <TableHeader>
            <TableRow>
              <TableHead className={[s.cell, s.pos]} scope="col">
                {t("teamPerformance.table.position")}
              </TableHead>
              <TableHead className={s.cell} scope="col">
                {t("teamPerformance.table.team")}
              </TableHead>
              <TableHead className={[s.cell, s.encounters]} align="end" scope="col">
                <abbr title={t("teamPerformance.table.encounters")} {...applyStyles(s.abbr)}>
                  {t("teamPerformance.table.encountersShort")}
                </abbr>
              </TableHead>
              {TEAM_PERFORMANCE_METRICS.map((item) => (
                <TableHead
                  key={item}
                  scope="col"
                  align="end"
                  className={[s.cell, s.metric, item !== metric && s.extra]}
                >
                  <span {...applyStyles(s.column)}>
                    <abbr title={t(`teamPerformance.metric.${item}`)} {...applyStyles(s.abbr)}>
                      {t(`teamPerformance.short.${item}`)}
                    </abbr>
                    <span {...applyStyles(s.weight)}>
                      {t("teamPerformance.weight", { weight: teamPerformanceWeight(item) })}
                    </span>
                  </span>
                </TableHead>
              ))}
              <TableHead
                className={[s.cell, s.index]}
                align="end"
                scope="col"
                aria-sort="descending"
              >
                {t("teamPerformance.index")}
              </TableHead>
              <TableHead scope="col" className={[s.cell, s.action]}>
                <span {...applyStyles(vis.srOnly)}>{t("teamPerformance.compare")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, index) => {
              const expanded = expandedTeamId === row.teamId;
              const panelId = `${basePanelId}-${index}`;
              const slot =
                comparison?.pair.A.teamId === row.teamId
                  ? "A"
                  : comparison?.pair.B.teamId === row.teamId
                    ? "B"
                    : null;
              const team =
                row.name ??
                (row.position === null
                  ? t("teamPerformance.team.unknown")
                  : t("teamPerformance.fallback", { position: integer.format(row.position) }));
              const identity = (
                <button
                  type="button"
                  aria-controls={expanded ? panelId : undefined}
                  aria-expanded={expanded}
                  aria-label={t(
                    expanded
                      ? "teamPerformance.table.collapseRow"
                      : "teamPerformance.table.expandRow",
                    { team },
                  )}
                  onClick={() => setExpandedTeamId(expanded ? null : row.teamId)}
                  {...applyStyles(s.teamButton)}
                >
                  <TeamIdentity minimum={minimum} names={names} row={row} t={t} />
                  <CaretDownIcon
                    aria-hidden
                    {...applyStyles(
                      styles.chevron,
                      s.arrow,
                      expanded && dataRows.accent,
                      expanded && styles.chevronOpen,
                    )}
                  />
                </button>
              );
              return (
                <Fragment key={row.teamId}>
                  <TableRow
                    className={[
                      slot === "A" && s.rowA,
                      slot === "B" && s.rowB,
                      expanded && dataRows.expanded,
                    ]}
                  >
                    {row.score === null ? (
                      <TableCell className={s.cell} colSpan={COLUMN_COUNT}>
                        <div {...applyStyles(s.incomplete)}>
                          {identity}
                          <Caption as="span" className={s.pending}>
                            {t("teamPerformance.table.unranked")}
                          </Caption>
                        </div>
                      </TableCell>
                    ) : (
                      <>
                        <TableCell
                          className={[
                            s.cell,
                            s.pos,
                            slot === "A" && s.lime,
                            slot === "B" && s.blue,
                          ]}
                        >
                          <span
                            {...applyStyles(
                              dataRows.rank,
                              row.position === 1 && !slot && dataRows.leader,
                            )}
                          >
                            {row.position === 1 ? (
                              <CrownSimpleIcon size={14} aria-hidden {...applyStyles(s.extra)} />
                            ) : null}
                            {row.position}
                          </span>
                        </TableCell>
                        <TableCell className={s.cell}>{identity}</TableCell>
                        <TableCell align="end" className={[s.cell, s.encounters]}>
                          {integer.format(row.encounters)}
                        </TableCell>
                        {row.components.map(({ metric: item, value }) => (
                          <TableCell
                            key={item}
                            align="end"
                            className={[s.cell, item !== metric && s.extra]}
                          >
                            {value === null ? (
                              <NoValue t={t} />
                            ) : (
                              <span {...applyStyles(s.heat, s.intensity(value))}>
                                {decimal.format(value)}
                              </span>
                            )}
                          </TableCell>
                        ))}
                        <TableCell
                          align="end"
                          className={[
                            s.cell,
                            s.score,
                            slot === "A" && s.lime,
                            slot === "B" && s.blue,
                          ]}
                        >
                          {integer.format(row.score)}
                        </TableCell>
                        <TableCell className={[s.cell, s.action]}>
                          {comparison ? (
                            <CompareButton
                              comparison={comparison}
                              row={row}
                              team={team}
                              slot={slot}
                              t={t}
                            />
                          ) : null}
                        </TableCell>
                      </>
                    )}
                  </TableRow>
                  {expanded ? (
                    <TableRow className={dataRows.detail} id={panelId}>
                      <TableCell className={styles.evidenceCell} colSpan={COLUMN_COUNT}>
                        <EvidencePanel
                          decimal={decimal}
                          integer={integer}
                          minimum={minimum}
                          row={row}
                          signedDecimal={signedDecimal}
                          t={t}
                        />
                      </TableCell>
                    </TableRow>
                  ) : null}
                </Fragment>
              );
            })}
          </TableBody>
        </Table>
      </section>
    </>
  );
}

function CompareButton({
  comparison,
  row,
  slot,
  team,
  t,
}: {
  readonly comparison: TeamComparisonControls;
  readonly row: TeamPerformanceRowView;
  readonly slot: "A" | "B" | null;
  readonly team: string;
  readonly t: Translator;
}) {
  const mark = (
    <span
      {...applyStyles(typography.caption, s.mark, slot === "A" && s.lime, slot === "B" && s.blue)}
    >
      {slot ?? <PlusIcon aria-hidden size={16} />}
    </span>
  );
  if (slot && comparison.teams.length === 2)
    return (
      <span {...applyStyles(s.hit)}>
        {mark}
        <span {...applyStyles(vis.srOnly)}>{t("teamPerformance.selected", { slot })}</span>
      </span>
    );
  return (
    <button
      type="button"
      aria-label={
        slot
          ? t("teamPerformance.choose", { slot })
          : t("teamPerformance.replace", { team, slot: comparison.target })
      }
      aria-pressed={slot ? comparison.target === slot : undefined}
      {...applyStyles(s.hit, s.clickable)}
      onClick={() =>
        slot ? comparison.setTarget(slot) : comparison.choose(comparison.target, row.teamId)
      }
    >
      {mark}
    </button>
  );
}

function NoValue({ t }: { readonly t: Translator }) {
  return (
    <>
      <span aria-hidden="true" {...applyStyles(styles.muted)}>
        —
      </span>
      <span {...applyStyles(vis.srOnly)}>{t("teamPerformance.table.noValue")}</span>
    </>
  );
}
