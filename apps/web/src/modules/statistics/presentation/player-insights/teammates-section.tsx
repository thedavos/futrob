import { useRef, useState } from "react";
import { UsersIcon } from "@phosphor-icons/react";
import {
  applyStyles,
  Body,
  Button,
  Caption,
  Heading,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { profileLayout } from "../player-profile/player-profile-layout.ts";
import { insightFormat } from "./insights-copy.ts";
import type { PlayerInsightsScope } from "./player-insights-queries.ts";
import { styles } from "./player-insights.styles.ts";
import type { ReadyInsights } from "./report-section.tsx";
import { TeammateComparison, type ChosenTeammate } from "./teammate-comparison.tsx";

const VISIBLE_TEAMMATES = 6;
type Chemistry = ReadyInsights["chemistry"];

export function TeammatesSection({
  insights,
  scope,
  chosen,
  onChoose,
}: {
  readonly insights: ReadyInsights;
  readonly scope: PlayerInsightsScope;
  readonly chosen: ChosenTeammate | null;
  readonly onChoose: (next: ChosenTeammate | null) => void;
}) {
  const comparison = useRef<HTMLHeadingElement>(null);
  return (
    <>
      <ChemistryPanel
        chemistry={insights.chemistry}
        onCompare={(next) => {
          onChoose(next);
          comparison.current?.focus();
        }}
      />
      <TeammateComparison
        headingRef={comparison}
        teammates={insights.chemistry.teammates}
        scope={scope}
        chosen={chosen}
        onChoose={onChoose}
      />
    </>
  );
}

function ChemistryPanel({
  chemistry: { baseline, teammates, bestPair },
  onCompare,
}: {
  readonly chemistry: Chemistry;
  readonly onCompare: (next: ChosenTeammate) => void;
}) {
  const { t, locale } = useI18n();
  const [all, setAll] = useState(false);
  const format = insightFormat(locale);
  const best =
    bestPair.status === "ready"
      ? teammates.find(({ teammateId }) => teammateId === bestPair.teammateId)
      : undefined;
  const rating = (value: number | null) => (value === null ? "—" : format.number(value));
  const rate = (value: number | null) => (value === null ? "—" : format.percent(value));
  const record = (value: Chemistry["baseline"]["record"]) =>
    [
      `${value.wins}–${value.draws}–${value.losses}`,
      value.unknown > 0 ? t("player.statistics.form.unknowns", { count: value.unknown }) : null,
    ]
      .filter((part) => part !== null)
      .join(" · ");
  return (
    <section
      aria-label={t("insights.chemistry.title")}
      {...applyStyles(profileLayout.panel, styles.stack)}
    >
      <div {...applyStyles(styles.tight)}>
        <Heading as="h3" className={profileLayout.title}>
          {t("insights.chemistry.title")}
        </Heading>
        <Caption>{t("insights.chemistry.description")}</Caption>
      </div>
      {teammates.length === 0 ? <Caption>{t("insights.chemistry.empty")}</Caption> : null}
      {best ? (
        <div {...applyStyles(styles.callout)}>
          <Body as="span" weight="semibold" className={styles.title}>
            <UsersIcon size={18} aria-hidden {...applyStyles(styles.icon, styles.lime)} />
            {t("insights.chemistry.best", { name: best.displayName })}
          </Body>
          <Caption>
            {t("insights.chemistry.bestDetail", {
              count: best.sharedMatches,
              percent: rate(best.record.winRate),
              rating: rating(best.ownRating.value),
            })}
          </Caption>
        </div>
      ) : bestPair.status === "insufficient_sample" && teammates.length > 0 ? (
        <Caption>
          {t("insights.chemistry.bestMissing", {
            required: bestPair.requiredSharedMatches,
            most: bestPair.mostSharedMatches,
          })}
        </Caption>
      ) : null}
      {teammates.length > 0 ? (
        <>
          <Table aria-label={t("insights.chemistry.title")}>
            <TableHeader>
              <TableRow>
                <TableHead scope="col" className={styles.cell}>
                  {t("insights.chemistry.teammate")}
                </TableHead>
                <TableHead scope="col" align="end" className={styles.cell}>
                  {t("insights.chemistry.wins")}
                </TableHead>
                <TableHead scope="col" align="end" className={styles.cell}>
                  {t("insights.chemistry.ownRating")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableHead scope="row" className={[styles.cell, styles.name, styles.rowHead]}>
                  {t("insights.chemistry.baseline")}
                  <Caption>
                    {t("player.statistics.matchesCount", { count: baseline.matches })} ·{" "}
                    {record(baseline.record)}
                  </Caption>
                </TableHead>
                <TableCell align="end" className={styles.cell}>
                  {rate(baseline.record.winRate)}
                </TableCell>
                <TableCell align="end" className={styles.cell}>
                  {rating(baseline.ownRating.value)}
                </TableCell>
              </TableRow>
              {(all ? teammates : teammates.slice(0, VISIBLE_TEAMMATES)).map((mate) => {
                const own = mate.ownRating.value;
                const change =
                  own === null || baseline.ownRating.value === null
                    ? null
                    : own - baseline.ownRating.value;
                return (
                  <TableRow key={mate.teammateId}>
                    <TableHead scope="row" className={[styles.cell, styles.name, styles.rowHead]}>
                      <button
                        type="button"
                        aria-label={t("insights.compare.with", { name: mate.displayName })}
                        onClick={() =>
                          onCompare({ teammateId: mate.teammateId, displayName: mate.displayName })
                        }
                        {...applyStyles(styles.mate)}
                      >
                        {mate.displayName}
                      </button>
                      <Caption>
                        {t("player.statistics.matchesCount", { count: mate.sharedMatches })} ·{" "}
                        {record(mate.record)}
                      </Caption>
                    </TableHead>
                    <TableCell align="end" className={styles.cell}>
                      {rate(mate.record.winRate)}
                    </TableCell>
                    <TableCell align="end" className={styles.cell}>
                      {rating(own)}
                      {change === null ? null : (
                        <Caption>
                          {t("insights.chemistry.change", { change: format.signed(change) })}
                        </Caption>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {teammates.length > VISIBLE_TEAMMATES ? (
            <div>
              <Button
                dense
                type="button"
                variant="outline"
                aria-expanded={all}
                onClick={() => setAll(!all)}
              >
                {all
                  ? t("insights.chemistry.less")
                  : t("insights.chemistry.all", { count: teammates.length })}
              </Button>
            </div>
          ) : null}
          <Caption>{t("insights.chemistry.baselineNote")}</Caption>
        </>
      ) : null}
    </section>
  );
}
