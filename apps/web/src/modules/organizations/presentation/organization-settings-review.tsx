"use client";

import { ArrowRightIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import {
  AdaptiveDialog,
  AdaptiveDialogBody,
  AdaptiveDialogContent,
  AdaptiveDialogFooter,
  AdaptiveDialogHeader,
  AdaptiveDialogTitle,
  applyStyles,
  Button,
  Caption,
  typography,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { portalOrganizationPath } from "@/modules/public-portal/presentation/public-portal-model.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { timeZoneLabel } from "@/shared/presentation/time-zone-options.ts";
import type { SettingsReview } from "./organization-settings-model.ts";

const styles = stylex.create({
  list: { margin: 0 },
  item: {
    paddingTop: { default: "0.75rem", ":first-child": 0 },
    paddingBottom: { default: "0.75rem", ":last-child": 0 },
    borderTopWidth: { default: 1, ":first-child": 0 },
    borderTopStyle: "solid",
    borderTopColor: colors.border,
  },
  changes: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "0.5rem",
    margin: 0,
    marginTop: "0.25rem",
    overflowWrap: "anywhere",
  },
  before: { color: colors.mutedForeground, textDecorationLine: "line-through" },
  after: { color: colors.primary, fontWeight: 600 },
});

function Change({
  label,
  before,
  after,
}: Readonly<{ label: string; before: string; after: string }>) {
  const { t } = useI18n();
  return (
    <div {...applyStyles(styles.item)}>
      <dt>
        <Caption>{label}</Caption>
      </dt>
      <dd {...applyStyles(typography.body, styles.changes)}>
        <del {...applyStyles(styles.before)}>{before}</del>
        <ArrowRightIcon size={16} role="img" aria-label={t("organizations.settings.replaceWith")} />
        <span {...applyStyles(styles.after)}>{after}</span>
      </dd>
    </div>
  );
}

export function OrganizationSettingsReview({
  review,
  busy,
  onClose,
  onConfirm,
  finalFocus,
}: Readonly<{
  review: SettingsReview | null;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
  finalFocus: () => HTMLElement | null;
}>) {
  const { t } = useI18n();
  const monogram = t("organizations.settings.readOnly.logoMonogram");
  return (
    <AdaptiveDialog
      open={review !== null}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <AdaptiveDialogContent
        closeLabel={t("common.close")}
        hideClose={busy}
        finalFocus={finalFocus}
      >
        <AdaptiveDialogHeader>
          <AdaptiveDialogTitle>{t("organizations.settings.review")}</AdaptiveDialogTitle>
        </AdaptiveDialogHeader>
        <AdaptiveDialogBody>
          {review ? (
            <dl {...applyStyles(styles.list)}>
              {review.patch.name ? (
                <Change
                  label={t("organizations.create.name.label")}
                  before={review.profile.name}
                  after={review.patch.name}
                />
              ) : null}
              {review.patch.slug ? (
                <Change
                  label={t("organizations.settings.address")}
                  before={portalOrganizationPath(review.profile.slug)}
                  after={portalOrganizationPath(review.patch.slug)}
                />
              ) : null}
              {review.patch.timeZone ? (
                <Change
                  label={t("organizations.profile.timeZone.label")}
                  before={timeZoneLabel(review.profile.timeZone)}
                  after={timeZoneLabel(review.patch.timeZone)}
                />
              ) : null}
              {review.logo.kind !== "keep" ? (
                <Change
                  label={t("organizations.profile.logo.label")}
                  before={
                    review.profile.logo.kind === "upload"
                      ? t("organizations.settings.readOnly.logoUploaded")
                      : monogram
                  }
                  after={review.logo.kind === "file" ? review.logo.file.name : monogram}
                />
              ) : null}
            </dl>
          ) : null}
        </AdaptiveDialogBody>
        <AdaptiveDialogFooter>
          <Button type="button" dense variant="ghost" disabled={busy} onClick={onClose}>
            {t("common.back")}
          </Button>
          <Button type="button" dense disabled={busy} onClick={onConfirm}>
            {busy ? t("organizations.settings.saving") : t("organizations.settings.save")}
          </Button>
        </AdaptiveDialogFooter>
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}
