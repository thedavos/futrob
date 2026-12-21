"use client";

import { LoadMore } from "@/shared/presentation/pagination/load-more.tsx";
import { SoccerBallIcon, SortDescendingIcon, SortAscendingIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import {
  usePlayerMatchContext,
  MATCH_BATCH_SIZE,
  useMatchWindow,
} from "./player-matches-context.ts";
import { matchesInPeriod } from "./player-matches-search.ts";
import { parseCalendarDate } from "./player-profile/player-statistics-period.ts";
import type { ReactNode } from "react";
import type { PlayerRecentProviderMatchDto } from "@futrob/api-contracts";
import {
  Button,
  Caption,
  ChoiceGroup,
  ChoiceGroupItem,
  EmptyState,
  type EmptyStateProps,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  LoadingIndicator,
  motion,
  applyStyles,
} from "@futrob/ui";
import { listTypography, styles } from "./player-matches-list.styles.ts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import {
  dayHeading,
  EMPTY_DESCRIPTION_KEYS,
  EMPTY_TITLE_KEYS,
  HISTORY_LABEL_KEYS,
  MATCH_SORT_KEYS,
  VIEW_FILTER_KEYS,
} from "./player-match-copy.ts";
import { ViewRecord } from "./player-match-record.tsx";
import { ProviderMatchRow } from "./player-match-row.tsx";
import {
  calendarDayKind,
  groupMatchesByDay,
  isMatchSortOrder,
  isPlayerMatchesView,
  MATCH_SORT_ORDERS,
  matchesForView,
  PLAYER_MATCHES_VIEWS,
  showsMatchTypeBadge,
  sortMatchesByOccurredAt,
  summarizeMatchRecord,
  type MatchDayGroup,
  type MatchSortOrder,
  type PlayerMatchesView,
} from "./player-match-view.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";

export type SectionStatus = "pending" | "error" | "ready";

export function ReadyMatches({
  activeView,
  dateTimeFormat,
  dayDateFormat,
  matches,
  now,
  numberFormat,
  onSortChange,
  onViewChange,
  sortOrder,
  t,
}: {
  readonly activeView: PlayerMatchesView;
  readonly dateTimeFormat: Intl.DateTimeFormat;
  readonly dayDateFormat: Intl.DateTimeFormat;
  readonly matches: readonly PlayerRecentProviderMatchDto[];
  readonly now: Date;
  readonly numberFormat: Intl.NumberFormat;
  readonly onSortChange: (order: MatchSortOrder) => void;
  readonly onViewChange: (view: PlayerMatchesView) => void;
  readonly sortOrder: MatchSortOrder;
  readonly t: Translator;
}) {
  const context = usePlayerMatchContext();
  const { club, from, to } = context;
  const periodMatches = matchesInPeriod(matches, context);
  const visibleMatches = sortMatchesByOccurredAt(
    matchesForView(periodMatches, activeView),
    sortOrder,
  );
  const start = from && parseCalendarDate(from);
  const end = to && parseCalendarDate(to);
  const range = start && end ? dayDateFormat.formatRange(start, end) : null;
  const record = summarizeMatchRecord(visibleMatches);
  const { limit, showMore } = useMatchWindow(
    JSON.stringify([club, from, to, activeView, sortOrder]),
  );
  const shown = Math.min(limit, visibleMatches.length);
  const groups = groupMatchesByDay(visibleMatches.slice(0, shown));

  return (
    <div {...applyStyles(styles.stack)}>
      {range ? (
        <div {...applyStyles(styles.period)}>
          <div {...applyStyles(styles.periodInfo)}>
            <strong>{range}</strong>
            <Caption>
              {t("player.matches.period.sample", {
                total: visibleMatches.length,
                played: record.contributions.playedAppearances,
              })}
            </Caption>
          </div>
          <Button
            variant="outline"
            role="link"
            render={
              <Link to="/player/matches" search={{ club, sort: sortOrder, view: activeView }} />
            }
          >
            {t("player.matches.period.clear")}
          </Button>
        </div>
      ) : null}
      <MatchesToolbar
        activeView={activeView}
        onSortChange={onSortChange}
        onViewChange={onViewChange}
        resultCount={visibleMatches.length}
        playedCount={range ? undefined : record.contributions.playedAppearances}
        sortOrder={sortOrder}
        t={t}
      />
      {visibleMatches.length > 0 ? (
        <ViewRecord matches={visibleMatches} numberFormat={numberFormat} record={record} />
      ) : null}
      <MatchDayLists
        filtered={!!range || activeView !== "all"}
        dateTimeFormat={dateTimeFormat}
        dayDateFormat={dayDateFormat}
        emptyDescription={
          range ? t("player.matches.period.empty") : t(EMPTY_DESCRIPTION_KEYS[activeView])
        }
        emptyTitle={range ? t("player.matches.period.emptyTitle") : t(EMPTY_TITLE_KEYS[activeView])}
        groups={groups}
        historyLabel={t(HISTORY_LABEL_KEYS[activeView])}
        now={now}
        numberFormat={numberFormat}
        sortOrder={sortOrder}
        showMatchType={showsMatchTypeBadge(activeView)}
        t={t}
        view={activeView}
      />
      {visibleMatches.length > MATCH_BATCH_SIZE ? (
        <LoadMore
          label={t("player.matches.loadMore")}
          summary={t("pagination.matches", { count: shown, total: visibleMatches.length })}
          progress={{ value: shown, total: visibleMatches.length }}
          finished={shown === visibleMatches.length}
          onLoad={showMore}
        />
      ) : null}
    </div>
  );
}

export function MatchDayLists({
  dateTimeFormat,
  dayDateFormat,
  emptyDescription,
  filtered,
  emptyTitle,
  groups,
  historyLabel,
  now,
  numberFormat,
  sortOrder,
  showMatchType,
  t,
  view,
}: {
  readonly dateTimeFormat: Intl.DateTimeFormat;
  readonly dayDateFormat: Intl.DateTimeFormat;
  readonly emptyDescription: string;
  readonly filtered: boolean;
  readonly emptyTitle: string;
  readonly groups: readonly MatchDayGroup[];
  readonly historyLabel: string;
  readonly now: Date;
  readonly numberFormat: Intl.NumberFormat;
  readonly sortOrder: MatchSortOrder;
  readonly showMatchType: boolean;
  readonly t: Translator;
  readonly view: PlayerMatchesView;
}) {
  if (groups.length === 0) {
    return (
      <MatchesEmpty
        visual={filtered ? "filtered" : SoccerBallIcon}
        description={emptyDescription}
        title={emptyTitle}
      />
    );
  }

  return (
    <div aria-label={historyLabel} role="region" {...applyStyles(styles.stack, motion.reveal)}>
      {groups.map((group) => {
        const kind = calendarDayKind(group.occurredAt, now);
        const heading = dayHeading(kind, group.occurredAt, dayDateFormat, t);
        return (
          <section key={group.dayKey} {...applyStyles(styles.day)}>
            <h2 {...applyStyles(listTypography.label, styles.dayHeading)}>
              <time dateTime={group.dayKey}>{heading}</time>
            </h2>
            <ol {...applyStyles(styles.dayList)}>
              {group.matches.map((item) => (
                <ProviderMatchRow
                  dateTimeFormat={dateTimeFormat}
                  item={item}
                  key={`${item.match.provider.key}:${item.match.provider.externalMatchId}`}
                  numberFormat={numberFormat}
                  sortOrder={sortOrder}
                  showMatchType={showMatchType}
                  t={t}
                  view={view}
                />
              ))}
            </ol>
          </section>
        );
      })}
    </div>
  );
}

export function MatchesToolbar({
  activeView,
  onSortChange,
  onViewChange,
  resultCount,
  playedCount,
  sortOrder,
  t,
}: {
  readonly activeView: PlayerMatchesView;
  readonly onSortChange: (order: MatchSortOrder) => void;
  readonly onViewChange: (view: PlayerMatchesView) => void;
  readonly resultCount?: number;
  readonly playedCount?: number;
  readonly sortOrder: MatchSortOrder;
  readonly t: Translator;
}) {
  const SortIcon = sortOrder === "newest" ? SortDescendingIcon : SortAscendingIcon;
  return (
    <div {...applyStyles(styles.toolbar)}>
      <div {...applyStyles(styles.toolbarContent)}>
        <ChoiceGroup<PlayerMatchesView>
          aria-label={t("player.matches.view.label")}
          className={styles.views}
          onValueChange={(value) => {
            if (isPlayerMatchesView(value)) onViewChange(value);
          }}
          value={activeView}
        >
          {PLAYER_MATCHES_VIEWS.map((view) => (
            <ChoiceGroupItem appearance="pill" className={styles.viewPill} key={view} value={view}>
              {t(VIEW_FILTER_KEYS[view])}
            </ChoiceGroupItem>
          ))}
        </ChoiceGroup>
        <div {...applyStyles(styles.toolbarEnd)}>
          {resultCount === undefined ? null : (
            <p role="status" {...applyStyles(listTypography.caption, styles.count)}>
              <span>{t("player.matches.results.count", { count: resultCount })}</span>
              {playedCount !== undefined && resultCount > 0 ? (
                <> · {t("player.matches.playedCount", { count: playedCount })}</>
              ) : null}
            </p>
          )}
          <Select
            itemToStringLabel={(value) =>
              isMatchSortOrder(value) ? t(MATCH_SORT_KEYS[value]) : ""
            }
            items={MATCH_SORT_ORDERS.map((order) => ({
              label: t(MATCH_SORT_KEYS[order]),
              value: order,
            }))}
            onValueChange={(value) => {
              if (isMatchSortOrder(value)) onSortChange(value);
            }}
            value={sortOrder}
          >
            <SelectTrigger
              aria-label={t("player.matches.sort.label")}
              className={[listTypography.caption, styles.sortTrigger]}
            >
              <SortIcon size={16} aria-hidden {...applyStyles(styles.sortIcon)} />
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              {MATCH_SORT_ORDERS.map((order) => (
                <SelectItem key={order} value={order}>
                  {t(MATCH_SORT_KEYS[order])}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  );
}

export function MatchesEmpty({
  actions,
  description,
  fill = false,
  visual,
  title,
}: {
  readonly actions?: ReactNode;
  readonly description: string;
  readonly fill?: boolean;
  readonly visual: NonNullable<EmptyStateProps["visual"]>;
  readonly title: string;
}) {
  return (
    <EmptyState visual={visual} fill={fill}>
      <EmptyStateCopy>
        <EmptyStateTitle>{title}</EmptyStateTitle>
        <EmptyStateDescription>{description}</EmptyStateDescription>
      </EmptyStateCopy>
      {actions ? <EmptyStateActions>{actions}</EmptyStateActions> : null}
    </EmptyState>
  );
}

export function MatchesLoading({ label }: { readonly label: string }) {
  return (
    <div {...applyStyles(styles.day)}>
      <LoadingIndicator label={label} />
      <div aria-hidden="true" {...applyStyles(styles.stack)}>
        {[0, 1].map((row) => (
          <div key={row} {...applyStyles(styles.fixture)}>
            <Skeleton className={styles.outcome} />
            <Skeleton className={styles.time} />
            <div {...applyStyles(styles.team)}>
              <Skeleton className={styles.club} />
              <Skeleton className={styles.crest} />
            </div>
            <Skeleton className={styles.score} />
            <div {...applyStyles(styles.team, styles.away)}>
              <Skeleton className={styles.club} />
              <Skeleton className={styles.crest} />
            </div>
            <Skeleton className={styles.rating} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function SectionError({
  message,
  onRetry,
  t,
}: {
  readonly message: string;
  readonly onRetry: () => void;
  readonly t: Translator;
}) {
  return <RetryAlert message={message} retry={onRetry} t={t} />;
}

export function sectionStatus(query: {
  readonly isPending: boolean;
  readonly isError: boolean;
}): SectionStatus {
  if (query.isPending) return "pending";
  if (query.isError) return "error";
  return "ready";
}
