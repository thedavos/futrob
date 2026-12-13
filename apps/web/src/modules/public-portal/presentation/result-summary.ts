import type { GraphicProps, StandingsPage } from "./use-result-graphic.ts";
import { standingsTimestamp } from "./public-portal-summary-model.ts";
import { getDateTimeFormat, getNumberFormat } from "@/shared/presentation/intl-formatters.ts";
import type { GetPublicResultResponse, GetPublicFixtureResponse } from "@futrob/api-contracts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
type Result = GetPublicResultResponse["result"];
type Fixture = GetPublicFixtureResponse["fixture"];

export function roundLabel(result: Result | Fixture, t: Translator) {
  return [
    t(`competitionRules.stage.${result.stageKind}`),
    t("portal.calendar.round", { round: result.roundNumber }),
  ].join(" · ");
}

export function resultSummary(result: Result, t: Translator) {
  return resultSummaryParts(result, t).join(". ");
}

export function scoreLines(home: string, away: string, score: Result["score"], t: Translator) {
  return score.map(({ homeGoals, awayGoals }, index) => {
    const match = `${home} ${homeGoals}–${awayGoals} ${away}`;
    return score.length === 1
      ? match
      : `${t("encounter.slot.label", { slot: index + 1 })} · ${match}`;
  });
}

function resultSummaryParts(result: Result, t: Translator) {
  const scores = scoreLines(result.home.name, result.away.name, result.score, t);
  const origin = result.resultOrigin
    ? t(`portal.encounter.origin.${result.resultOrigin}`)
    : t("encounters.list.status.official");
  return [result.competitionName, roundLabel(result, t), origin, ...scores];
}

export function fixtureKickoff(
  scheduledStartAt: string,
  timeZone: string,
  locale: string,
  length: "short" | "long",
) {
  return getDateTimeFormat(locale, {
    timeZone,
    weekday: length,
    day: "numeric",
    month: length,
    year: "numeric",
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "longOffset",
  }).format(new Date(scheduledStartAt));
}

function fixtureSummaryParts(fixture: Fixture, t: Translator) {
  return [
    fixture.competitionName,
    roundLabel(fixture, t),
    t("portal.encounter.label", { home: fixture.home.name, away: fixture.away.name }),
    fixtureKickoff(fixture.scheduledStartAt, fixture.timeZone, t.locale, "long"),
    fixture.timeZone,
  ];
}

/** Keep headings together, one match or table row per line, and the public link on its own. */
function graphicCaption([title, subtitle, ...details]: readonly string[], url: string) {
  return [[title, subtitle].join(" · "), ...details, "", url].join("\n");
}

export function standingsHeading(
  table: Pick<StandingsPage, "competitionName" | "groupLabel" | "stageKind" | "updatedAt">,
  t: Translator,
) {
  const time = standingsTimestamp(table.updatedAt, t.locale);
  return [
    table.competitionName,
    t("standings.table.label"),
    table.groupLabel
      ? t("standings.group.title", { label: table.groupLabel })
      : table.stageKind === "swiss"
        ? t("competitionRules.stage.swiss")
        : null,
    t("standings.table.updated", { time }),
  ].filter((part) => part !== null);
}

function standingsLines(rows: StandingsPage["rows"], t: Translator, compact: boolean) {
  const signed = getNumberFormat(t.locale, { signDisplay: "exceptZero" });
  const played = t(compact ? "standings.col.played" : "standings.col.played.full");
  const difference = t(
    compact ? "standings.col.goalDifference" : "standings.col.goalDifference.full",
  );
  const points = t(compact ? "standings.col.points" : "standings.col.points.full");
  return rows.map((row) =>
    [
      row.position + ". " + row.teamName,
      row.withdrawn ? t("standings.swiss.withdrawn") : null,
      played + " " + row.played,
      row.buchholz !== undefined
        ? "Buchholz " + row.buchholz
        : difference + " " + signed.format(row.goalDifference),
      points + " " + row.points,
      row.pointsDeducted
        ? t("portal.standings.deducted.label", { count: row.pointsDeducted })
        : null,
    ]
      .filter(Boolean)
      .join(compact ? " · " : ", "),
  );
}

type StandingsContent = Omit<StandingsPage, "page" | "version" | "ref">;

export function standingsCaption(table: StandingsContent, t: Translator) {
  return graphicCaption(
    [...standingsHeading(table, t), ...standingsLines(table.rows, t, true)],
    table.url,
  );
}

export function standingsText(table: StandingsContent, t: Translator) {
  return {
    summary: [...standingsHeading(table, t), ...standingsLines(table.rows, t, false)].join(". "),
    caption: standingsCaption(table, t),
  };
}

export function graphicText(result: GraphicProps["result"], t: Translator) {
  if ("page" in result) return standingsText(result, t);
  const parts =
    "champion" in result
      ? [t("portal.header.champion", { team: result.champion.name }), result.competitionName]
      : "scheduledStartAt" in result
        ? fixtureSummaryParts(result, t)
        : resultSummaryParts(result, t);
  return {
    summary: parts.join("champion" in result ? " · " : ". "),
    caption: graphicCaption(parts, result.url),
  };
}
