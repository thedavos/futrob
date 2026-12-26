import type {
  PlayerFindingDto,
  PlayerInsightsScopeDto,
  PlayerRecommendationDto,
} from "@futrob/api-contracts";
import { getDateTimeFormat, getNumberFormat } from "@/shared/presentation/intl-formatters.ts";
import type {
  ParameterizedMessageKey,
  ParameterlessMessageKey,
} from "@/shared/presentation/i18n/catalogs.ts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { providerPositionLabelKey } from "../provider-match-detail-model.ts";

export type PlayerRole = PlayerRecommendationDto["role"];
type FindingUnit = PlayerFindingDto["unit"];
type Period = { readonly from: string; readonly to: string };

/** One set of number and date formats for every Player Plus figure. */
export function insightFormat(locale: Translator["locale"]) {
  const tag = locale === "en" ? "en-GB" : "es-ES";
  const decimal = getNumberFormat(tag, { maximumFractionDigits: 2 });
  const signed = getNumberFormat(tag, { maximumFractionDigits: 2, signDisplay: "exceptZero" });
  const percent = getNumberFormat(tag, { style: "percent", maximumFractionDigits: 1 });
  const date = getDateTimeFormat(tag, { day: "numeric", month: "short", year: "numeric" });
  return {
    number: (value: number) => decimal.format(value),
    signed: (value: number) => signed.format(value),
    percent: (value: number) => percent.format(value),
    date: (iso: string) => date.format(new Date(iso)),
    range: ({ from, to }: Period) => date.formatRange(new Date(from), new Date(to)),
    value: (value: number, unit: FindingUnit) =>
      unit === "ratio" ? percent.format(value) : decimal.format(value),
  };
}
export type InsightFormat = ReturnType<typeof insightFormat>;

export const ROLE_KEYS = {
  attack: "player.matchDetail.position.forward",
  midfield: "player.matchDetail.position.midfielder",
  defense: "player.matchDetail.position.defender",
  goalkeeper: "player.matchDetail.position.goalkeeper",
  unknown: "player.position.unknown",
} as const satisfies Record<PlayerRole, ParameterlessMessageKey>;

/** EA's position when Futrob knows it; otherwise the role the analysis used. */
export function positionOrRole(position: string | null, role: PlayerRole, t: Translator): string {
  const key = position === null ? null : providerPositionLabelKey(position);
  return t(key ?? ROLE_KEYS[role]);
}

export const FINDING_METRIC_KEYS = {
  averageRating: "insights.metric.averageRating",
  passAccuracy: "plus.passes",
  shotConversion: "insights.metric.shotConversion",
  goalInvolvementsPerMatch: "insights.metric.goalInvolvements",
  tackleSuccess: "insights.metric.tackleSuccess",
  redCardsPerMatch: "insights.metric.redCards",
} as const satisfies Record<PlayerFindingDto["metric"], ParameterlessMessageKey>;

/** `any` covers the roles whose advice does not change. */
const RECOMMENDATION_KEYS = {
  raise_average_rating: {
    any: "insights.advice.rating.any",
    attack: "insights.advice.rating.attack",
    midfield: "insights.advice.rating.midfield",
    defense: "insights.advice.rating.defense",
    goalkeeper: "insights.advice.rating.goalkeeper",
  },
  improve_pass_accuracy: {
    any: "insights.advice.pass.any",
    attack: "insights.advice.pass.attack",
    midfield: "insights.advice.pass.midfield",
    defense: "insights.advice.pass.defense",
    goalkeeper: "insights.advice.pass.goalkeeper",
  },
  improve_shot_conversion: {
    any: "insights.advice.shot.any",
    midfield: "insights.advice.shot.midfield",
  },
  increase_goal_involvement: {
    any: "insights.advice.involvement.any",
    midfield: "insights.advice.involvement.midfield",
  },
  improve_tackle_success: {
    any: "insights.advice.tackle.any",
    midfield: "insights.advice.tackle.midfield",
  },
  avoid_red_cards: {
    any: "insights.advice.red.any",
    defense: "insights.advice.red.defense",
    goalkeeper: "insights.advice.red.goalkeeper",
  },
  maintain_strength: {
    any: "insights.advice.maintain.any",
    attack: "insights.advice.maintain.attack",
    midfield: "insights.advice.maintain.midfield",
    defense: "insights.advice.maintain.defense",
    goalkeeper: "insights.advice.maintain.goalkeeper",
  },
} as const satisfies Record<
  PlayerRecommendationDto["code"],
  { readonly any: ParameterizedMessageKey } & Partial<Record<PlayerRole, ParameterizedMessageKey>>
>;

export function recommendationText(
  recommendation: PlayerRecommendationDto,
  t: Translator,
  format: InsightFormat,
): string {
  const variants: { readonly any: AdviceKey } & Partial<Record<PlayerRole, AdviceKey>> =
    RECOMMENDATION_KEYS[recommendation.code];
  return t(variants[recommendation.role] ?? variants.any, {
    metric: t(FINDING_METRIC_KEYS[recommendation.metric]),
    current: format.value(recommendation.current, recommendation.unit),
    target: format.value(recommendation.target, recommendation.unit),
  });
}
type AdviceKey = {
  [
    Code in keyof typeof RECOMMENDATION_KEYS
  ]: (typeof RECOMMENDATION_KEYS)[Code][keyof (typeof RECOMMENDATION_KEYS)[Code]];
}[keyof typeof RECOMMENDATION_KEYS];

/** Why the observed window may miss matches of the period, one sentence per gap. */
export function coverageMessages(
  { coverage }: PlayerInsightsScopeDto,
  t: Translator,
  format: InsightFormat,
): string[] {
  return coverage.gaps.map((gap) => {
    switch (gap) {
      case "provider_error":
        return t("insights.coverage.providerError");
      case "missing_lineups":
        return t("insights.coverage.missingLineups", { count: coverage.missingLineups });
      case "starts_after_period":
        return coverage.windowStartsAt === null
          ? t("insights.coverage.startsLater")
          : t("insights.coverage.startsAfter", { date: format.date(coverage.windowStartsAt) });
      default: {
        const _exhaustive: never = gap;
        return _exhaustive;
      }
    }
  });
}
