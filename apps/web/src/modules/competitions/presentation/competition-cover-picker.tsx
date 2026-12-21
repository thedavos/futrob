"use client";
import { useState, useRef, useId, type ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import type { CompetitionCoverPresetDto } from "@futrob/api-contracts";
import { applyStyles, Button, ChoiceGroup, ChoiceGroupItem, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { UploadSimpleIcon, XIcon } from "@phosphor-icons/react";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { CoverSelection } from "./competition-profile-fields-value.ts";
import {
  COMPETITION_COVER_ASSETS,
  COMPETITION_COVER_PICKER_ORDER,
  collapsedPresets,
} from "@/modules/competitions/presentation/competition-cover-assets.ts";
const styles = stylex.create({
  picker: { display: "grid", gap: "0.375rem", minWidth: 0 },
  presets: { gridTemplateColumns: "repeat(5,minmax(0,1fr))", gap: "0.375rem" },
  tile: {
    minWidth: 0,
    minHeight: "3.125rem",
    paddingLeft: "0.25rem",
    paddingRight: "0.25rem",
    paddingTop: "0.25rem",
    paddingBottom: "0.25rem",
    borderRadius: "var(--corner-lg)",
    justifyContent: "center",
    backgroundColor: colors.background,
  },
  dot: {
    width: 6,
    height: 6,
    backgroundColor: colors.primary,
    borderRadius: "var(--corner-full)",
    position: "absolute",
    top: 4,
    right: 4,
  },
  presetImage: { width: "100%", height: "2.5rem", objectFit: "contain" },
  actions: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "0.5rem",
    flexWrap: "wrap",
  },
  small: { fontSize: "var(--text-xs)", paddingInline: 0 },
  upload: { color: colors.foreground },
  fileName: { minWidth: 0, overflowWrap: "anywhere", color: colors.mutedForeground },
  hiddenInput: { display: "none" },
});

export function CompetitionCoverPicker({
  value,
  onChange,
  disabled,
  error,
}: {
  readonly value: CoverSelection;
  readonly onChange: (cover: CoverSelection) => void;
  readonly disabled: boolean;
  readonly error: ReactNode;
}) {
  const { t } = useI18n();
  const fileRef = useRef<HTMLInputElement>(null);
  const [all, setAll] = useState(false);
  const presets = all ? COMPETITION_COVER_PICKER_ORDER : collapsedPresets(value, 5);
  const optionsId = useId();
  const upload = applyStyles(styles.small, styles.upload);
  return (
    <div {...applyStyles(styles.picker)}>
      <div {...applyStyles(styles.actions)}>
        <span {...applyStyles(typography.label)}>{t("competitions.form.cover")}</span>
        <Button
          type="button"
          dense
          className={styles.small}
          variant="link"
          aria-expanded={all}
          aria-controls={optionsId}
          aria-label={t(
            all ? "competitions.form.cover.showLess" : "competitions.form.cover.showAll",
          )}
          onClick={() => setAll(!all)}
        >
          {t(all ? "competitions.form.cover.showLess" : "competitions.create.all")}
        </Button>
      </div>
      <ChoiceGroup<CompetitionCoverPresetDto | null>
        id={optionsId}
        aria-label={t("competitions.form.cover")}
        className={styles.presets}
        disabled={disabled}
        onValueChange={(preset) => {
          if (preset) onChange({ kind: "preset", preset });
        }}
        value={value.kind === "preset" ? value.preset : null}
      >
        {presets.map((preset) => (
          <ChoiceGroupItem key={preset} className={styles.tile} value={preset}>
            <img
              alt={t(COMPETITION_COVER_ASSETS[preset].labelKey)}
              data-outline="none"
              src={COMPETITION_COVER_ASSETS[preset].src}
              {...applyStyles(styles.presetImage)}
            />
            {value.kind === "preset" && value.preset === preset && (
              <span aria-hidden="true" {...applyStyles(styles.dot)} />
            )}
          </ChoiceGroupItem>
        ))}
      </ChoiceGroup>
      <div {...applyStyles(styles.actions)}>
        {value.kind === "preset" ? (
          <>
            <Button
              type="button"
              dense
              className={upload.className}
              style={upload.style}
              disabled={disabled}
              onClick={() => fileRef.current?.click()}
              variant="link"
            >
              <UploadSimpleIcon aria-hidden />
              {t("competitions.form.cover.upload")}
            </Button>
            <span
              {...applyStyles(typography.caption, styles.fileName)}
              title={t("competitions.form.cover.fileHint")}
            >
              {t("competitions.create.size")}
            </span>
          </>
        ) : (
          <>
            <span {...applyStyles(typography.caption, styles.fileName)}>
              {value.kind === "file" ? value.file.name : t("competitions.form.cover.uploaded")}
            </span>
            <Button
              type="button"
              dense
              disabled={disabled}
              variant="link"
              className={styles.small}
              onClick={() => onChange({ kind: "preset", preset: "cup" })}
            >
              <XIcon aria-hidden />
              {t("competitions.form.cover.remove")}
            </Button>
          </>
        )}
        <input
          accept="image/png,image/jpeg,image/webp"
          aria-label={t("competitions.form.cover.uploadLabel")}
          type="file"
          disabled={disabled}
          ref={fileRef}
          {...applyStyles(styles.hiddenInput)}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onChange({ kind: "file", file });
            e.target.value = "";
          }}
        />
      </div>
      {error}
    </div>
  );
}
