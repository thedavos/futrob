"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type {
  ListOrganizationAuditResponse,
  OrganizationAuditEntryDto,
} from "@futrob/api-contracts";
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
  previousToFirst = false,
}: Scope & {
  readonly state: AuditPageState;
  readonly filters: AuditFilters;
  readonly actorOptions?: readonly AuditFilterOption[];
  readonly competitionOptions?: readonly AuditFilterOption[];
  readonly onFilter: (filters: AuditFilters) => void;
  readonly onNext: (cursor: string) => void;
  readonly onPrevious: () => void;
  readonly canPrevious: boolean;
  /** Earlier pages were dropped from the history, so going back lands on page one. */
  readonly previousToFirst?: boolean;
}) {
  const { t } = useI18n();
  const [selectedEntry, setSelectedEntry] = useState<OrganizationAuditEntryDto | null>(null);
  const filtered = hasAuditFilters(filters, competitionId);
  const entries = state.kind === "ready" ? state.data.entries : [];
  const loading = state.kind === "loading";
  const activeDetail =
    selectedEntry && entries.some((entry) => entry.id === selectedEntry.id) ? selectedEntry : null;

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
              <AuditTable
                entries={entries}
                onSelect={setSelectedEntry}
                selectedId={activeDetail?.id}
              />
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
              <Caption>{t("audit.order")}</Caption>
              <div {...applyStyles(styles.paginationActions)}>
                <Button dense onClick={onPrevious} disabled={!canPrevious} variant="outline">
                  {t(previousToFirst ? "audit.firstPage" : "audit.previous")}
                </Button>
                <Button
                  dense
                  onClick={() => {
                    if (state.data.nextCursor) onNext(state.data.nextCursor);
                  }}
                  disabled={!state.data.nextCursor}
                  variant="outline"
                >
                  {t("audit.next")}
                </Button>
              </div>
            </div>
            <AuditDetailSheet
              activeActorFilter={filters.actorId}
              entry={activeDetail}
              onClose={() => setSelectedEntry(null)}
              onFilterByActor={(actorId) => onFilter({ ...filters, actorId })}
            />
          </>
        ) : null}
      </div>
    </PageScaffold>
  );
}
