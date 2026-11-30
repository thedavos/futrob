import type {
  CompetitionDraftDto,
  CompetitionFormatDto,
  CompetitionMatchRulesDto,
} from "@futrob/api-contracts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";

export function teamCountLabel(t: Translator, count: number): string {
  return t("competitions.setup.review.teamCount", { count });
}

export function reviewTiebreaks(t: Translator, format: CompetitionFormatDto): string {
  return t(
    format === "swiss"
      ? "competitions.setup.review.tiebreaksSwiss"
      : "competitions.setup.review.tiebreaks",
  );
}

export function datesLabel(
  t: Translator,
  schedule: CompetitionDraftDto["competition"]["schedule"],
): string {
  const start = schedule.startsOn ? formatDay(t.locale, schedule.startsOn) : null;
  const end = schedule.endsOn ? formatDay(t.locale, schedule.endsOn) : null;
  if (start && end) return `${start} – ${end}`;
  return start ?? end ?? t("competitions.setup.review.undefined");
}

export function matchesSummary(
  t: Translator,
  format: CompetitionFormatDto,
  rules: CompetitionDraftDto["rules"],
): string {
  return stageText(t, format, rules, (stage) =>
    t("competitions.setup.review.matchesPerEncounter", {
      count: stage.rules.officialMatchesPerEncounter,
    }),
  );
}

export function pointsSummary(
  t: Translator,
  format: CompetitionFormatDto,
  rules: CompetitionDraftDto["rules"],
): string {
  return stageText(t, format, rules, (stage) =>
    t("competitions.setup.review.points", {
      win: stage.rules.winPoints,
      draw: stage.rules.drawPoints,
      loss: stage.rules.lossPoints,
    }),
  );
}

/** Mirrors publish validation. Dates are optional and are not part of this check. */
export function rulesArePublishable(
  format: CompetitionFormatDto,
  rules: CompetitionDraftDto["rules"],
): boolean {
  const needsRegular = format !== "knockout";
  const needsKnockout = format !== "league" && format !== "swiss";
  if (Boolean(rules.regularStage) !== needsRegular) return false;
  if (Boolean(rules.knockoutStage) !== needsKnockout) return false;
  if (
    rules.maxRosterSize != null &&
    (!Number.isInteger(rules.maxRosterSize) || rules.maxRosterSize < 1)
  ) {
    return false;
  }
  return [rules.regularStage, rules.knockoutStage]
    .filter((stage) => stage != null)
    .every(matchRulesArePublishable);
}

function stageText(
  t: Translator,
  format: CompetitionFormatDto,
  rules: CompetitionDraftDto["rules"],
  render: (stage: { readonly label: string; readonly rules: CompetitionMatchRulesDto }) => string,
): string {
  const stages = stageRules(t, format, rules);
  if (stages.length === 1) {
    const only = stages[0];
    return only ? render(only) : "—";
  }
  return stages
    .map((stage) =>
      t("competitions.setup.review.stageValue", { stage: stage.label, value: render(stage) }),
    )
    .join(" · ");
}

function stageRules(
  t: Translator,
  format: CompetitionFormatDto,
  rules: CompetitionDraftDto["rules"],
) {
  const knockoutLabel = t(
    format === "league-playoffs"
      ? "competitionRules.stage.playoffs"
      : "competitionRules.stage.knockout",
  );
  const regularLabel = t(
    format === "swiss" ? "competitionRules.stage.swiss" : "competitions.setup.review.regularStage",
  );
  return [
    rules.regularStage ? { label: regularLabel, rules: rules.regularStage } : null,
    rules.knockoutStage ? { label: knockoutLabel, rules: rules.knockoutStage } : null,
  ].filter((stage) => stage != null);
}

function matchRulesArePublishable(rules: CompetitionMatchRulesDto): boolean {
  const points = [rules.winPoints, rules.drawPoints, rules.lossPoints];
  if (!points.every(Number.isInteger)) return false;
  if (
    !(
      rules.winPoints > rules.drawPoints &&
      rules.drawPoints >= rules.lossPoints &&
      rules.lossPoints >= 0
    )
  ) {
    return false;
  }
  if (rules.officialMatchesPerEncounter === 1 && rules.resolutionMode !== "independent_matches") {
    return false;
  }
  if (rules.officialMatchesPerEncounter !== 1 && rules.officialMatchesPerEncounter !== 2)
    return false;
  if (
    !Number.isInteger(rules.minimumRescheduleNoticeHours) ||
    rules.minimumRescheduleNoticeHours < 0
  ) {
    return false;
  }
  if (
    !Number.isInteger(rules.rescheduleProposalExpiryHours) ||
    rules.rescheduleProposalExpiryHours < 1 ||
    rules.rescheduleProposalExpiryHours > 72
  ) {
    return false;
  }
  return (
    rules.maxReschedulesPerTeam == null ||
    (Number.isInteger(rules.maxReschedulesPerTeam) && rules.maxReschedulesPerTeam >= 0)
  );
}

/** A calendar day (`YYYY-MM-DD`), read in UTC so it never shifts to the previous day. */
function formatDay(locale: string, iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return iso;
  return getDateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}
