"use client";

import { Link } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import { NotePencilIcon, TrophyIcon, UsersThreeIcon } from "@phosphor-icons/react";
import { applyStyles } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { HomeKpiGroup, HomeKpiStat } from "@/shared/presentation/stats/home-kpi.tsx";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";

export type OrganizationHomeMetric = number | "loading" | "unavailable";
const styles = stylex.create({
  link: {
    minWidth: 0,
    color: colors.foreground,
    borderRadius: "var(--corner-lg)",
    textDecorationLine: "none",
    outlineOffset: 2,
    outlineColor: colors.primary,
    outlineStyle: { default: null, ":hover": "solid" },
    outlineWidth: { default: null, ":hover": 1 },
  },
});
export function OrganizationHomeKpis({
  active,
  drafts,
  teams,
  organizationId,
  interactive,
}: {
  readonly active: OrganizationHomeMetric;
  readonly drafts: OrganizationHomeMetric;
  readonly teams: OrganizationHomeMetric;
  readonly organizationId: string;
  readonly interactive: boolean;
}) {
  const { locale, t } = useI18n();
  const format = getNumberFormat(locale);
  const metrics = [
    { id: "active", value: active, label: t("org.home.kpi.active"), icon: TrophyIcon },
    { id: "teams", value: teams, label: t("org.home.kpi.teams"), icon: UsersThreeIcon },
    { id: "drafts", value: drafts, label: t("org.home.kpi.drafts"), icon: NotePencilIcon },
  ] as const;
  return (
    <section
      aria-label={t("org.home.summary")}
      aria-busy={metrics.some((m) => m.value === "loading")}
    >
      <HomeKpiGroup columns={3}>
        {metrics.map(({ id, value, label, icon }) => {
          const available = value !== "loading" && value !== "unavailable";
          const content = (
            <HomeKpiStat
              key={id}
              icon={icon}
              label={label}
              shortLabel={id === "active" ? t("org.competitions.tabs.active") : undefined}
              loading={value === "loading"}
              emptyLabel={t("player.noData")}
              value={available ? format.format(value) : null}
            />
          );
          if (!interactive || !available) return content;
          const params = { orgId: organizationId };
          return id === "teams" ? (
            <Link
              key={id}
              to="/orgs/$orgId/teams"
              params={params}
              {...applyStyles(styles.link, stylex.defaultMarker())}
            >
              {content}
            </Link>
          ) : (
            <Link
              key={id}
              to="/orgs/$orgId"
              params={params}
              search={{ homeTab: id }}
              replace
              resetScroll={false}
              {...applyStyles(styles.link, stylex.defaultMarker())}
            >
              {content}
            </Link>
          );
        })}
      </HomeKpiGroup>
    </section>
  );
}
