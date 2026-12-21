"use client";

import { EyeIcon, GlobeHemisphereWestIcon, InfoIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Button, Caption, Card, Heading, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { portalOrganizationPath } from "@/modules/public-portal/presentation/public-portal-model.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { ShellPitch } from "@/shared/presentation/shell/shell-pitch.tsx";
import { timeZoneLabel } from "@/shared/presentation/time-zone-options.ts";
import { OrganizationLogoPicker } from "./organization-logo-picker.tsx";
import type { OrganizationProfileValue } from "./organization-profile-fields.tsx";

const wide = "@container (min-width: 39rem)";
const styles = stylex.create({
  card: {
    minWidth: 0,
    overflow: "hidden",
    display: "flex",
    flexDirection: "column",
    gridColumnStart: { default: 1, [wide]: 2 },
    gridRowStart: 1,
    alignSelf: "start",
    width: "100%",
  },
  poster: {
    position: "relative",
    isolation: "isolate",
    overflow: "hidden",
    display: "flex",
    flexDirection: { default: "row", [wide]: "column" },
    alignItems: "center",
    gap: { default: "1rem", [wide]: "0.75rem" },
    padding: { default: "1rem", [wide]: "1.375rem" },
    textAlign: { default: "start", [wide]: "center" },
  },
  pitch: {
    position: "absolute",
    zIndex: -1,
    pointerEvents: "none",
    width: "125%",
    height: "auto",
    left: { default: "20%", [wide]: "50%" },
    top: "40%",
    transform: "translate(-50%,-50%) rotate(-21deg)",
    opacity: 0.65,
    color: colors.primary,
  },
  copy: {
    display: "grid",
    minWidth: 0,
    gridTemplateColumns: "minmax(0,1fr)",
    gap: "0.2rem",
    overflowWrap: "anywhere",
  },
  name: {
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: 2,
    overflow: "hidden",
  },
  preview: {
    display: "flex",
    gap: "0.375rem",
    alignItems: "center",
    color: colors.mutedForeground,
    justifyContent: { default: "start", [wide]: "center" },
  },
  meta: {
    backgroundColor: colors.background,
    borderTopColor: colors.border,
    borderTopWidth: 1,
    borderTopStyle: "solid",
    paddingInline: "1rem",
  },
  zone: {
    display: { default: "none", [wide]: "flex" },
    alignItems: "center",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: "0.5rem",
    paddingBlock: "0.75rem",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
    overflowWrap: "anywhere",
  },
  hint: { display: "flex", alignItems: "flex-start", gap: "0.5rem", paddingBlock: "0.75rem" },
  icon: { flexShrink: 0, marginTop: "0.125rem" },
  tools: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexWrap: "wrap",
    gap: "0.25rem",
    paddingBottom: "0.5rem",
  },
  problem: { color: colors.danger, paddingTop: "0.75rem" },
});

export function CreateOrganizationPreview({
  value,
  disabled,
  onLogoChange,
  logoError,
}: Readonly<{
  value: OrganizationProfileValue;
  disabled: boolean;
  onLogoChange: (file: File | null) => void;
  logoError: string | null;
}>) {
  const { t } = useI18n();
  return (
    <Card aria-label={t("organizations.settings.preview.title")} className={styles.card}>
      <div {...applyStyles(styles.poster)}>
        <ShellPitch {...applyStyles(styles.pitch)} />
        <OrganizationLogoPicker
          name={value.name}
          choice={value.logo}
          disabled={disabled}
          onLogoChange={onLogoChange}
        />
        <div {...applyStyles(styles.copy)}>
          <span {...applyStyles(typography.caption, styles.preview)}>
            <EyeIcon aria-hidden size={15} />
            {t("organizations.settings.preview.draft")}
          </span>
          <Heading className={styles.name} title={value.name.trim() || undefined}>
            {value.name.trim() || t("organizations.create.placeholder")}
          </Heading>
          <Caption>
            {value.slug
              ? portalOrganizationPath(value.slug)
              : t("organizations.create.addressExample")}
          </Caption>
        </div>
      </div>
      <div {...applyStyles(styles.meta)}>
        <div {...applyStyles(styles.zone)}>
          <span {...applyStyles(typography.caption, styles.preview)}>
            <GlobeHemisphereWestIcon aria-hidden size={16} />
            {t("organizations.profile.timeZone.label")}
          </span>
          <span {...applyStyles(typography.label)}>{timeZoneLabel(value.timeZone)}</span>
        </div>
        {logoError ? (
          <Caption role="alert" className={styles.problem}>
            {logoError}
          </Caption>
        ) : null}
        {value.logo.kind === "file" ? (
          <div {...applyStyles(styles.tools)}>
            <Button
              dense
              type="button"
              variant="ghost"
              disabled={disabled}
              onClick={() => onLogoChange(null)}
            >
              {t("organizations.profile.logo.remove")}
            </Button>
          </div>
        ) : null}
        <Caption className={styles.hint}>
          <InfoIcon aria-hidden size={15} {...applyStyles(styles.icon)} />
          {t("organizations.create.portalHint")}
        </Caption>
      </div>
    </Card>
  );
}
