"use client";

import { useId } from "react";
import type { OrganizationProfileDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Card,
  CardContent,
  CardHeader,
  Heading,
  MetaItem,
  MetaList,
  MetaTerm,
  MetaValue,
  typography,
} from "@futrob/ui";
import { portalOrganizationPath } from "@/modules/public-portal/presentation/public-portal-model.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { timeZoneLabel } from "@/shared/presentation/time-zone-options.ts";
import { OrganizationAvatar } from "./organization-avatar.tsx";
import { styles } from "./organization-settings-form.styles.ts";

/** Read-only summary of the organization profile for actors without `organizations.update`. */
export function OrganizationSettingsReadOnly({
  profile,
}: Readonly<{ profile: OrganizationProfileDto }>) {
  const { t } = useI18n();
  const headingId = useId();
  return (
    <Card aria-labelledby={headingId} className={styles.card}>
      <CardHeader className={styles.cardHeader}>
        <Heading className={typography.title} id={headingId}>
          {t("organizations.settings.section.readOnly.title")}
        </Heading>
      </CardHeader>
      <CardContent className={styles.cardContent}>
        <MetaList columns={2}>
          <MetaItem>
            <MetaTerm>{t("organizations.create.name.label")}</MetaTerm>
            <MetaValue>{profile.name}</MetaValue>
          </MetaItem>
          <MetaItem>
            <MetaTerm>{t("organizations.profile.slug.label")}</MetaTerm>
            <MetaValue>{portalOrganizationPath(profile.slug)}</MetaValue>
          </MetaItem>
          <MetaItem>
            <MetaTerm>{t("organizations.profile.timeZone.label")}</MetaTerm>
            <MetaValue>{timeZoneLabel(profile.timeZone)}</MetaValue>
          </MetaItem>
          <MetaItem>
            <MetaTerm>{t("organizations.settings.readOnly.logo")}</MetaTerm>
            <MetaValue>
              <span {...applyStyles(styles.readOnlyLogo)}>
                <OrganizationAvatar bare logo={profile.logo} name={profile.name} size="sm" />
                <span>
                  {profile.logo.kind === "upload"
                    ? t("organizations.settings.readOnly.logoUploaded")
                    : t("organizations.settings.readOnly.logoMonogram")}
                </span>
              </span>
            </MetaValue>
          </MetaItem>
        </MetaList>
      </CardContent>
    </Card>
  );
}
