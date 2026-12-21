"use client";

import { PageNavigation } from "@/shared/presentation/pagination/page-navigation.tsx";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import type { ListOrganizationAuditResponse } from "@futrob/api-contracts";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import { applyStyles } from "@futrob/ui";
import { AuditFeedback, AuditEmpty } from "./audit-states.tsx";
import { useOrganizationCompetitionsQuery } from "@/modules/competitions/presentation/competition-queries.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";

import { useCan } from "@/shared/presentation/permissions/use-can.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { useOrganizationMembersQuery } from "../organization-queries.ts";
import { AuditDetailSheet } from "./audit-detail-sheet.tsx";
import {
  AuditFilterForm,
  hasAuditFilters,
  type AuditFilterOption,
  type AuditFilters,
} from "./audit-filters.tsx";
import { AuditFrame, AuditLoading } from "./audit-frame.tsx";
import {
  auditCursors,
  auditFiltersFromSearch,
  auditPreviousSkipsPages,
  auditSearchAtPage,
  auditSearchFromFilters,
  type AuditSearch,
} from "./audit-search.ts";
import {
  isAuditCursorRefused,
  isAuditForbidden,
  isAuditRefusal,
  useOrganizationAuditQuery,
} from "./audit-queries.ts";
import {
  auditResourceKey,
  groupAuditEntries,
  groupAuditScopes,
  auditScopeKey,
} from "./competition-audit-model.ts";
import { AuditResources, AuditTimeline } from "./competition-audit.tsx";
import { AuditScopes } from "./audit-scopes.tsx";
import { styles } from "./audit.styles.ts";

export type AuditPageState =
  | { readonly kind: "loading" }
  | { readonly kind: "denied" }
  | { readonly kind: "competitionDenied" }
  | { readonly kind: "error"; readonly retry: () => void }
  /** The URL names a page the API no longer accepts; Retry would ask for it again. */
  | { readonly kind: "pageExpired"; readonly firstPage: () => void }
  | {
      readonly kind: "ready";
      readonly data: ListOrganizationAuditResponse;
      readonly updating?: boolean;
      readonly refreshError?: () => void;
    };

type AuditPresentation = {
  readonly name?: string;
  readonly grouped: boolean;
  readonly onGroupChange: (grouped: boolean) => void;
};

type Scope = { readonly organizationId: string; readonly competitionId?: string };

/** Filters reset scroll-free in place; a new page starts at the top. */
export type AuditSearchChange = "filters" | "page";

export function AuditPageRoute({
  search,
  onSearchChange,
  presentation,
  ...scope
}: Scope & {
  readonly presentation: AuditPresentation;
  /** Validated by the route (`auditSearchSchema`); the URL is the only filter state. */
  readonly search: AuditSearch;
  readonly onSearchChange: (next: AuditSearch, change: AuditSearchChange) => void;
}) {
  const filters = auditFiltersFromSearch(search);
  const cursors = auditCursors(search);
  const queryClient = useQueryClient();
  const access = useCan(scope, ORGANIZATION_PERMISSION.auditTrailRead);
  const membershipsAccess = useCan(
    { organizationId: scope.organizationId },
    ORGANIZATION_PERMISSION.membershipsRead,
  );
  const query = useOrganizationAuditQuery(
    scope.organizationId,
    {
      ...filters,
      competitionId: scope.competitionId ?? filters.competitionId,
      cursor: cursors.at(-1),
      limit: 25,
    },
    access.allowed,
  );
  const membersQuery = useOrganizationMembersQuery(
    scope.organizationId,
    access.allowed && membershipsAccess.allowed,
  );
  const competitionsQuery = useOrganizationCompetitionsQuery(
    access.allowed && !scope.competitionId ? scope.organizationId : "",
  );

  const actorOptions: readonly AuditFilterOption[] =
    membershipsAccess.allowed && membersQuery.data?.kind === "data"
      ? membersQuery.data.members.map((member) => ({
          id: member.actorId,
          label: member.displayName ?? member.email ?? member.actorId,
        }))
      : [];

  const competitionOptions: readonly AuditFilterOption[] = competitionsQuery.data
    ? competitionsQuery.data.competitions.map((competition) => ({
        id: competition.id,
        label: competition.name,
      }))
    : [];

  const retryAccess = () =>
    void queryClient.invalidateQueries({ queryKey: queryKeys.authorization.all });
  const state: AuditPageState = access.loading
    ? { kind: "loading" }
    : access.unavailable
      ? { kind: "error", retry: retryAccess }
      : !access.allowed
        ? { kind: "denied" }
        : isAuditRefusal(query.error)
          ? !scope.competitionId && filters.competitionId && isAuditForbidden(query.error)
            ? { kind: "competitionDenied" }
            : { kind: "denied" }
          : query.data
            ? {
                kind: "ready",
                data: query.data,
                updating: query.isPlaceholderData,
                refreshError: query.isError ? () => void query.refetch() : undefined,
              }
            : query.isError && cursors.length > 0 && isAuditCursorRefused(query.error)
              ? {
                  kind: "pageExpired",
                  firstPage: () => onSearchChange(auditSearchAtPage(search, []), "page"),
                }
              : query.isError
                ? { kind: "error", retry: () => void query.refetch() }
                : { kind: "loading" };

  return (
    <AuditPageView
      {...scope}
      presentation={presentation}
      actorOptions={actorOptions}
      competitionOptions={competitionOptions}
      state={state}
      filters={filters}
      onFilter={(next) => onSearchChange(auditSearchFromFilters(next), "filters")}
      onNext={(cursor) => onSearchChange(auditSearchAtPage(search, [...cursors, cursor]), "page")}
      onPrevious={() => onSearchChange(auditSearchAtPage(search, cursors.slice(0, -1)), "page")}
      canPrevious={cursors.length > 0}
      // Once early pages were dropped from the URL the page number is no longer known.
      page={search.trimmed ? undefined : cursors.length + 1}
      previousToFirst={auditPreviousSkipsPages(search)}
    />
  );
}

export function AuditPageView({
  organizationId,
  competitionId,
  state,
  filters,
  actorOptions = [],
  competitionOptions = [],
  onFilter,
  onNext,
  onPrevious,
  canPrevious,
  page,
  previousToFirst = false,
  presentation,
  now = new Date(),
}: Scope & {
  readonly presentation: AuditPresentation;
  readonly state: AuditPageState;
  readonly filters: AuditFilters;
  readonly actorOptions?: readonly AuditFilterOption[];
  readonly competitionOptions?: readonly AuditFilterOption[];
  readonly onFilter: (filters: AuditFilters) => void;
  readonly onNext: (cursor: string) => void;
  readonly onPrevious: () => void;
  readonly canPrevious: boolean;
  /** One-based page shown, from the cursor history; unknown once early pages were dropped. */
  readonly page?: number;
  /** Earlier pages were dropped from the history, so going back lands on page one. */
  readonly previousToFirst?: boolean;
  /** The instant relative dates are read against. */
  readonly now?: Date;
}) {
  const { t } = useI18n();
  // The sheet follows an event ID, never a stale copy: a page or filter change that drops the
  // event closes it. `open` is separate so the content stays put while it animates closed.
  const [detail, setDetail] = useState<{ readonly id: string; readonly open: boolean } | null>(
    null,
  );
  const filtered = hasAuditFilters(filters, competitionId);
  const [expanded, setExpanded] = useState<string | null>();
  const { grouped } = presentation;
  const [collapsed, setCollapsed] = useState<readonly string[]>([]);
  const competitionNames = new Map(competitionOptions.map((option) => [option.id, option.label]));
  const scopeName = (entry: ListOrganizationAuditResponse["entries"][number]) =>
    entry.competitionId
      ? (competitionNames.get(entry.competitionId) ?? t("audit.detail.unnamedCompetition"))
      : t("audit.objectType.organization");
  const pageEntries = state.kind === "ready" ? state.data.entries : [];
  const groups = !grouped
    ? []
    : competitionId
      ? groupAuditEntries(pageEntries, auditResourceKey)
      : groupAuditScopes(pageEntries);
  const entries = grouped ? groups.flatMap((group) => group.events) : pageEntries;
  const loading = state.kind === "loading";
  const detailIndex = detail ? entries.findIndex((entry) => entry.id === detail.id) : -1;
  const detailEntry = detailIndex >= 0 ? entries[detailIndex]! : null;
  const showEntry = (index: number) => {
    const entry = entries[index]!;
    if (grouped && competitionId) setExpanded(auditResourceKey(entry));
    if (grouped && !competitionId)
      setCollapsed((keys) => keys.filter((key) => key !== auditScopeKey(entry)));
    setDetail({ id: entry.id, open: true });
  };
  const selectEntry = (entry: ListOrganizationAuditResponse["entries"][number]) =>
    setDetail({ id: entry.id, open: true });
  const competitionName = detailEntry?.competitionId
    ? competitionNames.get(detailEntry.competitionId)
    : undefined;

  const controls =
    state.kind !== "denied" ? (
      <AuditFilterForm
        actorOptions={actorOptions}
        competitionId={competitionId}
        competitionOptions={competitionOptions}
        entries={entries}
        filters={filters}
        onApply={onFilter}
      />
    ) : null;
  const content = (
    <div {...applyStyles(styles.body)}>
      {loading ? <AuditLoading /> : null}
      <AuditFeedback
        state={state}
        competitionId={competitionId}
        organizationId={organizationId}
        filters={filters}
        onFilter={onFilter}
      />
      {state.kind === "ready" ? (
        <>
          {state.refreshError ? (
            <RetryAlert
              message={t("audit.refreshError")}
              retry={state.refreshError}
              t={t}
              variant="warning"
            />
          ) : null}
          {entries.length ? (
            <section
              aria-label={t("audit.table.label")}
              aria-busy={state.updating || undefined}
              data-placeholder={state.updating ? "true" : undefined}
              {...applyStyles(state.updating && styles.dimmed)}
            >
              {grouped ? (
                competitionId ? (
                  <AuditResources
                    groups={groups}
                    expanded={expanded}
                    onExpand={setExpanded}
                    now={now}
                    onSelect={selectEntry}
                  />
                ) : (
                  <AuditScopes
                    groups={groups}
                    collapsed={collapsed}
                    scopeName={scopeName}
                    onToggle={(key) =>
                      setCollapsed((keys) =>
                        keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key],
                      )
                    }
                    now={now}
                    onSelect={selectEntry}
                  />
                )
              ) : (
                <AuditTimeline
                  entries={entries}
                  scopeName={competitionId ? undefined : scopeName}
                  now={now}
                  onSelect={selectEntry}
                />
              )}
            </section>
          ) : (
            <AuditEmpty filtered={filtered} onClear={() => onFilter({})} />
          )}
          <PageNavigation
            summary={
              entries.length > 0
                ? `${t("audit.showing", { count: entries.length })} · ${t(grouped && !competitionId ? "audit.view.scopeOrder" : "audit.order")}`
                : t("audit.order")
            }
            page={page}
            previousToFirst={previousToFirst}
            updating={state.updating}
            onPrevious={canPrevious ? onPrevious : undefined}
            onNext={
              state.data.nextCursor
                ? () => {
                    if (state.data.nextCursor) onNext(state.data.nextCursor);
                  }
                : undefined
            }
          />
          <AuditDetailSheet
            entries={entries}
            onSelect={showEntry}
            competitionName={competitionName}
            competitionScoped={Boolean(competitionId)}
            entry={detailEntry}
            filters={filters}
            now={now}
            onClose={() => setDetail((current) => current && { ...current, open: false })}
            onFilter={onFilter}
            onNext={
              detailIndex >= 0 && detailIndex < entries.length - 1
                ? () => showEntry(detailIndex + 1)
                : undefined
            }
            onPrevious={detailIndex > 0 ? () => showEntry(detailIndex - 1) : undefined}
            open={detail?.open === true}
            position={detailEntry ? { index: detailIndex + 1, total: entries.length } : null}
          />
        </>
      ) : null}
    </div>
  );
  return (
    <AuditFrame
      {...presentation}
      organizationId={competitionId ? undefined : organizationId}
      loading={loading}
      filters={controls}
      filtered={filtered}
    >
      {content}
    </AuditFrame>
  );
}
