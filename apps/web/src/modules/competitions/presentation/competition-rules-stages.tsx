import { useId, useState } from "react";
import type { CompetitionFormatDto, CompetitionMatchRulesDto } from "@futrob/api-contracts";
import { CalendarDotsIcon, ChartBarIcon, SoccerBallIcon, type Icon } from "@phosphor-icons/react";
import {
  applyStyles,
  StatGroup,
  Stat,
  StatLabel,
  StatValue,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  typography,
} from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { type RulesStage, showsResolution } from "./competition-rules-model.ts";
import { styles } from "./competition-rules-page.styles.ts";
import { PlatformRules } from "./competition-rules-parts.tsx";

type RuleGroup = {
  readonly title: string;
  readonly icon: Icon;
  readonly points?: boolean;
  readonly disabledMessage?: string;
  readonly rows: readonly (readonly [
    string,
    (rules: CompetitionMatchRulesDto) => string | number | null,
  ])[];
};

// A null cell means this rule does not apply. Ignore stored defaults for inactive controls.
function ruleGroups(t: Translator, comparison?: { readonly showPermission: boolean }): RuleGroup[] {
  const points = (count: number) =>
    comparison ? t("competitionRules.value.points", { count }) : count;
  const approval = (required: boolean) =>
    t(
      required ? "competitionRules.reschedule.required" : "competitionRules.reschedule.notRequired",
    );
  const hours = (count: number) => t("competitionRules.value.hours", { count });
  return [
    {
      title: t("competitionRules.encounters"),
      icon: SoccerBallIcon,
      rows: [
        [
          t("competitionRules.encounter.matches"),
          (r) => t("competitionRules.value.matches", { count: r.officialMatchesPerEncounter }),
        ],
        [
          t("competitionRules.encounter.resolution"),
          (r) =>
            showsResolution(r)
              ? t(
                  r.resolutionMode === "aggregate_score"
                    ? "competitionRules.encounter.aggregate"
                    : "competitionRules.encounter.independent",
                )
              : null,
        ],
      ],
    },
    {
      title: t("competitionRules.points"),
      icon: ChartBarIcon,
      points: true,
      rows: [
        [t("competitionRules.scoring.win"), (r) => points(r.winPoints)],
        [t("competitionRules.scoring.draw"), (r) => points(r.drawPoints)],
        [t("competitionRules.scoring.loss"), (r) => points(r.lossPoints)],
      ],
    },
    {
      title: t("competitionRules.reschedule.title"),
      icon: CalendarDotsIcon,
      disabledMessage: t("competitionRules.reschedule.allowedNo"),
      rows: [
        [
          t("competitionRules.permitted"),
          (r) =>
            comparison?.showPermission
              ? t(r.allowRescheduling ? "competitionRules.yes" : "competitionRules.no")
              : null,
        ],
        [
          t("competitionRules.reschedule.max"),
          (r) =>
            r.allowRescheduling
              ? (r.maxReschedulesPerTeam ?? t("competitionRules.reschedule.unlimited"))
              : null,
        ],
        [
          t("competitionRules.reschedule.notice"),
          (r) => (r.allowRescheduling ? hours(r.minimumRescheduleNoticeHours) : null),
        ],
        [
          t("competitionRules.reschedule.expiry"),
          (r) => (r.allowRescheduling ? hours(r.rescheduleProposalExpiryHours) : null),
        ],
        [
          t("competitionRules.reschedule.opponent"),
          (r) => (r.allowRescheduling ? approval(r.rescheduleRequiresOpponentApproval) : null),
        ],
        [
          t("competitionRules.reschedule.organizer"),
          (r) => (r.allowRescheduling ? approval(r.rescheduleRequiresOrganizerApproval) : null),
        ],
      ],
    },
  ];
}

export function StageRules({
  stage: { rules },
  t,
}: {
  readonly stage: RulesStage;
  readonly t: Translator;
}) {
  return (
    <div {...applyStyles(styles.stage)}>
      {ruleGroups(t).map(({ title, icon: GroupIcon, points, rows, disabledMessage }) => (
        <section key={title} {...applyStyles(styles.section)}>
          <h2 {...applyStyles(typography.body, styles.heading)}>
            <GroupIcon aria-hidden size={17} {...applyStyles(styles.icon)} />
            {title}
          </h2>
          {disabledMessage && !rules.allowRescheduling ? (
            <p {...applyStyles(typography.body, styles.muted)}>{disabledMessage}</p>
          ) : points ? (
            <StatGroup layout="triple" className={styles.scores}>
              {rows.map(([label, read], index) => (
                <Stat key={label} align="center" className={index ? styles.divider : undefined}>
                  <StatValue size="compact">{read(rules)}</StatValue>
                  <StatLabel>{label}</StatLabel>
                </Stat>
              ))}
            </StatGroup>
          ) : (
            <dl {...applyStyles(styles.list)}>
              {rows.map(([label, read]) => {
                const value = read(rules);
                return value === null ? null : (
                  <div key={label} {...applyStyles(typography.body, styles.fact, styles.separated)}>
                    <dt {...applyStyles(styles.muted)}>{label}</dt>
                    <dd {...applyStyles(typography.body, styles.value)}>{value}</dd>
                  </div>
                );
              })}
            </dl>
          )}
        </section>
      ))}
    </div>
  );
}

export function RulesComparison({
  first,
  second,
  format,
  t,
}: {
  readonly first: RulesStage;
  readonly second: RulesStage;
  readonly format: CompetitionFormatDto;
  readonly t: Translator;
}) {
  const [only, setOnly] = useState(false);
  const filterId = useId();
  const groups = ruleGroups(t, {
    showPermission: !first.rules.allowRescheduling || !second.rules.allowRescheduling,
  }).map(({ rows, ...group }) => ({
    ...group,
    rows: rows
      .map(([label, read]) => {
        const left = read(first.rules);
        const right = read(second.rules);
        return { label, left, right, changed: left !== right };
      })
      .filter((row) => row.left !== null || row.right !== null),
  }));
  const total = groups.reduce(
    (sum, group) => sum + group.rows.filter((row) => row.changed).length,
    0,
  );
  return (
    <>
      <label htmlFor={filterId} {...applyStyles(typography.caption, styles.filter)}>
        <Switch id={filterId} checked={only} onCheckedChange={setOnly} />
        {t("competitionRules.differences")} ({total})
      </label>
      <div {...applyStyles(styles.stack, styles.full)}>
        {only && !total ? (
          <p {...applyStyles(typography.body, styles.muted)}>{t("competitionRules.same")}</p>
        ) : (
          <Table
            dense
            aria-label={t("competitionRules.comparison")}
            className={styles.table}
            containerTabIndex={-1}
          >
            <colgroup>
              <col {...applyStyles(styles.ruleColumn)} />
              <col />
              <col />
            </colgroup>
            <TableHeader className={styles.tableHeader}>
              <TableRow>
                <TableHead scope="col" className={styles.cell}>
                  {t("competitionRules.rule")}
                </TableHead>
                <TableHead scope="col" className={styles.cell}>
                  {t(`competitionRules.stage.${first.label}`)}
                </TableHead>
                <TableHead scope="col" className={styles.cell}>
                  {t(`competitionRules.stage.${second.label}`)}
                </TableHead>
              </TableRow>
            </TableHeader>
            {groups.map(({ title, icon: GroupIcon, rows }) => {
              const visible = only ? rows.filter((row) => row.changed) : rows;
              return visible.length ? (
                <TableBody key={title}>
                  <TableRow>
                    <th
                      colSpan={3}
                      scope="rowgroup"
                      {...applyStyles(typography.label, styles.cell, styles.group)}
                    >
                      <span {...applyStyles(styles.inline)}>
                        <GroupIcon aria-hidden size={16} {...applyStyles(styles.icon)} />
                        {title}
                      </span>
                    </th>
                  </TableRow>
                  {visible.map(({ label, left, right, changed }) => (
                    <TableRow key={label}>
                      <th scope="row" {...applyStyles(typography.body, styles.cell, styles.muted)}>
                        {label}
                      </th>
                      <TableCell className={styles.cell}>{left ?? "—"}</TableCell>
                      <TableCell className={[styles.cell, changed && styles.changed]}>
                        {right ?? "—"}
                        {changed && <span aria-hidden {...applyStyles(styles.dot)} />}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              ) : null;
            })}
          </Table>
        )}
        <PlatformRules format={format} collapsible t={t} />
      </div>
    </>
  );
}
