import { ClipboardTextIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import {
  Button,
  EmptyState,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateIcon,
  EmptyStateTitle,
} from "@futrob/ui";
import accessUrl from "@/assets/illustration-permissions.webp";
import { AccessDeniedState } from "@/shared/presentation/access-denied-state.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import type { AuditFilters } from "./audit-filters.tsx";
import type { AuditPageState } from "./audit-page.tsx";

export function AuditFeedback({
  state,
  organizationId,
  competitionId,
  filters,
  onFilter,
}: {
  readonly state: AuditPageState;
  readonly organizationId: string;
  readonly competitionId?: string;
  readonly filters: AuditFilters;
  readonly onFilter: (filters: AuditFilters) => void;
}) {
  const { t } = useI18n();
  return (
    <>
      {" "}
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
    </>
  );
}

export function AuditEmpty({
  filtered,
  onClear,
}: {
  readonly filtered: boolean;
  readonly onClear: () => void;
}) {
  const { t } = useI18n();
  return (
    <EmptyState visual={filtered ? "filtered" : ClipboardTextIcon}>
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
          <Button dense onClick={onClear} type="button" variant="outline">
            {t("filters.clear")}
          </Button>
        </EmptyStateActions>
      ) : null}
    </EmptyState>
  );
}
