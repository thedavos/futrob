"use client";

import { SectionHeading, SectionLink } from "@/shared/presentation/section-heading.tsx";
import type { ActivityEntryDto } from "@futrob/api-contracts";
import { Link } from "@tanstack/react-router";
import { PulseIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Caption, Card, CardContent, typography } from "@futrob/ui";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { OrganizationRecentTimeline } from "./organization-recent-timeline.tsx";
import { ActivityFeedList, ActivityFeedSkeleton } from "./activity-feed-list.tsx";
import { FutrobApiError } from "@futrob/sdk";
import { useRecentActivityQuery } from "./activity-queries.ts";
import { RECENT_ACTIVITY_LIMIT, type ActivityFeedSource } from "./activity-sources.ts";

const styles = stylex.create({
  empty: { display: "flex", alignItems: "center", gap: "0.75rem" },
  emptyIcon: {
    flexShrink: 0,
    width: "2.5rem",
    height: "2.5rem",
    display: "grid",
    placeItems: "center",
    borderRadius: "var(--corner-lg)",
    backgroundColor: "var(--accent)",
    color: "var(--primary)",
  },
  emptyTitle: { fontWeight: "var(--font-weight-semibold)" },
  emptyCopy: { display: "grid", gap: "0.125rem", minWidth: 0, overflowWrap: "anywhere" },
  fullLabel: { display: { default: "inline", "@container (max-width: 20rem)": "none" } },
  shortLabel: { display: { default: "none", "@container (max-width: 20rem)": "inline" } },
  plain: {
    backgroundColor: "transparent",
    borderWidth: 0,
  },
  plainContent: { paddingInline: 0 },
  card: {
    display: "flex",
    minWidth: 0,
    flexDirection: "column",
    containerType: "inline-size",
  },
  header: { padding: "0.5rem 1rem 0.25rem" },
  plainHeader: { padding: 0 },
  content: {
    display: "flex",
    flexDirection: "column",
    gap: "0.75rem",
    paddingTop: 0,
    paddingInline: "1rem",
    paddingBottom: "0.75rem",
  },
});

export type OrganizationRecentActivityState =
  | { readonly status: "pending" }
  | { readonly status: "error"; readonly retry: () => void }
  | { readonly status: "success"; readonly activities: readonly ActivityEntryDto[] };

function RecentActivityView({
  source,
  state,
  now,
}: {
  readonly source: ActivityFeedSource;
  readonly state: OrganizationRecentActivityState;
  readonly now?: Date;
}) {
  const { t } = useI18n();
  const plain =
    state.status === "error" || (state.status === "success" && !state.activities.length);
  const hasRows = state.status === "success" && state.activities.length > 0;

  if (source.kind === "mine" && state.status === "success" && !hasRows) return null;
  return (
    <Card className={[styles.card, plain && styles.plain]}>
      <div {...applyStyles(styles.header, plain && styles.plainHeader)}>
        <SectionHeading
          title={t("activity.recent.title")}
          icon={plain ? undefined : PulseIcon}
          end={
            hasRows ? (
              <SectionLink
                label={t("activity.recent.viewAll")}
                render={
                  source.kind === "organization" ? (
                    <Link params={{ orgId: source.organizationId }} to="/orgs/$orgId/activity" />
                  ) : (
                    <Link to="/player/activity" />
                  )
                }
              >
                {source.kind === "organization" ? (
                  <>
                    <span {...applyStyles(styles.fullLabel)}>{t("activity.recent.viewAll")}</span>
                    <span {...applyStyles(styles.shortLabel)}>{t("activity.recent.short")}</span>
                  </>
                ) : (
                  t("activity.recent.viewAll")
                )}
              </SectionLink>
            ) : null
          }
        />
      </div>
      <CardContent className={[styles.content, plain && styles.plainContent]}>
        {state.status === "pending" ? <ActivityFeedSkeleton /> : null}
        {state.status === "error" ? (
          <RetryAlert message={t("activity.error")} retry={state.retry} t={t} />
        ) : null}
        {state.status === "success" && state.activities.length === 0 ? (
          <div {...applyStyles(styles.empty)}>
            <span aria-hidden="true" {...applyStyles(styles.emptyIcon)}>
              <PulseIcon size={22} />
            </span>
            <div {...applyStyles(styles.emptyCopy)}>
              <strong {...applyStyles(typography.body, styles.emptyTitle)}>
                {t("activity.recent.emptyTitle")}
              </strong>
              <Caption>{t("activity.recent.empty")}</Caption>
            </div>
          </div>
        ) : null}
        {hasRows && source.kind === "organization" ? (
          <OrganizationRecentTimeline
            key={source.organizationId}
            activities={state.activities.slice(0, RECENT_ACTIVITY_LIMIT)}
            now={now}
          />
        ) : hasRows ? (
          <ActivityFeedList
            label={t("activity.recent.title")}
            activities={state.activities.slice(0, RECENT_ACTIVITY_LIMIT)}
            now={now}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}

function RecentActivity({ source }: { readonly source: ActivityFeedSource }) {
  const query = useRecentActivityQuery(source);
  if (query.error instanceof FutrobApiError && query.error.status === 403) return null;
  const state: OrganizationRecentActivityState = query.isPending
    ? { status: "pending" }
    : query.isError
      ? { status: "error", retry: () => void query.refetch() }
      : { status: "success", activities: query.data.activities };
  return <RecentActivityView source={source} state={state} />;
}

export function OrganizationRecentActivityView({
  organizationId,
  ...props
}: {
  readonly organizationId: string;
  readonly state: OrganizationRecentActivityState;
  readonly now?: Date;
}) {
  return <RecentActivityView source={{ kind: "organization", organizationId }} {...props} />;
}

export function OrganizationRecentActivity({
  organizationId,
}: {
  readonly organizationId: string;
}) {
  return <RecentActivity source={{ kind: "organization", organizationId }} />;
}

export function PlayerRecentActivity() {
  return <RecentActivity source={{ kind: "mine" }} />;
}

export function PlayerRecentActivityView({
  state,
  now,
}: {
  readonly state: OrganizationRecentActivityState;
  readonly now?: Date;
}) {
  return <RecentActivityView source={{ kind: "mine" }} state={state} now={now} />;
}
