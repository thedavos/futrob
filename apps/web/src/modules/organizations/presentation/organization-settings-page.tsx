"use client";

import { Link } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import { BILLING_PERMISSION } from "@futrob/billing";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import { isPubliclyVisibleStatus } from "@futrob/public-portal";
import { FutrobApiError } from "@futrob/sdk";
import { Alert, AlertDescription, applyStyles } from "@futrob/ui";
import { useOrganizationCompetitionsQuery } from "@/modules/competitions/presentation/competition-queries.ts";
import { AccessDeniedState } from "@/shared/presentation/access-denied-state.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { PageScaffold } from "@/shared/presentation/page-scaffold.tsx";
import { useCapabilities } from "@/shared/presentation/permissions/index.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { useOrganizationProfileQuery } from "./organization-queries.ts";
import { OrganizationSettingsForm } from "./organization-settings-form.tsx";
import { AdministrationLinks } from "./organization-settings-administration.tsx";
import type { PublicPortalAvailability } from "./organization-settings-identity.tsx";
import { OrganizationSettingsFormSkeleton } from "./organization-settings-skeleton.tsx";

const styles = stylex.create({
  body: {
    marginTop: "1.25rem",
    display: "flex",
    flexDirection: "column",
    gap: "1.25rem",
    containerType: "inline-size",
  },
});

const SETTINGS_CAPABILITIES = {
  audit: ORGANIZATION_PERMISSION.auditTrailRead,
  members: ORGANIZATION_PERMISSION.membershipsRead,
  plan: BILLING_PERMISSION.read,
  update: ORGANIZATION_PERMISSION.update,
} as const;

export function OrganizationSettingsPage({ organizationId }: { readonly organizationId: string }) {
  const { t } = useI18n();
  const profileQuery = useOrganizationProfileQuery(organizationId);
  const competitionsQuery = useOrganizationCompetitionsQuery(organizationId);
  const caps = useCapabilities({ organizationId }, SETTINGS_CAPABILITIES);
  const readOnly = !caps.loading && !caps.update;
  const loading = profileQuery.isPending || caps.loading;

  if (profileQuery.error instanceof FutrobApiError && profileQuery.error.status === 403) {
    return (
      <PageScaffold hideSubtitle page="organization.settings">
        <AccessDeniedState
          exit={{ label: t("player.backToWorkspace"), link: <Link to="/player" /> }}
        />
      </PageScaffold>
    );
  }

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
      hideSubtitle
      loading={loading ? t("organizations.settings.loading") : null}
      page="organization.settings"
      width="default"
    >
      <div {...applyStyles(styles.body)}>
        {readOnly && storedProfile ? (
          <Alert variant="info">
            <AlertDescription>{t("organizations.settings.readOnly")}</AlertDescription>
          </Alert>
        ) : null}

        <div aria-busy={loading || undefined} data-slot="organization-settings-profile">
          {profileQuery.isError ? (
            <RetryAlert
              message={t("organizations.settings.loadFailed")}
              retry={() => void profileQuery.refetch()}
              t={t}
            />
          ) : null}

          {loading ? <OrganizationSettingsFormSkeleton showSubmit={!readOnly} /> : null}

          {storedProfile && !loading ? (
            <OrganizationSettingsForm
              canEdit={caps.update}
              key={storedProfile.organizationId}
              profile={storedProfile}
              portalAvailability={portalAvailability}
            />
          ) : null}
        </div>
        {!loading && hasAdminLinks ? (
          <AdministrationLinks
            canAudit={caps.audit}
            canMembers={caps.members}
            canPlan={caps.plan}
            organizationId={organizationId}
          />
        ) : null}
      </div>
    </PageScaffold>
  );
}
