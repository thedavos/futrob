"use client";

import { Link } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import {
  Alert,
  AlertDescription,
  applyStyles,
  Button,
  PageHeader,
  PageHeaderDescription,
  PageHeaderTitle,
  TextLink,
} from "@futrob/ui";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import { LoadingStatus } from "@/shared/presentation/loading-status.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { useCapabilities } from "@/shared/presentation/permissions/index.ts";
import { OrganizationSettingsForm } from "./organization-settings-form.tsx";
import { useOrganizationProfileQuery } from "./organization-queries.ts";
import { OrganizationSettingsFormSkeleton } from "./organization-settings-skeleton.tsx";

const styles = stylex.create({
  main: {
    width: "100%",
    maxWidth: "36rem",
    marginInline: "auto",
  },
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
  const loadingLabel = t("organizations.settings.loading");

  return (
    <main {...applyStyles(styles.main)}>
      <LoadingStatus message={loading ? loadingLabel : ""} />
      <PageHeader>
        <PageHeaderTitle>{t("organizations.settings.title")}</PageHeaderTitle>
        <PageHeaderDescription>{t("organizations.settings.description")}</PageHeaderDescription>
      </PageHeader>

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
            <Alert variant="destructive">
              <AlertDescription>{t("organizations.settings.loadFailed")}</AlertDescription>
              <Button onClick={() => void profileQuery.refetch()} type="button" variant="outline">
                {t("common.retry")}
              </Button>
            </Alert>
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
    </main>
  );
}
