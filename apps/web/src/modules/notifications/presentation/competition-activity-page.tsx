import { LoadMore } from "@/shared/presentation/pagination/load-more.tsx";
import { useRef } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowsDownUpIcon, PulseIcon } from "@phosphor-icons/react";
import {
  applyStyles,
  Button,
  Caption,
  EmptyState,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateTitle,
  PageHeaderTitle,
  Skeleton,
  Tabs,
  TabsCount,
  TabsList,
  TabsTrigger,
  TabsContent,
  typography,
  LoadingIndicator,
} from "@futrob/ui";
import { AccessDeniedState } from "@/shared/presentation/access-denied-state.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  InlineConnection,
  useConnectionInterrupted,
} from "@/shared/presentation/connection/connection-scope.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { useExpiryRefresh } from "@/shared/presentation/use-expiry-refresh.ts";
import {
  isActionable,
  organizationActivityFilters as filters,
  matchesOrganizationActivityFilter,
  type CompetitionActivitySearch,
} from "./activity-filters.ts";
import {
  activityConnectionRead,
  useActivityFeedState,
  type ActivityFeedState,
} from "./activity-queries.ts";
import { ActivityTimeline, TimelineSkeleton } from "./player-activity-timeline.tsx";
import { CompetitionActivityPriorities } from "./competition-activity-priorities.tsx";
import { styles } from "./competition-activity.styles.ts";

import {
  ActivityCompetitionSelect,
  OrganizationActivityHistory,
  type OrganizationActivityControls,
} from "./organization-activity-history.tsx";

type PageProps = {
  readonly organizationId: string;
  readonly name?: string;
  readonly search: CompetitionActivitySearch;
  readonly onChange: (search: CompetitionActivitySearch) => void;
};
type CompetitionScope = { readonly competitionId: string; readonly organization?: never };
type OrganizationScope = {
  readonly competitionId?: string;
  readonly organization: OrganizationActivityControls;
};

export function CompetitionActivityPage(
  props: PageProps &
    CompetitionScope & {
      readonly access: "pending" | "allowed" | "forbidden";
    },
) {
  return <OperatorActivityPage {...props} />;
}

// Organization visibility can be granted per competition. Its feed authorizes each
// competition on the server, even for operators without an organization-wide grant.
export function OperatorActivityPage({
  access,
  ...props
}: PageProps &
  (
    | (CompetitionScope & { readonly access: "pending" | "allowed" | "forbidden" })
    | (OrganizationScope & { readonly access: "server" })
  )) {
  const enabled = access !== "forbidden" && access !== "pending";
  const source = {
    kind: "organization",
    organizationId: props.organizationId,
    competitionId: props.competitionId,
  } as const;
  const action = props.search.filter === "action";
  const history = useActivityFeedState(source, false, enabled && !action);
  const pending = useActivityFeedState(source, true, enabled);
  const now = new Date();
  useExpiryRefresh(now, [
    ...(pending.status === "success" ? pending.activities : []),
    ...(!action && history.status === "success" ? history.activities : []),
  ]);
  if (!enabled)
    return (
      <CompetitionActivityPageView
        {...props}
        now={now}
        feed={{ status: access }}
        pending={{ status: access }}
      />
    );
  return (
    <CompetitionActivityPageView
      {...props}
      now={now}
      feed={action ? pending : history}
      pending={pending}
    />
  );
}

export function CompetitionActivityPageView({
  organizationId,
  competitionId,
  organization,
  name,
  search,
  onChange,
  feed,
  pending,
  now,
}: PageProps &
  (CompetitionScope | OrganizationScope) & {
    readonly feed: ActivityFeedState;
    readonly pending: ActivityFeedState;
    readonly now: Date;
  }) {
  const { t } = useI18n();
  const allTab = useRef<HTMLButtonElement>(null);
  const pendingTab = useRef<HTMLButtonElement>(null);
  const filter = search.filter ?? "all";
  const oldest = search.order === "oldest";
  const denied = feed.status === "forbidden" || pending.status === "forbidden";
  const changeFilter = (next: (typeof filters)[number]) =>
    onChange({ ...search, filter: next === "all" ? undefined : next });
  const inScope = (state: ActivityFeedState) =>
    state.status === "success"
      ? state.activities.filter(
          (row) =>
            row.organizationId === organizationId &&
            (!competitionId || row.competitionId === competitionId),
        )
      : [];
  const events = inScope(feed);
  // Pending has its own cursor. History can also contain actions past that cursor.
  const partial = pending.status === "success" && pending.hasMore;
  const actionable = inScope(pending).filter((row) => isActionable(row, now));
  if (filter !== "action" && (partial || pending.status === "error")) {
    const known = new Set(actionable.map((row) => row.id));
    for (const event of events) {
      if (!known.has(event.id) && isActionable(event, now)) actionable.push(event);
    }
  }
  const count = actionable.length;
  const matches = (entry: (typeof events)[number]) =>
    matchesOrganizationActivityFilter(entry, filter, now);
  const tasks = actionable.filter(matches);
  const featureTasks = !organization || filter === "all";
  const history = events.filter(
    (row) => matches(row) && (!featureTasks || !isActionable(row, now)),
  );
  if (oldest) {
    tasks.reverse();
    history.reverse();
  }
  const showAll = filter === "action";
  const more = !showAll && (tasks.length > 3 || partial);
  const title = organization
    ? name
    : (name ?? events.find((row) => row.subject.competitionName)?.subject.competitionName);
  const interrupted = useConnectionInterrupted();
  const loading = feed.status === "pending" || pending.status === "pending";
  const showPending = () => {
    changeFilter("action");
    pendingTab.current?.focus();
  };
  const body = () => {
    if (feed.status === "forbidden") return null;
    const loadedFeed = feed.status === "success" ? feed : undefined;
    const showHero = featureTasks && tasks.length > 0;
    const filtered = filter !== "all" || !!(organization && competitionId);
    const noRows = !loading && !showHero && !history.length;
    const pendingRetry = showAll
      ? undefined
      : pending.status === "success"
        ? (pending.retryRefresh ?? pending.retry)
        : pending.status === "error"
          ? pending.retry
          : undefined;
    return (
      <div {...applyStyles(styles.content)}>
        {loading && !interrupted ? (
          <LoadingIndicator label={t("activity.competition.loading")} />
        ) : null}
        {!interrupted && featureTasks && pending.status === "pending" && !showAll ? (
          <Skeleton className={styles.placeholder} />
        ) : null}
        {pendingRetry ? (
          <RetryAlert
            t={t}
            retry={pendingRetry}
            variant="warning"
            message={t("activity.competition.pendingError")}
          />
        ) : null}
        {oldest && (loadedFeed?.hasMore || partial) ? (
          <Caption>{t("activity.competition.loaded")}</Caption>
        ) : null}
        {organization && showHero ? (
          <div {...applyStyles(styles.between, styles.priorityHeader)}>
            <h2 {...applyStyles(typography.title, styles.title, styles.sectionHeading)}>
              {t("activity.org.attention")}
            </h2>
            <Button
              dense
              type="button"
              variant="link"
              className={[typography.caption, styles.seePending]}
              onClick={showPending}
            >
              {t("activity.competition.open")}
            </Button>
          </div>
        ) : null}
        {showHero ? (
          <CompetitionActivityPriorities
            key={competitionId ?? filter}
            entries={showAll ? tasks : tasks.slice(0, 3)}
            name={organization ? undefined : (title ?? undefined)}
            organization={!!organization}
            more={more}
            now={now}
            onShowAll={showPending}
          />
        ) : null}
        {!interrupted && feed.status === "pending" ? <TimelineSkeleton /> : null}
        {loadedFeed && history.length ? (
          organization ? (
            <OrganizationActivityHistory
              key={competitionId}
              controls={organization}
              activities={history}
              now={now}
              hasMore={loadedFeed.hasMore}
              showTitle={showHero}
            />
          ) : (
            <ActivityTimeline competition activities={history} now={now} />
          )
        ) : null}
        {loadedFeed && noRows && !pendingRetry && !loadedFeed.retry && !loadedFeed.retryRefresh ? (
          loadedFeed.hasMore ? (
            <Caption>{t("activity.filter.noLoaded")}</Caption>
          ) : (
            <EmptyState visual={filtered ? "filtered" : PulseIcon}>
              <EmptyStateCopy>
                <EmptyStateTitle>
                  {t(
                    showAll
                      ? "activity.org.filter.emptyAction"
                      : !filtered
                        ? "activity.page.empty.title"
                        : "activity.filter.empty",
                  )}
                </EmptyStateTitle>
                {showAll || !filtered ? (
                  <EmptyStateDescription>
                    {t(
                      showAll
                        ? "activity.org.filter.emptyActionDescription"
                        : organization
                          ? "activity.page.empty.description"
                          : "activity.competition.empty",
                    )}
                  </EmptyStateDescription>
                ) : null}
              </EmptyStateCopy>
              {filtered ? (
                <EmptyStateActions>
                  <Button
                    dense
                    variant="outline"
                    onClick={() => {
                      if (filter === "all" && organization) organization.onSelect(undefined);
                      else changeFilter("all");
                      allTab.current?.focus();
                    }}
                  >
                    {t("activity.recent.viewAll")}
                  </Button>
                </EmptyStateActions>
              ) : null}
            </EmptyState>
          )
        ) : null}
        {loadedFeed?.retry ? (
          <RetryAlert
            t={t}
            retry={loadedFeed.retry}
            variant="warning"
            message={t("activity.error")}
          />
        ) : loadedFeed &&
          !loadedFeed.retryRefresh &&
          (loadedFeed.hasMore || (loadedFeed.hasLoadedMore && !noRows)) ? (
          <LoadMore
            subtle
            label={t("activity.page.loadMore")}
            loadingLabel={t("activity.page.loadingMore")}
            summary={t("pagination.events", { count: events.length })}
            loading={loadedFeed.loadingMore}
            finished={!loadedFeed.hasMore}
            onLoad={loadedFeed.loadMore}
          />
        ) : null}
      </div>
    );
  };
  return (
    <main {...applyStyles(styles.main)}>
      <header {...applyStyles(styles.between)}>
        <div>
          <PageHeaderTitle>{t("activity.page.title")}</PageHeaderTitle>
          {title && !denied ? <Caption as="p">{title}</Caption> : null}
        </div>
        {!denied && organization ? (
          <ActivityCompetitionSelect controls={organization} selected={competitionId} />
        ) : !denied && (tasks.length > 1 || history.length > 1) ? (
          <Button
            dense
            type="button"
            variant="ghost"
            className={[typography.caption, styles.order]}
            onClick={() => onChange({ ...search, order: oldest ? undefined : "oldest" })}
          >
            <ArrowsDownUpIcon aria-hidden size={16} />
            {t(oldest ? "activity.competition.oldest" : "activity.competition.newest")}
          </Button>
        ) : null}
      </header>
      <InlineConnection
        read={denied ? undefined : activityConnectionRead(feed, t("activity.error"))}
      />
      {denied ? (
        <AccessDeniedState
          title={t("activity.page.forbidden.title")}
          description={t(
            organization ? "activity.page.forbidden.description" : "activity.competition.forbidden",
          )}
          exit={
            organization || !competitionId
              ? {
                  label: t("common.backToOrganization"),
                  link: <Link to="/orgs/$orgId" params={{ orgId: organizationId }} />,
                }
              : {
                  label: t("common.backToCompetition"),
                  link: (
                    <Link
                      to="/orgs/$orgId/competitions/$competitionId"
                      params={{ orgId: organizationId, competitionId }}
                    />
                  ),
                }
          }
        />
      ) : (
        <Tabs
          variant="pills"
          value={filter}
          onValueChange={(value) => {
            const next = filters.find((f) => f === value);
            if (next) changeFilter(next);
          }}
        >
          <TabsList moreLabel={t("common.more")} aria-label={t("activity.filter.label")}>
            {filters.map((f) => (
              <TabsTrigger
                key={f}
                ref={f === "all" ? allTab : f === "action" ? pendingTab : undefined}
                value={f}
              >
                {t(f === "action" ? "activity.filter.pending" : `activity.org.filter.${f}`)}
                {f === "action" && count > 0 ? (
                  <TabsCount>
                    {count}
                    {partial ? "+" : ""}
                  </TabsCount>
                ) : null}
              </TabsTrigger>
            ))}
          </TabsList>
          {filters.map((f) => (
            <TabsContent key={f} value={f} className={styles.panel}>
              {filter === f ? body() : null}
            </TabsContent>
          ))}
        </Tabs>
      )}
    </main>
  );
}
