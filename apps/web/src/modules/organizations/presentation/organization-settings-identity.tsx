"use client";

import { Link } from "@tanstack/react-router";
import { ArrowSquareOutIcon, CheckCircleIcon, EyeIcon, InfoIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import type { OrganizationProfileDto } from "@futrob/api-contracts";
import { applyStyles, Button, Caption, Card, Heading, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import {
  portalOrganizationLink,
  portalOrganizationPath,
} from "@/modules/public-portal/presentation/public-portal-model.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { ShellPitch } from "@/shared/presentation/shell/shell-pitch.tsx";
import { OrganizationLogoPicker } from "./organization-logo-picker.tsx";
import type { OrganizationProfileValue } from "./organization-profile-fields.tsx";

export type PublicPortalAvailability = "loading" | "public" | "unpublished" | "unknown";

const styles = stylex.create({
  group: { display: "grid", gap: "0.5rem", gridTemplateColumns: "minmax(0,1fr)" },
  band: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "1rem",
    position: "relative",
    isolation: "isolate",
    overflow: "hidden",
    padding: { default: "1rem", "@container (min-width: 40rem)": "1.25rem" },
  },
  pitch: {
    position: "absolute",
    zIndex: -1,
    pointerEvents: "none",
    left: "-3.25rem",
    top: "50%",
    transform: "translateY(-50%) rotate(-24deg)",
    width: "12rem",
    height: "12rem",
    opacity: 0.65,
    color: colors.primary,
  },
  copy: {
    flex: "1 1 8rem",
    display: "grid",
    gap: "0.125rem",
    minWidth: 0,
    overflowWrap: "anywhere",
  },
  status: { display: "flex", gap: "0.375rem", alignItems: "center", color: colors.mutedForeground },
  published: { color: colors.success },
  pending: { color: colors.warning },
  open: { width: { default: "100%", "@container (min-width: 34rem)": "auto" } },
  note: {
    display: "flex",
    gap: "0.375rem",
    alignItems: "baseline",
    flexWrap: "wrap",
    overflowWrap: "anywhere",
  },
  tools: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "0.75rem",
    width: { default: "100%", "@container (min-width: 34rem)": "auto" },
  },
});

export function OrganizationIdentity({
  profile,
  value,
  portalAvailability,
  onLogoChange,
  disabled,
  preview,
}: Readonly<{
  profile: OrganizationProfileDto;
  value: OrganizationProfileValue;
  portalAvailability: PublicPortalAvailability;
  onLogoChange?: (file: File | null) => void;
  disabled?: boolean;
  preview: boolean;
}>) {
  const { t } = useI18n();
  const choice = value.logo;
  const hasImage =
    choice.kind === "file" || (choice.kind === "keep" && profile.logo.kind === "upload");
  const published = portalAvailability === "public";
  const status = {
    public: t("organizations.settings.preview.statusPublished"),
    unpublished: t("organizations.settings.preview.statusUnpublished"),
    loading: t("organizations.settings.preview.checkingStatus"),
    unknown: t("organizations.settings.preview.statusUnavailable"),
  }[portalAvailability];
  const StatusIcon = preview ? EyeIcon : published ? CheckCircleIcon : InfoIcon;
  return (
    <div {...applyStyles(styles.group)}>
      <Card aria-label={t("organizations.settings.preview.title")} className={styles.band}>
        <ShellPitch {...applyStyles(styles.pitch)} />
        <OrganizationLogoPicker
          name={value.name.trim() || profile.name}
          choice={choice}
          currentLogo={profile.logo}
          disabled={disabled}
          onLogoChange={onLogoChange}
        />
        <div {...applyStyles(styles.copy)}>
          <span
            {...applyStyles(
              typography.caption,
              styles.status,
              published && styles.published,
              preview && styles.pending,
            )}
          >
            <StatusIcon aria-hidden size={14} />
            {preview ? t("organizations.settings.preview.draft") : status}
          </span>
          <Heading>{value.name.trim() || profile.name}</Heading>
          <Caption data-slot="organization-slug-preview">
            {portalOrganizationPath(value.slug.trim() || profile.slug)}
          </Caption>
        </div>
        {published || (onLogoChange && hasImage) ? (
          <div {...applyStyles(styles.tools)}>
            {onLogoChange && hasImage ? (
              <Button
                type="button"
                dense
                variant="ghost"
                disabled={disabled}
                onClick={() => onLogoChange(null)}
              >
                {t("organizations.profile.logo.remove")}
              </Button>
            ) : null}
            {published ? (
              <Button
                dense
                className={styles.open}
                nativeButton={false}
                render={<Link {...portalOrganizationLink(profile.slug)} />}
                role="link"
                variant="outline"
              >
                {t("organizations.settings.preview.openPortal")}
                <ArrowSquareOutIcon aria-hidden />
              </Button>
            ) : null}
          </div>
        ) : null}
      </Card>
      {published && preview ? (
        <Caption className={styles.note}>
          {t("organizations.settings.preview.savedSlugHint", {
            path: portalOrganizationPath(profile.slug),
          })}
        </Caption>
      ) : portalAvailability === "unpublished" ? (
        <Caption>{t("organizations.settings.preview.unpublishedHint")}</Caption>
      ) : preview ? (
        <Caption>{status}</Caption>
      ) : null}
    </div>
  );
}
