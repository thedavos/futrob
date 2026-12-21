"use client";

import { Link } from "@tanstack/react-router";
import { LockSimpleIcon, PlusIcon, UsersThreeIcon, WarningCircleIcon } from "@phosphor-icons/react";
import {
  applyStyles,
  Button,
  LoadingIndicator,
  EmptyState,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateFooter,
  EmptyStateIcon,
  EmptyStateTitle,
  Skeleton,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { pageStyles } from "./organization-teams.styles.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";

export function OrganizationTeamsForbidden({
  organizationId,
}: {
  readonly organizationId: string;
}) {
  const { t } = useI18n();
  return (
    <EmptyState>
      <EmptyStateIcon>
        <span {...applyStyles(pageStyles.emptyIconIsland)}>
          <LockSimpleIcon aria-hidden="true" {...applyStyles(pageStyles.emptyIconGlyph)} />
        </span>
      </EmptyStateIcon>
      <EmptyStateCopy>
        <EmptyStateTitle>{t("org.teams.forbidden.title")}</EmptyStateTitle>
        <EmptyStateDescription>{t("org.teams.forbidden.description")}</EmptyStateDescription>
      </EmptyStateCopy>
      <EmptyStateActions>
        <Button
          render={<Link params={{ orgId: organizationId }} to="/orgs/$orgId" />}
          variant="outline"
        >
          {t("org.teams.forbidden.cta")}
        </Button>
      </EmptyStateActions>
    </EmptyState>
  );
}

function DirectoryRowsSkeleton({ count }: { readonly count: number }) {
  return (
    <div aria-hidden="true">
      <Skeleton {...applyStyles(pageStyles.loadingTitle)} />
      {Array.from({ length: count }, (_, row) => (
        <div key={row} {...applyStyles(pageStyles.loadingRow)}>
          <Skeleton {...applyStyles(pageStyles.loadingAvatar)} />
          <Skeleton {...applyStyles(pageStyles.loadingText)} />
          <Skeleton {...applyStyles(pageStyles.loadingBadge)} />
        </div>
      ))}
    </div>
  );
}

export function OrganizationTeamsLoading() {
  const { t } = useI18n();
  return (
    <>
      <LoadingIndicator label={t("org.teams.loading")} />
      <div aria-busy="true">
        <div {...applyStyles(pageStyles.toolbar)}>
          <Skeleton {...applyStyles(pageStyles.search, pageStyles.loadingControl)} />
          <Skeleton {...applyStyles(pageStyles.loadingControl)} />
          <Skeleton {...applyStyles(pageStyles.loadingControl)} />
        </div>
        <DirectoryRowsSkeleton count={5} />
      </div>
    </>
  );
}

export function OrganizationTeamsFilterLoading() {
  const { t } = useI18n();
  return (
    <div aria-busy="true" {...applyStyles(pageStyles.loadingRows)}>
      <LoadingIndicator label={t("org.teams.filterLoading")} />
      <DirectoryRowsSkeleton count={3} />
    </div>
  );
}

export function OrganizationTeamsFilterUnavailable({
  kind,
  onClear,
  onRetry,
}: {
  readonly kind: "error" | "forbidden";
  readonly onClear: () => void;
  readonly onRetry?: () => void;
}) {
  const { t } = useI18n();
  const isError = kind === "error";
  return (
    <div {...applyStyles(pageStyles.noMatches)}>
      <EmptyState>
        <EmptyStateIcon>
          <span {...applyStyles(pageStyles.emptyIconIsland)}>
            {isError ? (
              <WarningCircleIcon aria-hidden="true" {...applyStyles(pageStyles.emptyIconGlyph)} />
            ) : (
              <LockSimpleIcon aria-hidden="true" {...applyStyles(pageStyles.emptyIconGlyph)} />
            )}
          </span>
        </EmptyStateIcon>
        <EmptyStateCopy>
          <EmptyStateTitle>
            {t(isError ? "org.teams.filterError.title" : "org.teams.filterForbidden.title")}
          </EmptyStateTitle>
          <EmptyStateDescription>
            {t(
              isError
                ? "org.teams.filterError.description"
                : "org.teams.filterForbidden.description",
            )}
          </EmptyStateDescription>
        </EmptyStateCopy>
        <EmptyStateActions>
          {isError && onRetry ? (
            <Button onClick={onRetry} type="button" variant="outline">
              {t("common.retry")}
            </Button>
          ) : null}
          <Button onClick={onClear} type="button" variant="outline">
            {t("org.teams.noMatches.clearFilters")}
          </Button>
        </EmptyStateActions>
      </EmptyState>
    </div>
  );
}

export function OrganizationTeamsError({ onRetry }: { readonly onRetry: () => void }) {
  const { t } = useI18n();
  return <RetryAlert message={t("org.teams.error")} retry={onRetry} t={t} />;
}

export function OrganizationTeamsEmpty({
  organizationId,
  showCreateCompetition,
}: {
  readonly organizationId: string;
  readonly showCreateCompetition: boolean;
}) {
  const { t } = useI18n();
  return (
    <EmptyState visual={UsersThreeIcon} fill>
      <EmptyStateCopy>
        <EmptyStateTitle>{t("org.teams.empty.title")}</EmptyStateTitle>
        <EmptyStateDescription>{t("org.teams.empty.description")}</EmptyStateDescription>
      </EmptyStateCopy>
      <EmptyStateActions>
        {showCreateCompetition ? (
          <Button
            dense
            render={<Link params={{ orgId: organizationId }} to="/orgs/$orgId/competitions/new" />}
          >
            <PlusIcon aria-hidden="true" />
            {t("org.home.createCompetition")}
          </Button>
        ) : null}
        <Button
          dense
          render={<Link params={{ orgId: organizationId }} to="/orgs/$orgId/competitions" />}
          variant={showCreateCompetition ? "outline" : "default"}
        >
          {t("org.teams.empty.cta")}
        </Button>
      </EmptyStateActions>
      <EmptyStateFooter>{t("org.teams.empty.hint")}</EmptyStateFooter>
    </EmptyState>
  );
}

export function OrganizationTeamsNoMatches({
  query,
  hasFacetFilter,
  onClear,
}: {
  readonly query: string;
  readonly hasFacetFilter: boolean;
  readonly onClear: () => void;
}) {
  const { t } = useI18n();
  const trimmed = query.trim();
  return (
    <div {...applyStyles(pageStyles.noMatches)}>
      <EmptyState visual="filtered">
        <EmptyStateCopy>
          <EmptyStateTitle>{t("org.teams.noMatches.title")}</EmptyStateTitle>
          <EmptyStateDescription>
            {trimmed.length > 0
              ? t("org.teams.noMatches.description", { query: trimmed })
              : t("org.teams.noMatches.descriptionFilters")}
          </EmptyStateDescription>
        </EmptyStateCopy>
        <EmptyStateActions>
          <Button dense onClick={onClear} type="button" variant="outline">
            {hasFacetFilter
              ? t("org.teams.noMatches.clearFilters")
              : t("org.teams.noMatches.clear")}
          </Button>
        </EmptyStateActions>
      </EmptyState>
    </div>
  );
}
