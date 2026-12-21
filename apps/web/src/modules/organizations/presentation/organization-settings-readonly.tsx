"use client";

import { useId } from "react";
import type { OrganizationProfileDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Heading,
  MetaItem,
  MetaList,
  MetaTerm,
  MetaValue,
  typography,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { timeZoneLabel } from "@/shared/presentation/time-zone-options.ts";
import { styles } from "./organization-settings-form.styles.ts";

/** Read-only summary of the organization profile for actors without `organizations.update`. */
export function OrganizationSettingsReadOnly({
  profile,
}: Readonly<{ profile: OrganizationProfileDto }>) {
  const { t } = useI18n();
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} {...applyStyles(styles.section)}>
      <Heading className={typography.title} id={headingId}>
        {t("organizations.settings.section.readOnly.title")}
      </Heading>

      <MetaList columns={2}>
        <MetaItem>
          <MetaTerm>{t("organizations.profile.timeZone.label")}</MetaTerm>
          <MetaValue>{timeZoneLabel(profile.timeZone)}</MetaValue>
        </MetaItem>
        <MetaItem>
          <MetaTerm>{t("organizations.settings.readOnly.logo")}</MetaTerm>
          <MetaValue>
            {profile.logo.kind === "upload"
              ? t("organizations.settings.readOnly.logoUploaded")
              : t("organizations.settings.readOnly.logoMonogram")}
          </MetaValue>
        </MetaItem>
      </MetaList>
    </section>
  );
}
