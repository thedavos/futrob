import { PageHeading } from "@/shared/presentation/page-heading.tsx";
import { useId, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ClockCounterClockwiseIcon, FunnelSimpleIcon, StackIcon } from "@phosphor-icons/react";
import { applyStyles, LoadingIndicator, Button, Caption, Skeleton, typography } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { useLiveStatus } from "@/shared/presentation/live-status-region.tsx";
import { styles } from "./competition-audit.styles.ts";
export function AuditFrame({
  name,
  organizationId,
  loading,
  filters,
  filtered,
  grouped,
  onGroupChange,
  children,
}: {
  readonly name?: string;
  readonly organizationId?: string;
  readonly loading: boolean;
  readonly filters: ReactNode;
  readonly filtered: boolean;
  readonly grouped: boolean;
  readonly onGroupChange: (grouped: boolean) => void;
  readonly children: ReactNode;
}) {
  const { t } = useI18n();
  useLiveStatus(loading ? t("audit.loading") : "");
  const [expanded, setExpanded] = useState(false);
  const controls = useId();
  const title = t(
    organizationId ? "pages.organization.audit.title" : "pages.competition.audit.title",
  );
  return (
    <main {...applyStyles(styles.page)}>
      <PageHeading
        title={title}
        breadcrumb={
          organizationId && filters
            ? [
                {
                  label: t("pages.organization.settings.title"),
                  link: <Link params={{ orgId: organizationId }} to="/orgs/$orgId/settings" />,
                },
                { label: title },
              ]
            : undefined
        }
        description={name && filters ? <Caption as="p">{name}</Caption> : null}
        actions={
          filters ? (
            <Button
              dense
              type="button"
              variant="outline"
              aria-expanded={expanded}
              aria-controls={controls}
              className={[styles.filterToggle, filtered && styles.filtered]}
              onClick={() => setExpanded(!expanded)}
            >
              <FunnelSimpleIcon aria-hidden size={16} />
              {t(filtered ? "audit.view.activeFilters" : "audit.view.filters")}
            </Button>
          ) : null
        }
      />
      {filters ? (
        <>
          <div role="group" aria-label={t("audit.view.label")} {...applyStyles(styles.switcher)}>
            <button
              type="button"
              aria-pressed={!grouped}
              onClick={() => onGroupChange(false)}
              {...applyStyles(typography.label, styles.choice)}
            >
              <ClockCounterClockwiseIcon aria-hidden size={16} />
              {t("audit.view.timeline")}
            </button>
            <button
              type="button"
              aria-pressed={grouped}
              onClick={() => onGroupChange(true)}
              {...applyStyles(typography.label, styles.choice)}
            >
              <StackIcon aria-hidden size={16} />
              {t(organizationId ? "audit.view.scopes" : "audit.view.resources")}
            </button>
          </div>
          <div id={controls} {...applyStyles(!expanded && styles.closedFilters)}>
            {filters}
          </div>
        </>
      ) : null}
      {loading ? <LoadingIndicator decorative label={t("audit.loading")} /> : null}
      {children}
    </main>
  );
}

export function AuditLoading() {
  const { t } = useI18n();
  return (
    <div aria-busy="true" aria-label={t("audit.loading")} {...applyStyles(styles.loading)}>
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} {...applyStyles(styles.loadingRow)}>
          <Skeleton {...applyStyles(styles.symbol)} />
          <Skeleton {...applyStyles(styles.bone)} />
        </div>
      ))}
    </div>
  );
}
