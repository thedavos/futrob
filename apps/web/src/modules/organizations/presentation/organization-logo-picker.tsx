"use client";

import { useRef } from "react";
import { CameraIcon, ShieldPlusIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import type { OrganizationLogoDto } from "@futrob/api-contracts";
import { applyStyles, useObjectUrl } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { OrganizationAvatar } from "./organization-avatar.tsx";
import { LOGO_ACCEPT } from "./organization-logo.ts";

/** What the user picked: leave the stored logo, go back to the monogram, or upload a file. */
export type LogoChoice =
  | { readonly kind: "keep" }
  | { readonly kind: "monogram" }
  | { readonly kind: "file"; readonly file: File };

const styles = stylex.create({
  avatar: { position: "relative", flexShrink: 0 },
  picker: {
    position: "absolute",
    bottom: "-0.75rem",
    right: "-0.75rem",
    width: "var(--control-height-touch)",
    height: "var(--control-height-touch)",
    padding: 0,
    display: "grid",
    placeItems: "center",
    cursor: { default: "pointer", ":disabled": "wait" },
    backgroundColor: "transparent",
    borderWidth: 0,
    borderRadius: "50%",
    outlineColor: colors.ring,
  },
  camera: {
    display: "grid",
    placeItems: "center",
    width: "1.875rem",
    height: "1.875rem",
    borderRadius: "50%",
    backgroundColor: colors.primary,
    color: colors.primaryForeground,
    borderWidth: 2,
    borderStyle: "solid",
    borderColor: colors.surface,
  },
  placeholder: {
    display: "grid",
    placeItems: "center",
    width: "4rem",
    height: "4rem",
    borderRadius: "26%",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    backgroundColor: colors.muted,
    color: colors.mutedForeground,
  },
});

export function OrganizationLogoPicker({
  name,
  choice,
  currentLogo,
  disabled,
  onLogoChange,
}: Readonly<{
  name: string;
  choice: LogoChoice;
  currentLogo?: OrganizationLogoDto;
  disabled?: boolean;
  onLogoChange?: (file: File) => void;
}>) {
  const { t } = useI18n();
  const fileInput = useRef<HTMLInputElement>(null);
  const previewUrl = useObjectUrl(choice.kind === "file" ? choice.file : null);
  const logo = choice.kind === "keep" ? currentLogo : undefined;
  const label =
    previewUrl || logo?.kind === "upload"
      ? t("organizations.profile.logo.change")
      : t("organizations.profile.logo.upload");
  return (
    <div {...applyStyles(styles.avatar)}>
      {name.trim() || previewUrl || logo?.kind === "upload" ? (
        <OrganizationAvatar
          name={name.trim() || t("organizations.create.placeholder")}
          logo={logo}
          previewUrl={previewUrl}
          size="lg"
        />
      ) : (
        <span {...applyStyles(styles.placeholder)}>
          <ShieldPlusIcon size={27} aria-hidden />
        </span>
      )}
      {onLogoChange ? (
        <>
          <input
            type="file"
            aria-label={t("organizations.profile.logo.label")}
            hidden
            ref={fileInput}
            disabled={disabled}
            accept={LOGO_ACCEPT}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) onLogoChange(file);
            }}
          />
          <button
            type="button"
            aria-label={label}
            aria-description={t("organizations.profile.logo.description")}
            title={label}
            disabled={disabled}
            onClick={() => fileInput.current?.click()}
            {...applyStyles(styles.picker)}
          >
            <span {...applyStyles(styles.camera)}>
              <CameraIcon aria-hidden size={15} />
            </span>
          </button>
        </>
      ) : null}
    </div>
  );
}
