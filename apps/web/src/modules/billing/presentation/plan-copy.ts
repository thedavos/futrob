import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import {
  organizationPlanKeySchema,
  type OrganizationPlan,
  type OrganizationPlanKey,
} from "@futrob/api-contracts";
import type { ParameterlessMessageKey as MessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";

export const PLAN_FORMAT_LABEL: ReadonlyMap<string, MessageKey> = new Map(
  Object.entries({
    league: "competitionRules.format.league",
    knockout: "competitionRules.format.knockout",
    "groups-knockout": "competitionRules.format.groups-knockout",
    "league-playoffs": "competitionRules.format.league-playoffs",
    swiss: "competitionRules.format.swiss",
  } as const satisfies Record<string, MessageKey>),
);

export function planNameKey(key: OrganizationPlanKey | "player_premium"): MessageKey {
  switch (key) {
    case "player_premium":
      return "plus.title";
    case "free":
      return "billing.plan.name.free";
    case "pro":
      return "billing.plan.name.pro";
    case "league":
      return "billing.plan.name.league";
  }
}

/** Upsell copy for a 402 code; unknown codes fall back to the generic message. */
export function planUpsellKey(code: string): MessageKey {
  switch (code) {
    case "competitions.plan_limit_reached":
      return "billing.upsell.competitions.plan_limit_reached";
    case "competitions.format_not_in_plan":
      return "billing.upsell.competitions.format_not_in_plan";
    case "organizations.staff_limit_reached":
      return "billing.upsell.organizations.staff_limit_reached";
    case "game_data.sync_quota_exhausted":
      return "billing.upsell.game_data.sync_quota_exhausted";
    case "statistics.performance_ranking_not_in_plan":
      return "billing.upsell.statistics.performance_ranking_not_in_plan";
    default:
      return "billing.upsell.generic";
  }
}

export function formatPlanDate(value: string, locale: string): string {
  return getDateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(
    new Date(value),
  );
}

export function isOrganizationPlanKey(value: string): value is OrganizationPlanKey {
  return organizationPlanKeySchema.safeParse(value).success;
}

export const PLAN_ORDER: readonly OrganizationPlanKey[] = ["free", "pro", "league"];

export function formatQuotaLimit(
  value: number | null,
  numberFormat: Intl.NumberFormat,
  t: Translator,
): string {
  return value === null ? t("billing.compare.unlimited") : numberFormat.format(value);
}

export function formatSyncQuota(
  plan: OrganizationPlan,
  numberFormat: Intl.NumberFormat,
  t: Translator,
): string {
  const sync = plan.entitlements.quotas.provider_sync_jobs;
  if (sync.amount === null) return t("billing.usage.fairUse");
  const formatted = numberFormat.format(sync.amount);
  return sync.fairUse ? `${formatted} · ${t("billing.usage.fairUse")}` : formatted;
}
