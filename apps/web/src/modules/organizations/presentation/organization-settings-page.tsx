"use client";

import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { BILLING_PERMISSION } from "@futrob/billing";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import { isPubliclyVisibleStatus } from "@futrob/public-portal";
import { Alert, AlertDescription, applyStyles } from "@futrob/ui";
import { useOrganizationCompetitionsQuery } from "@/modules/competitions/presentation/competition-queries.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { PageScaffold } from "@/shared/presentation/page-scaffold.tsx";
import { useCapabilities } from "@/shared/presentation/permissions/index.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { useOrganizationProfileQuery } from "./organization-queries.ts";
import {
  OrganizationSettingsForm,
  type OrganizationSettingsDraftSnapshot,
} from "./organization-settings-form.tsx";
import {
  AdministrationCard,
  PublicPreviewCard,
  type PublicPortalAvailability,
} from "./organization-settings-sidebar.tsx";
import { OrganizationSettingsFormSkeleton } from "./organization-settings-skeleton.tsx";

const styles = stylex.create({
  body: {
    marginTop: "1rem",
    display: "flex",
    flexDirection: "column",
    gap: "1.25rem",
    containerType: "inline-size",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      "@container (min-width: 52rem)": "minmax(0, 2fr) minmax(17rem, 1fr)",
    },
    gap: "1.5rem",
    alignItems: "start",
    minWidth: 0,
  },
  mainColumn: {
    display: "flex",
    flexDirection: "column",
    gap: "1.25rem",
    minWidth: 0,
  },
  sideColumn: {
    display: "flex",
    flexDirection: "column",
    gap: "1.25rem",
    minWidth: 0,
  },
});

const SETTINGS_CAPABILITIES = {
  audit: ORGANIZATION_PERMISSION.auditTrailRead,
  members: ORGANIZATION_PERMISSION.membershipsRead,
  plan: BILLING_PERMISSION.read,
  update: ORGANIZATION_PERMISSION.update,
} as const;

interface ScopedSettingsDraft {
  readonly organizationId: string;
  readonly value: OrganizationSettingsDraftSnapshot;
}

export function OrganizationSettingsPage({ organizationId }: { readonly organizationId: string }) {
  const { t } = useI18n();
  const profileQuery = useOrganizationProfileQuery(organizationId);
  const competitionsQuery = useOrganizationCompetitionsQuery(organizationId);
  const caps = useCapabilities({ organizationId }, SETTINGS_CAPABILITIES);
  const readOnly = !caps.loading && !caps.update;
  const loading = profileQuery.isPending;

  const [scopedDraft, setScopedDraft] = useState<ScopedSettingsDraft | null>(null);
  const draft =
    scopedDraft && scopedDraft.organizationId === organizationId ? scopedDraft.value : null;

  const storedProfile = profileQuery.data ?? null;
  const hasAdminLinks = caps.members || caps.plan || caps.audit;
  const portalAvailability: PublicPortalAvailability = (() => {
    if (competitionsQuery.isPending) return "loading";
    if (competitionsQuery.isError) return "unknown";
    const hasPublic = competitionsQuery.data.competitions.some((competition) =>
      isPubliclyVisibleStatus(competition.status),
    );
    return hasPublic ? "public" : "unpublished";
  })();

  return (
    <PageScaffold
      loading={loading ? t("organizations.settings.loading") : null}
      page="organization.settings"
      width="default"
    >
      <div {...applyStyles(styles.body)}>
        {readOnly ? (
          <Alert variant="info">
            <AlertDescription>{t("organizations.settings.readOnly")}</AlertDescription>
          </Alert>
        ) : null}

        <div
          aria-busy={loading || undefined}
          data-slot="organization-settings-profile"
          {...applyStyles(styles.grid)}
        >
          <div {...applyStyles(styles.mainColumn)}>
            {profileQuery.isError ? (
              <RetryAlert
                message={t("organizations.settings.loadFailed")}
                retry={() => void profileQuery.refetch()}
                t={t}
              />
            ) : null}

            {loading ? <OrganizationSettingsFormSkeleton showSubmit={!readOnly} /> : null}

            {storedProfile ? (
              <OrganizationSettingsForm
                canEdit={caps.update}
                key={storedProfile.organizationId}
                onDraftChange={(next) =>
                  setScopedDraft(next ? { organizationId, value: next } : null)
                }
                onSaved={() => setScopedDraft(null)}
                profile={storedProfile}
              />
            ) : null}
          </div>

          {!loading && (storedProfile || hasAdminLinks) ? (
            <aside {...applyStyles(styles.sideColumn)}>
              {storedProfile ? (
                <PublicPreviewCard
                  draft={draft}
                  portalAvailability={portalAvailability}
                  stored={storedProfile}
                />
              ) : null}
              {hasAdminLinks ? (
                <AdministrationCard
                  canAudit={caps.audit}
                  canMembers={caps.members}
                  canPlan={caps.plan}
                  organizationId={organizationId}
                />
              ) : null}
            </aside>
          ) : null}
        </div>
      </div>
    </PageScaffold>
  );
}
