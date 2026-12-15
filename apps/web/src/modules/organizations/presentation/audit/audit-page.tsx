"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ListOrganizationAuditResponse } from "@futrob/api-contracts";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import {
  applyStyles,
  Button,
  Caption,
  EmptyState,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateIcon,
  EmptyStateTitle,
} from "@futrob/ui";
import accessUrl from "@/assets/illustration-permissions.webp";
import rulesUrl from "@/assets/illustration-rules.webp";
import { useOrganizationCompetitionsQuery } from "@/modules/competitions/presentation/competition-queries.ts";
import { AccessDeniedState } from "@/shared/presentation/access-denied-state.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { PageScaffold } from "@/shared/presentation/page-scaffold.tsx";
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
import { AuditLoadingSkeleton } from "./audit-loading.tsx";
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
import { AuditTable } from "./audit-table.tsx";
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

type Scope = { readonly organizationId: string; readonly competitionId?: string };

/** Filters reset scroll-free in place; a new page starts at the top. */
export type AuditSearchChange = "filters" | "page";

export function AuditPageRoute({
  search,
  onSearchChange,
  ...scope
}: Scope & {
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
  now = new Date(),
}: Scope & {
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
  const entries = state.kind === "ready" ? state.data.entries : [];
  const loading = state.kind === "loading";
  const detailIndex = detail ? entries.findIndex((entry) => entry.id === detail.id) : -1;
  const detailEntry = detailIndex >= 0 ? entries[detailIndex]! : null;
  const showEntry = (index: number) => setDetail({ id: entries[index]!.id, open: true });
  const competitionName = detailEntry?.competitionId
    ? competitionOptions.find((option) => option.id === detailEntry.competitionId)?.label
    : undefined;

  return (
    <PageScaffold
      breadcrumb={
        // An actor without the audit permission gets the safe exit, not a trail into settings.
        competitionId || state.kind === "denied"
          ? undefined
          : [
              {
                label: t("pages.organization.settings.title"),
                link: <Link params={{ orgId: organizationId }} to="/orgs/$orgId/settings" />,
              },
              { label: t("pages.organization.audit.title") },
            ]
      }
      loading={loading ? t("audit.loading") : null}
      page={competitionId ? "competition.audit" : "organization.audit"}
      width="wide"
    >
      <div {...applyStyles(styles.body)}>
        {state.kind !== "denied" ? (
          <AuditFilterForm
            actorOptions={actorOptions}
            competitionId={competitionId}
            competitionOptions={competitionOptions}
            entries={entries}
            filters={filters}
            onApply={onFilter}
          />
        ) : null}
        {loading ? <AuditLoadingSkeleton /> : null}
        {state.kind === "error" ? (
          <RetryAlert message={t("audit.loadError")} retry={state.retry} t={t} />
        ) : null}
        {state.kind === "pageExpired" ? (
          <RetryAlert
            actionLabel={t("audit.firstPage")}
            message={t("audit.pageExpired.message")}
            retry={state.firstPage}
            t={t}
            variant="warning"
          />
        ) : null}
        {state.kind === "denied" ? (
          <AccessDeniedState
            description={t("audit.denied.description")}
            exit={
              competitionId
                ? {
                    label: t("audit.denied.backToCompetition"),
                    link: (
                      <Link
                        params={{ orgId: organizationId, competitionId }}
                        to="/orgs/$orgId/competitions/$competitionId"
                      />
                    ),
                  }
                : {
                    label: t("audit.denied.backToOrganization"),
                    link: <Link params={{ orgId: organizationId }} to="/orgs/$orgId" />,
                  }
            }
            title={t("audit.denied.title")}
          />
        ) : null}
        {state.kind === "competitionDenied" ? (
          <EmptyState>
            <EmptyStateIcon>
              <img alt="" data-outline="none" decoding="async" loading="lazy" src={accessUrl} />
            </EmptyStateIcon>
            <EmptyStateCopy>
              <EmptyStateTitle>{t("audit.competitionDenied.title")}</EmptyStateTitle>
              <EmptyStateDescription>
                {t("audit.competitionDenied.description")}
              </EmptyStateDescription>
            </EmptyStateCopy>
            <EmptyStateActions>
              <Button
                onClick={() => onFilter({ ...filters, competitionId: undefined })}
                type="button"
                variant="outline"
              >
                {t("audit.competitionDenied.showAll")}
              </Button>
            </EmptyStateActions>
          </EmptyState>
        ) : null}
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
              <div
                aria-busy={state.updating || undefined}
                data-placeholder={state.updating ? "true" : undefined}
                {...applyStyles(state.updating && styles.dimmed)}
              >
                <AuditTable
                  entries={entries}
                  now={now}
                  onSelect={(entry) => setDetail({ id: entry.id, open: true })}
                  selectedId={detail?.open ? detailEntry?.id : undefined}
                />
              </div>
            ) : (
              <EmptyState>
                <EmptyStateIcon>
                  <img alt="" data-outline="none" decoding="async" loading="lazy" src={rulesUrl} />
                </EmptyStateIcon>
                <EmptyStateCopy>
                  <EmptyStateTitle>
                    {t(filtered ? "audit.filteredEmpty.title" : "audit.empty.title")}
                  </EmptyStateTitle>
                  <EmptyStateDescription>
                    {t(filtered ? "audit.filteredEmpty.description" : "audit.empty.description")}
                  </EmptyStateDescription>
                </EmptyStateCopy>
                {filtered ? (
                  <EmptyStateActions>
                    <Button onClick={() => onFilter({})} type="button" variant="outline">
                      {t("filters.clear")}
                    </Button>
                  </EmptyStateActions>
                ) : null}
              </EmptyState>
            )}
            <div {...applyStyles(styles.pagination)}>
              <Caption>
                {entries.length > 0
                  ? `${
                      page === undefined
                        ? t("audit.showing", { count: entries.length })
                        : t("audit.showingPage", { count: entries.length, page })
                    } · ${t("audit.order")}`
                  : t("audit.order")}
              </Caption>
              <div {...applyStyles(styles.paginationActions)}>
                <Button
                  dense
                  onClick={onPrevious}
                  disabled={!canPrevious || Boolean(state.updating)}
                  variant="outline"
                >
                  {t(previousToFirst ? "audit.firstPage" : "audit.previous")}
                </Button>
                <Button
                  dense
                  onClick={() => {
                    if (state.data.nextCursor) onNext(state.data.nextCursor);
                  }}
                  disabled={!state.data.nextCursor || Boolean(state.updating)}
                  variant="outline"
                >
                  {t("audit.next")}
                </Button>
              </div>
            </div>
            <AuditDetailSheet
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
    </PageScaffold>
  );
}
