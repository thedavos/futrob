"use client";

import { Link } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import { Alert, AlertDescription, applyStyles, TextLink } from "@futrob/ui";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { PageScaffold } from "@/shared/presentation/page-scaffold.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { useCapabilities } from "@/shared/presentation/permissions/index.ts";
import { OrganizationSettingsForm } from "./organization-settings-form.tsx";
import { useOrganizationProfileQuery } from "./organization-queries.ts";
import { OrganizationSettingsFormSkeleton } from "./organization-settings-skeleton.tsx";

const styles = stylex.create({
  body: {
    marginTop: "1rem",
    display: "flex",
    flexDirection: "column",
    gap: "1.5rem",
  },
  profile: {
    display: "flex",
    flexDirection: "column",
    gap: "1.5rem",
  },
});

const SETTINGS_CAPABILITIES = {
  audit: ORGANIZATION_PERMISSION.auditTrailRead,
  update: ORGANIZATION_PERMISSION.update,
} as const;

export function OrganizationSettingsPage({ organizationId }: { readonly organizationId: string }) {
  const { t } = useI18n();
  const profileQuery = useOrganizationProfileQuery(organizationId);
  const caps = useCapabilities({ organizationId }, SETTINGS_CAPABILITIES);
  const readOnly = !caps.loading && !caps.update;
  const loading = profileQuery.isPending;

  return (
    <PageScaffold
      loading={loading ? t("organizations.settings.loading") : null}
      page="organization.settings"
      width="narrow"
    >
      <div {...applyStyles(styles.body)}>
        {caps.audit ? (
          <TextLink
            render={<Link params={{ orgId: organizationId }} to="/orgs/$orgId/settings/audit" />}
          >
            {t("audit.title")}
          </TextLink>
        ) : null}
        {readOnly ? (
          <Alert variant="info">
            <AlertDescription>{t("organizations.settings.readOnly")}</AlertDescription>
          </Alert>
        ) : null}

        <div
          aria-busy={loading || undefined}
          data-slot="organization-settings-profile"
          {...applyStyles(styles.profile)}
        >
          {profileQuery.isError ? (
            <RetryAlert
              message={t("organizations.settings.loadFailed")}
              retry={() => void profileQuery.refetch()}
              t={t}
            />
          ) : null}

          {loading ? <OrganizationSettingsFormSkeleton showSubmit={!readOnly} /> : null}

          {profileQuery.data ? (
            <OrganizationSettingsForm
              canEdit={caps.update}
              key={profileQuery.data.organizationId}
              profile={profileQuery.data}
            />
          ) : null}
        </div>
      </div>
    </PageScaffold>
  );
}
