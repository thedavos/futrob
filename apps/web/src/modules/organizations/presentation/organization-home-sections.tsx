"use client";

import { SectionHeading, SectionLink } from "@/shared/presentation/section-heading.tsx";
import { useId } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import type { CompetitionDto } from "@futrob/api-contracts";
import { applyStyles, Caption, Tabs, TabsContent, TabsList, TabsTrigger } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { OrganizationRecentActivity } from "@/modules/notifications/presentation/organization-recent-activity.tsx";
import { OrganizationHomeCompetitionsTable } from "./organization-home-competitions-table.tsx";
import { homeCompetitions } from "./organization-home-model.ts";
import { organizationHomeLayout as layout } from "./organization-home.styles.ts";

export function OrganizationHomeSections({
  competitions,
  organizationId,
}: {
  readonly competitions: readonly CompetitionDto[];
  readonly organizationId: string;
}) {
  const { t } = useI18n();
  const titleId = useId();
  const navigate = useNavigate();
  const tab = useSearch({ strict: false, select: (search) => search.homeTab ?? "recent" });
  const all = tab === "all";
  const listed = homeCompetitions(competitions, tab);
  const params = { orgId: organizationId };
  return (
    <div {...applyStyles(layout.stack)}>
      <section aria-labelledby={titleId}>
        <SectionHeading
          id={titleId}
          title={t("org.home.competitions")}
          end={
            <SectionLink
              render={
                <Link
                  to="/orgs/$orgId"
                  params={params}
                  search={{ homeTab: all ? undefined : "all" }}
                  replace
                  resetScroll={false}
                />
              }
            >
              {t(all ? "org.home.viewRecent" : "org.home.competitions.viewAll")}
            </SectionLink>
          }
        />
        <Tabs
          variant="pills"
          value={tab}
          onValueChange={(value) => {
            if (value === "recent" || value === "active" || value === "drafts" || value === "all") {
              void navigate({
                to: "/orgs/$orgId",
                params,
                search: { homeTab: value === "recent" ? undefined : value },
                replace: true,
                resetScroll: false,
              });
            }
          }}
        >
          <TabsList aria-label={t("org.competitions.tabs.label")} className={layout.tabs}>
            <TabsTrigger value={all ? "all" : "recent"}>
              {t(all ? "org.competitions.tabs.all" : "org.home.recent")}
            </TabsTrigger>
            <TabsTrigger value="active">{t("org.competitions.tabs.active")}</TabsTrigger>
            <TabsTrigger value="drafts">{t("org.competitions.tabs.drafts")}</TabsTrigger>
          </TabsList>
          <TabsContent value={tab} className={layout.panel}>
            {listed.length ? (
              <OrganizationHomeCompetitionsTable
                competitions={listed}
                organizationId={organizationId}
                titleId={titleId}
              />
            ) : (
              <Caption className={layout.empty}>
                {t(tab === "drafts" ? "org.home.noDrafts" : "org.home.noActive")}
              </Caption>
            )}
          </TabsContent>
        </Tabs>
      </section>
      <OrganizationRecentActivity key={organizationId} organizationId={organizationId} />
    </div>
  );
}
