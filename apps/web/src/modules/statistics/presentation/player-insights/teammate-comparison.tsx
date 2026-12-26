import { useId, type RefObject } from "react";
import type { ComparedPlayerDto, GetMyTeammateComparisonResponse } from "@futrob/api-contracts";
import {
  applyStyles,
  Button,
  Caption,
  Field,
  FieldLabel,
  Heading,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import { OptionSelect } from "@/shared/presentation/option-select.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { CATEGORY_KEYS } from "../player-profile/player-profile-copy.ts";
import { profileLayout } from "../player-profile/player-profile-layout.ts";
import { ComparedRadar } from "./compared-radar.tsx";
import { insightFormat, positionOrRole } from "./insights-copy.ts";
import {
  CoverageNotice,
  InsightsLoading,
  InsightsRefused,
  SampleLine,
} from "./insights-notices.tsx";
import {
  insightsRefusal,
  useTeammateComparisonQuery,
  type PlayerInsightsScope,
} from "./player-insights-queries.ts";
import { styles } from "./player-insights.styles.ts";
import type { ReadyInsights } from "./report-section.tsx";

export type ChosenTeammate = { readonly teammateId: string; readonly displayName: string };
type ReadyComparison = Extract<GetMyTeammateComparisonResponse, { status: "ready" }>;
type StatKey = keyof ComparedPlayerDto["stats"];

const COMMON_STATS = [
  "rating",
  "goals",
  "assists",
  "passAccuracy",
  "shotConversion",
  "mvps",
] as const satisfies readonly StatKey[];

const STAT_KEYS = {
  rating: "player.metric.rating",
  goals: "insights.compare.goals",
  assists: "insights.compare.assists",
  mvps: "insights.compare.mvps",
  shots: "player.statistics.component.shotsPerMatch",
  passesMade: "insights.compare.passes",
  tacklesMade: "insights.compare.tackles",
  saves: "insights.compare.saves",
  passAccuracy: "plus.passes",
  shotConversion: "insights.metric.shotConversion",
  tackleSuccess: "insights.metric.tackleSuccess",
} as const satisfies Record<StatKey, ParameterlessMessageKey>;

export function TeammateComparison({
  headingRef,
  teammates,
  scope,
  chosen,
  onChoose,
}: {
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
  readonly teammates: ReadyInsights["chemistry"]["teammates"];
  readonly scope: PlayerInsightsScope;
  readonly chosen: ChosenTeammate | null;
  readonly onChoose: (next: ChosenTeammate | null) => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const listed = teammates.map((mate) => ({
    value: mate.teammateId,
    label: `${mate.displayName} · ${t("player.statistics.matchesCount", { count: mate.sharedMatches })}`,
  }));
  // A new period can leave the chosen teammate out of the list; the choice stays visible.
  const items =
    chosen && !listed.some(({ value }) => value === chosen.teammateId)
      ? [...listed, { value: chosen.teammateId, label: chosen.displayName }]
      : listed;
  return (
    <section
      aria-label={t("insights.compare.title")}
      {...applyStyles(profileLayout.panel, styles.stack)}
    >
      <div {...applyStyles(styles.tight)}>
        <Heading
          as="h3"
          ref={headingRef}
          tabIndex={-1}
          className={[profileLayout.title, styles.anchor]}
        >
          {t("insights.compare.title")}
        </Heading>
        <Caption>{t("insights.compare.description")}</Caption>
      </div>
      {items.length > 0 ? (
        <div {...applyStyles(styles.picker)}>
          <Field className={styles.tight}>
            <FieldLabel htmlFor={id}>{t("insights.chemistry.teammate")}</FieldLabel>
            <OptionSelect
              id={id}
              dense
              items={items}
              value={chosen?.teammateId ?? null}
              placeholder={t("insights.compare.choose")}
              onValueChange={(next) => {
                const mate = teammates.find(({ teammateId }) => teammateId === next);
                if (mate) onChoose({ teammateId: mate.teammateId, displayName: mate.displayName });
              }}
            />
          </Field>
          {chosen ? (
            <Button dense type="button" variant="ghost" onClick={() => onChoose(null)}>
              {t("insights.compare.clear")}
            </Button>
          ) : null}
        </div>
      ) : (
        <Caption>{t("insights.chemistry.empty")}</Caption>
      )}
      {chosen ? (
        <ComparisonResult
          key={chosen.teammateId}
          scope={scope}
          chosen={chosen}
          onClear={() => onChoose(null)}
        />
      ) : null}
    </section>
  );
}

function ComparisonResult({
  scope,
  chosen,
  onClear,
}: {
  readonly scope: PlayerInsightsScope;
  readonly chosen: ChosenTeammate;
  readonly onClear: () => void;
}) {
  const { t } = useI18n();
  const comparison = useTeammateComparisonQuery(scope, chosen.teammateId);
  const refusal = insightsRefusal(comparison.error);
  if (refusal) {
    return <InsightsRefused reason={refusal} onRecheck={() => void comparison.refetch()} />;
  }
  const { data } = comparison;
  if (!data) {
    return comparison.isError ? (
      <RetryAlert
        message={t("insights.compare.error")}
        retry={() => void comparison.refetch()}
        t={t}
      />
    ) : (
      <InsightsLoading label={t("insights.compare.loading")} />
    );
  }
  switch (data.status) {
    case "ready":
      return (
        <>
          {comparison.isError ? (
            <RetryAlert
              variant="warning"
              message={t("insights.refreshError")}
              retry={() => void comparison.refetch()}
              t={t}
            />
          ) : null}
          <CoverageNotice scope={data.scope} />
          <ComparedPlayers comparison={data} />
        </>
      );
    case "teammate_not_found":
      return (
        <div role="status" {...applyStyles(styles.stack)}>
          <Caption>
            {t(
              data.scope.coverage.status === "partial"
                ? "insights.compare.notFoundPartial"
                : "insights.compare.notFound",
              { name: chosen.displayName },
            )}
          </Caption>
          <CoverageNotice scope={data.scope} />
          <div>
            <Button dense type="button" variant="outline" onClick={onClear}>
              {t("insights.compare.another")}
            </Button>
          </div>
        </div>
      );
    case "needs_club":
      return <Caption>{t("player.statistics.needsClub.title")}</Caption>;
    case "needs_game_account":
      return <Caption>{t("player.statistics.needsGameAccount.title")}</Caption>;
    default: {
      const _exhaustive: never = data;
      return _exhaustive;
    }
  }
}

function ComparedPlayers({ comparison }: { readonly comparison: ReadyComparison }) {
  const { t, locale } = useI18n();
  const format = insightFormat(locale);
  const { player, teammate, record, sharedMatches } = comparison;
  const you = t("insights.compare.you");
  const stats: readonly StatKey[] = [...COMMON_STATS, ...comparison.roleMetrics];
  const names = (
    <>
      <TableHead scope="col" align="end" className={styles.cell}>
        {you}
      </TableHead>
      <TableHead scope="col" align="end" className={[styles.cell, styles.name]}>
        {teammate.displayName}
      </TableHead>
    </>
  );
  return (
    <>
      <div {...applyStyles(styles.tight)}>
        <SampleLine matches={sharedMatches} period={comparison.sharedPeriod} />
        <Caption>
          {t("insights.compare.together", {
            record: `${record.wins}–${record.draws}–${record.losses}`,
          })}
          {record.unknown > 0
            ? ` · ${t("player.statistics.form.unknowns", { count: record.unknown })}`
            : null}
        </Caption>
        <Caption>
          {you}: {positionOrRole(player.position, player.role, t)} · {teammate.displayName}:{" "}
          {positionOrRole(teammate.position, teammate.role, t)}
        </Caption>
      </div>
      <div {...applyStyles(styles.columns)}>
        <ComparedRadar player={player} teammate={teammate} ownLabel={you} />
        <Table aria-label={t("insights.compare.attributes")}>
          <TableHeader>
            <TableRow>
              <TableHead scope="col" className={styles.cell}>
                {t("insights.compare.attribute")}
              </TableHead>
              {names}
            </TableRow>
          </TableHeader>
          <TableBody>
            {player.radar.map(({ attribute, score }) => {
              const other = teammate.radar.find((item) => item.attribute === attribute)?.score;
              return (
                <TableRow key={attribute}>
                  <TableHead scope="row" className={[styles.cell, styles.name, styles.rowHead]}>
                    {t(CATEGORY_KEYS[attribute])}
                  </TableHead>
                  {[score, other ?? null].map((value, i) => (
                    <TableCell key={i} align="end" className={styles.cell}>
                      {value === null ? t("player.noData") : format.number(value)}
                    </TableCell>
                  ))}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <Table aria-label={t("insights.compare.metrics")}>
        <TableHeader>
          <TableRow>
            <TableHead scope="col" className={styles.cell}>
              {t("plus.metric")}
            </TableHead>
            {names}
            <TableHead scope="col" align="end" className={styles.cell}>
              {t("insights.compare.sample")}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {stats.map((key) => (
            <TableRow key={key}>
              <TableHead scope="row" className={[styles.cell, styles.name, styles.rowHead]}>
                {t(STAT_KEYS[key])}
              </TableHead>
              <StatCell player={player} stat={key} />
              <StatCell player={teammate} stat={key} />
              <TableCell align="end" className={styles.cell}>
                {t("insights.compare.sampleOf", {
                  count: player.stats[key].sampleCount,
                  shared: sharedMatches,
                })}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Caption>{t("insights.compare.sampleNote")}</Caption>
    </>
  );
}

function StatCell({
  player: { stats },
  stat,
}: {
  readonly player: ComparedPlayerDto;
  readonly stat: StatKey;
}) {
  const { t, locale } = useI18n();
  const format = insightFormat(locale);
  const metric = stats[stat];
  let value: string;
  let detail: string | null = null;
  if ("state" in metric) {
    value =
      metric.state === "available"
        ? format.percent(metric.value)
        : t(metric.state === "missing" ? "player.noData" : "insights.compare.noAttempts");
    if (metric.state === "available") detail = `${metric.made}/${metric.attempts}`;
  } else if ("perMatch" in metric) {
    // An award is a count; everything else compares per match.
    const shown = stat === "mvps" ? metric.total : metric.perMatch;
    value = shown === null ? t("player.noData") : format.number(shown);
    if (stat !== "mvps" && metric.total !== null) {
      detail = t("insights.compare.total", { total: format.number(metric.total) });
    }
  } else {
    value = metric.value === null ? t("player.noData") : format.number(metric.value);
  }
  return (
    <TableCell align="end" className={styles.cell}>
      {value}
      {detail ? <Caption>{detail}</Caption> : null}
    </TableCell>
  );
}
