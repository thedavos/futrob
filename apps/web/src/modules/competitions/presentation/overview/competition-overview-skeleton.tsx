"use client";

import { useId } from "react";
import { applyStyles, Skeleton, vis } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { OverviewCard } from "./competition-overview-card.tsx";
import { CompetitionOverviewKpis } from "./competition-overview-kpis.tsx";
import { OVERVIEW_TEAMS_LIMIT, OVERVIEW_UPCOMING_LIMIT } from "./competition-overview-model.ts";
import { overviewSkeleton as bones } from "./competition-overview-skeleton.styles.ts";
import { overviewLayout } from "./competition-overview.styles.ts";

const TEAM_ROWS = Array.from({ length: OVERVIEW_TEAMS_LIMIT }, (_, index) => index);
const ENCOUNTER_ROWS = Array.from({ length: OVERVIEW_UPCOMING_LIMIT }, (_, index) => index);
const PENDING_ROWS = [0, 1, 2];

export function OverviewProgressSkeleton() {
  return (
    <section
      aria-hidden="true"
      data-slot="competition-overview-progress"
      {...applyStyles(overviewLayout.progressPanel)}
    >
      <div {...applyStyles(bones.progress)}>
        <Skeleton {...applyStyles(bones.progressLabel)} />
        <Skeleton {...applyStyles(bones.progressValue)} />
        <Skeleton {...applyStyles(bones.progressTrack)} />
      </div>
    </section>
  );
}

export function OverviewHeaderSkeleton() {
  return (
    <div aria-hidden {...applyStyles(overviewLayout.header)}>
      <div {...applyStyles(overviewLayout.identityCopy)}>
        <Skeleton {...applyStyles(bones.badge)} />
        <Skeleton {...applyStyles(bones.title)} />
        <Skeleton {...applyStyles(bones.meta)} />
        <Skeleton {...applyStyles(bones.portalButton)} />
      </div>
      <div {...applyStyles(overviewLayout.coverFrame)}>
        <Skeleton {...applyStyles(bones.cover)} />
      </div>
    </div>
  );
}

export function OverviewTeamsBodySkeleton({ compact = true }: { readonly compact?: boolean }) {
  return (
    <ul aria-hidden {...applyStyles(bones.list)}>
      {TEAM_ROWS.slice(0, compact ? 3 : OVERVIEW_TEAMS_LIMIT).map((index) => (
        <li key={index} {...applyStyles(bones.rowItem)}>
          <div {...applyStyles(overviewLayout.row)}>
            <Skeleton {...applyStyles(bones.avatar)} />
            <span {...applyStyles(overviewLayout.copy)}>
              <Skeleton {...applyStyles(bones.teamName)} />
              <Skeleton {...applyStyles(bones.eaClub)} />
            </span>
            <Skeleton {...applyStyles(bones.roster)} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function OverviewEncounterRowsSkeleton() {
  return (
    <ul aria-hidden="true" {...applyStyles(bones.list)}>
      {ENCOUNTER_ROWS.map((index) => (
        <li key={index} {...applyStyles(bones.rowItem)}>
          <div {...applyStyles(bones.encounterRow)}>
            <span {...applyStyles(bones.copy)}>
              <Skeleton {...applyStyles(bones.encounterTitle)} />
              <Skeleton {...applyStyles(bones.encounterSubtitle)} />
            </span>
            <span {...applyStyles(bones.officialEnd)}>
              <Skeleton {...applyStyles(bones.score)} />
              <Skeleton {...applyStyles(bones.badge)} />
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function OverviewPendingBodySkeleton() {
  return (
    <ul aria-hidden="true" {...applyStyles(bones.list)}>
      {PENDING_ROWS.map((index) => (
        <li key={index} {...applyStyles(bones.rowItem)}>
          <div {...applyStyles(bones.pendingRow)}>
            <Skeleton {...applyStyles(bones.pendingIcon)} />
            <span {...applyStyles(bones.copy)}>
              <Skeleton {...applyStyles(bones.pendingTitle)} />
              <Skeleton {...applyStyles(bones.pendingSubtitle)} />
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function OverviewPublishingBodySkeleton() {
  return (
    <div aria-hidden {...applyStyles(overviewLayout.visibility)}>
      <div {...applyStyles(overviewLayout.copy)}>
        <Skeleton {...applyStyles(bones.switchLabel)} />
        <Skeleton {...applyStyles(bones.meta)} />
      </div>
      <Skeleton {...applyStyles(bones.manage)} />
    </div>
  );
}

export function OverviewViewAllSkeleton() {
  return <Skeleton aria-hidden="true" {...applyStyles(bones.viewAll)} />;
}

/**
 * Full-page loading layout for the organizer competition summary. Mirrors the
 * data-state grid so the page does not jump when the first reads resolve.
 */
export function CompetitionOverviewSkeleton() {
  const { t } = useI18n();
  const teamsTitleId = useId();
  const officialTitleId = useId();
  const pendingTitleId = useId();

  const label = t("competition.overview.loading");

  return (
    <main aria-busy="true" aria-label={label} {...applyStyles(overviewLayout.main)}>
      <span aria-label={label} role="status" {...applyStyles(vis.srOnly)}>
        {label}
      </span>
      <OverviewHeaderSkeleton />
      <OverviewPublishingBodySkeleton />
      <CompetitionOverviewKpis
        officialized="loading"
        pending="loading"
        teams="loading"
        upcoming="loading"
      />
      <OverviewProgressSkeleton />
      <div {...applyStyles(overviewLayout.layout)}>
        <OverviewCard
          action={<OverviewViewAllSkeleton />}
          title={t("competition.overview.upcoming.title")}
          titleId={officialTitleId}
        >
          <OverviewEncounterRowsSkeleton />
        </OverviewCard>
        <div {...applyStyles(overviewLayout.column)}>
          <OverviewCard title={t("competition.overview.pending.title")} titleId={pendingTitleId}>
            <OverviewPendingBodySkeleton />
          </OverviewCard>
          <OverviewCard
            action={<OverviewViewAllSkeleton />}
            title={t("competition.overview.teams.title")}
            titleId={teamsTitleId}
          >
            <OverviewTeamsBodySkeleton />
          </OverviewCard>
        </div>
      </div>
    </main>
  );
}
