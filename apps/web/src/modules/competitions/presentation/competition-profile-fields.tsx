"use client";

import { DateField } from "@/shared/presentation/date-picker/date-field.tsx";
import { useId, useState, type ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";

import {
  applyStyles,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Input,
  typography,
} from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { CalendarBlankIcon, CaretDownIcon } from "@phosphor-icons/react";
import { competitionScheduleLabel } from "./competition-labels.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type {
  CompetitionProfileFieldError,
  CompetitionProfileFieldsValue,
} from "@/modules/competitions/presentation/competition-profile-fields-value.ts";

const styles = stylex.create({
  stack: { display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: "1rem" },
  compactPair: { gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: "0.75rem", minWidth: 0 },
  field: { minWidth: 0, gap: "0.4375rem" },
  dates: {
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: colors.border,
    paddingTop: "0.625rem",
    display: "grid",
    gap: "0.625rem",
  },
  toggle: {
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    color: colors.foreground,
    backgroundColor: "transparent",
    cursor: "pointer",
    borderWidth: 0,
    padding: 0,
    minHeight: {
      default: "var(--control-height-touch)",
      [media.md]: "var(--control-height-dense)",
    },
    textAlign: "start",
    fontWeight: 550,
    fontSize: "var(--text-sm)",
  },
  summary: {
    color: colors.mutedForeground,
    marginInlineStart: "auto",
    fontWeight: 450,
    textAlign: "end",
  },
  rotated: { transform: "rotate(180deg)" },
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
});
export function CompetitionProfileFields({
  value,
  onChange,
  fieldError,
  onClearFieldError,
  disabled = false,

  idPrefix = "competition",
}: {
  readonly value: CompetitionProfileFieldsValue;
  readonly onChange: (patch: Partial<CompetitionProfileFieldsValue>) => void;
  readonly fieldError: CompetitionProfileFieldError | null;
  readonly onClearFieldError?: () => void;
  readonly disabled?: boolean;
  readonly idPrefix?: string;
}) {
  const { t, locale } = useI18n();
  const errorId = useId();
  const datesId = useId();
  const [expanded, setExpanded] = useState(false);
  const dateError = fieldError?.field === "start-date" || fieldError?.field === "end-date";
  const showDates = expanded || dateError;
  const reversed = value.startsOn && value.endsOn && value.startsOn > value.endsOn;
  function change(patch: Partial<CompetitionProfileFieldsValue>) {
    if (patch.startsOn !== undefined || patch.endsOn !== undefined) setExpanded(true);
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
        dense
        disabled={disabled}
        errorFor={errorFor}
        fieldError={fieldError}
        idPrefix={idPrefix}
        invalidProps={invalidProps}
        onChange={change}
        value={value}
      />
      <div {...applyStyles(styles.dates)}>
        <button
          type="button"
          aria-expanded={showDates}
          aria-controls={datesId}
          onClick={() => {
            if (dateError) onClearFieldError?.();
            setExpanded(!showDates);
          }}
          {...applyStyles(styles.toggle)}
        >
          <CalendarBlankIcon aria-hidden="true" size={17} />
          {t("competitions.setup.info.dates")}
          <span {...applyStyles(typography.caption, styles.summary)}>
            {reversed
              ? null
              : (competitionScheduleLabel(
                  { startsOn: value.startsOn || null, endsOn: value.endsOn || null },
                  locale,
                  t,
                ) ?? t("competitions.create.optional"))}
          </span>
          <CaretDownIcon
            size={15}
            aria-hidden="true"
            {...applyStyles(showDates && styles.rotated)}
          />
        </button>
        <div id={datesId} hidden={!showDates}>
          <CompetitionScheduleFields
            dense
            disabled={disabled}
            errorFor={errorFor}
            fieldError={fieldError}
            idPrefix={idPrefix}
            invalidProps={invalidProps}
            onChange={change}
            value={value}
          />
        </div>
      </div>
    </div>
  );
}

type ProfileFieldHelpers = {
  readonly dense?: boolean;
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
  dense = false,
  disabled,
  idPrefix,
  fieldError,
  invalidProps,
  errorFor,
}: ProfileFieldHelpers) {
  const { t } = useI18n();
  return (
    <div {...applyStyles(styles.pair, dense && styles.compactPair)}>
      <Field
        className={dense ? styles.field : undefined}
        invalid={fieldError?.field === "min-teams"}
      >
        <FieldLabel htmlFor={`${idPrefix}-min-teams`}>{t("competitions.form.minTeams")}</FieldLabel>
        <Input
          dense={dense}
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
        {!dense && <FieldDescription>{t("competitions.form.minTeams.help")}</FieldDescription>}
        {errorFor("min-teams")}
      </Field>
      <Field
        className={dense ? styles.field : undefined}
        invalid={fieldError?.field === "max-teams"}
      >
        <FieldLabel htmlFor={`${idPrefix}-max-teams`}>{t("competitions.form.maxTeams")}</FieldLabel>
        <Input
          dense={dense}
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
        {!dense && <FieldDescription>{t("competitions.form.maxTeams.help")}</FieldDescription>}
        {errorFor("max-teams")}
      </Field>
    </div>
  );
}

export function CompetitionScheduleFields({
  value,
  onChange,
  dense = false,
  disabled,
  idPrefix,
  fieldError,
  invalidProps,
  errorFor,
}: ProfileFieldHelpers) {
  const { t } = useI18n();
  return (
    <div {...applyStyles(styles.pair, dense && styles.compactPair)}>
      <Field
        className={dense ? styles.field : undefined}
        invalid={fieldError?.field === "start-date"}
      >
        <FieldLabel htmlFor={`${idPrefix}-starts-on`}>{t("competitions.form.startsOn")}</FieldLabel>
        <DateField
          label={t("competitions.form.startsOn")}
          dense={dense}
          {...invalidProps("start-date")}
          disabled={disabled}
          id={`${idPrefix}-starts-on`}
          onValueChange={(next) => onChange({ startsOn: next })}
          type="date"
          value={value.startsOn}
        />
        {!dense && <FieldDescription>{t("competitions.form.optional")}</FieldDescription>}
        {errorFor("start-date")}
      </Field>
      <Field
        className={dense ? styles.field : undefined}
        invalid={fieldError?.field === "end-date"}
      >
        <FieldLabel htmlFor={`${idPrefix}-ends-on`}>{t("competitions.form.endsOn")}</FieldLabel>
        {/* In the collapsible form, let the submit handler reveal an invalid date before focusing it. */}
        <DateField
          label={t("competitions.form.endsOn")}
          dense={dense}
          {...invalidProps("end-date")}
          disabled={disabled}
          id={`${idPrefix}-ends-on`}
          min={dense ? undefined : value.startsOn || undefined}
          earliestDay={value.startsOn || undefined}
          onValueChange={(next) => onChange({ endsOn: next })}
          type="date"
          value={value.endsOn}
        />
        {!dense && <FieldDescription>{t("competitions.form.optional")}</FieldDescription>}
        {errorFor("end-date")}
      </Field>
    </div>
  );
}
