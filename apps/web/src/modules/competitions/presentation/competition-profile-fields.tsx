"use client";

import { useId, useRef, type ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import type { CompetitionCoverPresetDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Button,
  ChoiceGroup,
  ChoiceGroupIndicator,
  ChoiceGroupItem,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Input,
  typography,
  useObjectUrl,
} from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { UploadSimpleIcon } from "@phosphor-icons/react";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  COMPETITION_COVER_ASSETS,
  COMPETITION_COVER_PICKER_ORDER,
  competitionCoverSrc,
} from "@/modules/competitions/presentation/competition-cover-assets.ts";
import type {
  CompetitionProfileFieldError,
  CompetitionProfileFieldsValue,
  CoverSelection,
} from "@/modules/competitions/presentation/competition-profile-fields-value.ts";

const styles = stylex.create({
  stack: {
    display: "grid",
    gap: "2rem",
  },
  pair: {
    display: "grid",
    gap: {
      default: "2rem",
      [media.sm]: "1rem",
    },
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      [media.sm]: "repeat(2, minmax(0, 1fr))",
    },
  },
  fieldset: {
    display: "grid",
    gap: "0.75rem",
    margin: 0,
    borderWidth: 0,
    padding: 0,
    minWidth: 0,
  },
  presets: {
    gridTemplateColumns: {
      default: "repeat(3, minmax(0, 1fr))",
      [media.sm]: "repeat(5, minmax(0, 1fr))",
    },
    gap: "0.5rem",
  },
  presetImage: {
    width: "100%",
    maxWidth: "6rem",
    // The width/height attributes only reserve the ratio; the tile sets the size.
    height: "auto",
    aspectRatio: "1",
    objectFit: "contain",
  },

  presetIndicator: {
    top: "0.375rem",
    right: "0.375rem",
    width: "1.25rem",
    height: "1.25rem",
  },
  upload: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "1rem",
  },
  preview: {
    width: "5rem",
    height: "5rem",
    flexShrink: 0,
    borderRadius: "var(--corner-lg)",
    objectFit: "cover",
    backgroundColor: colors.muted,
  },
  previewCopy: {
    display: "grid",
    gap: "0.25rem",
    minWidth: 0,
    flexGrow: 1,
  },
  previewName: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  hiddenInput: {
    display: "none",
  },
});

/** Inline so it outranks the tile's own StyleX row layout and its right-side check padding. */
const PRESET_TILE = {
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  minWidth: 0,
  minHeight: 0,
  padding: "0.5rem",
  borderRadius: "var(--corner-lg)",
} as const satisfies React.CSSProperties;

export function CompetitionProfileFields({
  value,
  onChange,
  fieldError,
  onClearFieldError,
  disabled = false,
  coverDisabled = disabled,
  idPrefix = "competition",
}: {
  readonly value: CompetitionProfileFieldsValue;
  readonly onChange: (patch: Partial<CompetitionProfileFieldsValue>) => void;
  readonly fieldError: CompetitionProfileFieldError | null;
  readonly onClearFieldError?: () => void;
  readonly disabled?: boolean;
  readonly coverDisabled?: boolean;
  readonly idPrefix?: string;
}) {
  const { t } = useI18n();
  const errorId = useId();
  function change(patch: Partial<CompetitionProfileFieldsValue>) {
    onChange(patch);
    onClearFieldError?.();
  }
  const errorFor = (field: CompetitionProfileFieldError["field"]) =>
    fieldError?.field === field ? (
      <FieldError id={errorId} match>
        {t(fieldError.messageKey)}
      </FieldError>
    ) : null;
  const invalidProps = (field: CompetitionProfileFieldError["field"]) => ({
    "aria-invalid": fieldError?.field === field,
    "aria-describedby": fieldError?.field === field ? errorId : undefined,
  });

  return (
    <div {...applyStyles(styles.stack)}>
      <CompetitionTeamCapacityFields
        disabled={disabled}
        errorFor={errorFor}
        fieldError={fieldError}
        idPrefix={idPrefix}
        invalidProps={invalidProps}
        onChange={change}
        value={value}
      />
      <CompetitionScheduleFields
        disabled={disabled}
        errorFor={errorFor}
        fieldError={fieldError}
        idPrefix={idPrefix}
        invalidProps={invalidProps}
        onChange={change}
        value={value}
      />
      <CompetitionCoverPicker
        disabled={coverDisabled}
        error={errorFor("cover")}
        idPrefix={idPrefix}
        onChange={(cover) => change({ cover })}
        value={value.cover}
      />
    </div>
  );
}

type ProfileFieldHelpers = {
  readonly value: CompetitionProfileFieldsValue;
  readonly onChange: (patch: Partial<CompetitionProfileFieldsValue>) => void;
  readonly disabled: boolean;
  readonly idPrefix: string;
  readonly fieldError: CompetitionProfileFieldError | null;
  readonly invalidProps: (field: CompetitionProfileFieldError["field"]) => {
    "aria-invalid": boolean;
    "aria-describedby": string | undefined;
  };
  readonly errorFor: (field: CompetitionProfileFieldError["field"]) => ReactNode;
};

export function CompetitionTeamCapacityFields({
  value,
  onChange,
  disabled,
  idPrefix,
  fieldError,
  invalidProps,
  errorFor,
}: ProfileFieldHelpers) {
  const { t } = useI18n();
  return (
    <div {...applyStyles(styles.pair)}>
      <Field invalid={fieldError?.field === "min-teams"}>
        <FieldLabel htmlFor={`${idPrefix}-min-teams`}>{t("competitions.form.minTeams")}</FieldLabel>
        <Input
          {...invalidProps("min-teams")}
          disabled={disabled}
          id={`${idPrefix}-min-teams`}
          inputMode="numeric"
          max={256}
          min={2}
          onChange={(event) => onChange({ minTeams: event.target.value })}
          type="number"
          value={value.minTeams}
        />
        <FieldDescription>{t("competitions.form.minTeams.help")}</FieldDescription>
        {errorFor("min-teams")}
      </Field>
      <Field invalid={fieldError?.field === "max-teams"}>
        <FieldLabel htmlFor={`${idPrefix}-max-teams`}>{t("competitions.form.maxTeams")}</FieldLabel>
        <Input
          {...invalidProps("max-teams")}
          disabled={disabled}
          id={`${idPrefix}-max-teams`}
          inputMode="numeric"
          max={256}
          min={2}
          onChange={(event) => onChange({ maxTeams: event.target.value })}
          placeholder={t("competitions.form.maxTeams.placeholder")}
          type="number"
          value={value.maxTeams}
        />
        <FieldDescription>{t("competitions.form.maxTeams.help")}</FieldDescription>
        {errorFor("max-teams")}
      </Field>
    </div>
  );
}

export function CompetitionScheduleFields({
  value,
  onChange,
  disabled,
  idPrefix,
  fieldError,
  invalidProps,
  errorFor,
}: ProfileFieldHelpers) {
  const { t } = useI18n();
  return (
    <div {...applyStyles(styles.pair)}>
      <Field invalid={fieldError?.field === "start-date"}>
        <FieldLabel htmlFor={`${idPrefix}-starts-on`}>{t("competitions.form.startsOn")}</FieldLabel>
        <Input
          {...invalidProps("start-date")}
          disabled={disabled}
          id={`${idPrefix}-starts-on`}
          onChange={(event) => onChange({ startsOn: event.target.value })}
          type="date"
          value={value.startsOn}
        />
        <FieldDescription>{t("competitions.form.optional")}</FieldDescription>
        {errorFor("start-date")}
      </Field>
      <Field invalid={fieldError?.field === "end-date"}>
        <FieldLabel htmlFor={`${idPrefix}-ends-on`}>{t("competitions.form.endsOn")}</FieldLabel>
        <Input
          {...invalidProps("end-date")}
          disabled={disabled}
          id={`${idPrefix}-ends-on`}
          min={value.startsOn || undefined}
          onChange={(event) => onChange({ endsOn: event.target.value })}
          type="date"
          value={value.endsOn}
        />
        <FieldDescription>{t("competitions.form.optional")}</FieldDescription>
        {errorFor("end-date")}
      </Field>
    </div>
  );
}

export function CompetitionCoverPicker({
  value,
  onChange,
  disabled = false,
  error = null,
  idPrefix = "competition",
}: {
  readonly value: CoverSelection;
  readonly onChange: (cover: CoverSelection) => void;
  readonly disabled?: boolean;
  readonly error?: React.ReactNode;
  readonly idPrefix?: string;
}) {
  const { t } = useI18n();
  const legendId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const previewSrc = useCoverPreview(value);
  const indicator = applyStyles(styles.presetIndicator);
  const presets = applyStyles(styles.presets);

  return (
    <fieldset {...applyStyles(styles.fieldset)}>
      <legend id={legendId} {...applyStyles(typography.label)}>
        {t("competitions.form.cover")}
      </legend>
      <p {...applyStyles(typography.caption)}>{t("competitions.form.cover.help")}</p>
      <ChoiceGroup<CompetitionCoverPresetDto | null>
        aria-labelledby={legendId}
        className={presets.className}
        disabled={disabled}
        onValueChange={(preset) => {
          if (preset) onChange({ kind: "preset", preset });
        }}
        style={presets.style}
        value={value.kind === "preset" ? value.preset : null}
      >
        {COMPETITION_COVER_PICKER_ORDER.map((preset) => (
          <ChoiceGroupItem key={preset} style={PRESET_TILE} value={preset}>
            <img
              alt={t(COMPETITION_COVER_ASSETS[preset].labelKey)}
              data-outline="none"
              decoding="async"
              height={512}
              loading="lazy"
              {...applyStyles(styles.presetImage)}
              src={COMPETITION_COVER_ASSETS[preset].src}
              width={512}
            />
            <ChoiceGroupIndicator className={indicator.className} style={indicator.style} />
          </ChoiceGroupItem>
        ))}
      </ChoiceGroup>
      <div {...applyStyles(styles.upload)}>
        {previewSrc ? (
          <>
            <img
              alt={t("competitions.form.cover.previewAlt")}
              src={previewSrc}
              {...applyStyles(styles.preview)}
            />
            <div {...applyStyles(styles.previewCopy)}>
              <span {...applyStyles(typography.body, styles.previewName)}>
                {value.kind === "file" ? value.file.name : t("competitions.form.cover.uploaded")}
              </span>
              <span {...applyStyles(typography.caption)}>
                {t("competitions.form.cover.fileHint")}
              </span>
            </div>
            <Button
              disabled={disabled}
              onClick={() => onChange({ kind: "preset", preset: "cup" })}
              variant="outline"
            >
              {t("competitions.form.cover.remove")}
            </Button>
          </>
        ) : (
          <Button disabled={disabled} onClick={() => fileRef.current?.click()} variant="outline">
            <UploadSimpleIcon aria-hidden />
            {t("competitions.form.cover.upload")}
          </Button>
        )}
        <input
          accept="image/png,image/jpeg,image/webp"
          aria-label={t("competitions.form.cover.uploadLabel")}
          id={`${idPrefix}-cover-file`}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onChange({ kind: "file", file });
            event.target.value = "";
          }}
          ref={fileRef}
          type="file"
          {...applyStyles(styles.hiddenInput)}
        />
      </div>
      {error}
    </fieldset>
  );
}

function useCoverPreview(value: CoverSelection): string | null {
  const file = value.kind === "file" ? value.file : null;
  const objectUrl = useObjectUrl(file);
  if (value.kind === "file") return objectUrl;
  if (value.kind === "upload") return competitionCoverSrc(value);
  return null;
}
