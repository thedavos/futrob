"use client";

import type { ActivityEntryDto } from "@futrob/api-contracts";
import { Link } from "@tanstack/react-router";
import { CaretRightIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  Caption,
  Card,
  CardContent,
  CardHeader,
  Heading,
  TextLink,
  typography,
} from "@futrob/ui";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { ActivityFeedList, ActivityFeedSkeleton } from "./activity-feed-list.tsx";
import { FutrobApiError } from "@futrob/sdk";
import { useRecentActivityQuery } from "./activity-queries.ts";
import { RECENT_ACTIVITY_LIMIT, type ActivityFeedSource } from "./activity-sources.ts";

const styles = stylex.create({
  personal: {
    backgroundColor: "transparent",
    borderWidth: 0,
  },
  personalHeader: {
    padding: 0,
    minHeight: "var(--control-height-touch)",
    flexWrap: "wrap",
  },
  personalContent: { paddingInline: 0 },
  card: {
    display: "flex",
    minWidth: 0,
    flexDirection: "column",
  },
  header: {
    display: "flex",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.75rem",
    padding: "1.25rem",
  },
  action: {
    minHeight: "var(--control-height-touch)",
    display: "inline-flex",
    alignItems: "center",
    gap: "0.25rem",
    textDecorationLine: "none",
    fontWeight: "var(--font-weight-medium)",
  },
  chevron: {
    width: "1rem",
    height: "1rem",
  },
  content: {
    display: "flex",
    flexDirection: "column",
    gap: "0.75rem",
    paddingTop: 0,
    paddingInline: "1.25rem",
    paddingBottom: "1.25rem",
  },
});

export type OrganizationRecentActivityState =
  | { readonly status: "pending" }
  | { readonly status: "error"; readonly retry: () => void }
  | { readonly status: "success"; readonly activities: readonly ActivityEntryDto[] };

function RecentActivityView({
  source,
  embedded,
  state,
  now,
}: {
  readonly source: ActivityFeedSource;
  readonly embedded?: boolean;
  readonly state: OrganizationRecentActivityState;
  readonly now?: Date;
}) {
  const { t } = useI18n();
  const hasRows = state.status === "success" && state.activities.length > 0;

  return (
    <Card className={[styles.card, embedded && styles.personal]}>
      <CardHeader className={[styles.header, embedded && styles.personalHeader]}>
        <Heading className={typography.title}>{t("activity.recent.title")}</Heading>
        {hasRows ? (
          <TextLink
            className={styles.action}
            render={
              source.kind === "organization" ? (
                <Link params={{ orgId: source.organizationId }} to="/orgs/$orgId/activity" />
              ) : (
                <Link to="/player/activity" />
              )
            }
            text="caption"
          >
            {t("activity.recent.viewAll")}
            <CaretRightIcon aria-hidden {...applyStyles(styles.chevron)} />
          </TextLink>
        ) : null}
      </CardHeader>
      <CardContent className={[styles.content, embedded && styles.personalContent]}>
        {state.status === "pending" ? <ActivityFeedSkeleton /> : null}
        {state.status === "error" ? (
          <RetryAlert message={t("activity.error")} retry={state.retry} t={t} />
        ) : null}
        {state.status === "success" && state.activities.length === 0 ? (
          <Caption>
            {t(
              source.kind === "organization" ? "activity.recent.empty" : "activity.personal.empty",
            )}
          </Caption>
        ) : null}
        {hasRows ? (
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

function RecentActivity({
  source,
  embedded,
}: {
  readonly source: ActivityFeedSource;
  readonly embedded?: boolean;
}) {
  const query = useRecentActivityQuery(source);
  if (query.error instanceof FutrobApiError && query.error.status === 403) return null;
  const state: OrganizationRecentActivityState = query.isPending
    ? { status: "pending" }
    : query.isError
      ? { status: "error", retry: () => void query.refetch() }
      : { status: "success", activities: query.data.activities };
  return <RecentActivityView source={source} state={state} embedded={embedded} />;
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

export function PlayerRecentActivity({ embedded }: { readonly embedded?: boolean }) {
  return <RecentActivity source={{ kind: "mine" }} embedded={embedded} />;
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
