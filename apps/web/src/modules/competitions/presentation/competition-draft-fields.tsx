"use client";

import { OptionSelect } from "@/shared/presentation/option-select.tsx";
import { useId, type ReactNode, type Ref } from "react";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  Badge,
  ChoiceGroup,
  ChoiceGroupItem,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  typography,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import type { CompetitionFormatDto, GamePlatformDto } from "@futrob/api-contracts";
import { competitionFormatSchema, competitionRegionSchema } from "@futrob/api-contracts";
import { GAME_PLATFORM } from "@futrob/shared-kernel";
import {
  competitionFormatOptions,
  competitionPlatformLabel,
  competitionRegionOptions,
  competitionTimeZones,
} from "@/modules/competitions/presentation/competition-draft-meta.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import type {
  CompetitionDraftFieldError,
  CompetitionDraftFieldsValue,
} from "@/modules/competitions/presentation/validate-competition-draft-input.ts";
import { FieldsetError } from "@/shared/presentation/forms/fieldset-error.tsx";
import { PlatformLogo } from "@/shared/presentation/platform-logo.tsx";
import { CompetitionFormatPicker } from "./competition-format-picker.tsx";

const styles = stylex.create({
  stack: { display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: "1rem" },
  fieldGap: { gap: "0.4375rem", minWidth: 0 },
  fieldset: { margin: 0, borderWidth: 0, padding: 0, minWidth: 0 },
  legend: { marginBottom: "0.4375rem" },
  platformGrid: {
    gridTemplateColumns: {
      default: "repeat(5,minmax(0,1fr))",
      "@container (max-width: 26rem)":
        "minmax(0,1.36fr) minmax(2.75rem,.84fr) minmax(2.75rem,.76fr) repeat(2,minmax(0,1fr))",
    },
    gap: { default: "0.5rem", "@container (max-width: 26rem)": "0.25rem" },
  },
  platform: {
    minWidth: 0,
    minHeight: "3.875rem",
    paddingLeft: 0,
    paddingRight: 0,
    paddingTop: "0.25rem",
    paddingBottom: "0.25rem",
    borderRadius: "var(--corner-lg)",
    flexDirection: "column",
    justifyContent: "center",
    textAlign: "center",
    gap: "0.3125rem",
    fontSize: "var(--text-xs)",
    fontWeight: 550,
    lineHeight: "1rem",
    overflowWrap: "anywhere",
    color: {
      default: colors.mutedForeground,
      ":is([data-checked])": colors.primary,
      ":hover": colors.foreground,
    },
    backgroundColor: {
      default: colors.surface,
      ":is([data-checked])": "color-mix(in oklab, var(--primary) 10%, var(--surface))",
      ":hover": colors.muted,
    },
  },
  logo: { flexShrink: 0, width: "1.3125rem", height: "1.3125rem" },
  pair: {
    display: "grid",
    gap: "0.75rem",
    gridTemplateColumns: {
      default: "repeat(2,minmax(0,1fr))",
      "@container (max-width:20rem)": "minmax(0,1fr)",
    },
  },
  formatLine: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.375rem",
    flexWrap: "wrap",
  },
  trigger: { minWidth: 0, backgroundColor: colors.background, fontSize: "var(--text-sm)" },
  value: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  formatItem: {
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
  },
});

const fieldGap = applyStyles(styles.fieldGap);

export type CompetitionDraftFieldsProps = {
  readonly value: CompetitionDraftFieldsValue;
  readonly onChange: (patch: Partial<CompetitionDraftFieldsValue>) => void;
  readonly fieldError: CompetitionDraftFieldError | null;
  readonly onClearFieldError?: () => void;
  readonly disabled?: boolean;
  readonly idPrefix?: string;

  readonly nameInputRef?: Ref<HTMLInputElement>;
  readonly timeZoneTriggerRef?: Ref<HTMLButtonElement>;
  /** Formats the organization's plan leaves out: listed with a badge and not selectable. */
  readonly formatAvailability?: CompetitionFormatAvailability;
};

export interface CompetitionFormatAvailability {
  readonly unavailable: ReadonlySet<CompetitionFormatDto>;
  /** Short plan name shown next to an unavailable format (e.g. «Pro»). */
  readonly badgeLabel: string;
  /** Explains the gate below the select; may hold a link to the plans. */
  readonly hint?: ReactNode;
}

function draftFieldsCopy(t: Translator) {
  return {
    nameLabel: t("competitions.form.name"),
    namePlaceholder: t("competitions.form.namePlaceholder"),
    platformLabel: t("competitions.setup.info.platform"),
    regionLabel: t("competitions.form.region"),
    regionPlaceholder: t("competitions.form.regionPlaceholder"),
    regions: competitionRegionOptions(t),
    timeZoneLabel: t("competitions.form.timeZone"),
    timeZonePlaceholder: t("competitions.form.timeZonePlaceholder"),

    initialFormatLabel: t("competitions.form.initialFormat"),
    formatPlaceholder: t("competitions.form.formatPlaceholder"),

    formats: competitionFormatOptions(t),
  };
}

export function CompetitionDraftFields({
  value,
  onChange,
  fieldError,
  onClearFieldError,
  disabled = false,
  idPrefix = "competition",

  nameInputRef,
  timeZoneTriggerRef,
  formatAvailability,
}: CompetitionDraftFieldsProps) {
  const { t } = useI18n();
  const copy = draftFieldsCopy(t);
  const platformLabelId = useId();
  const errorId = useId();

  function clearError() {
    onClearFieldError?.();
  }

  function selectFormat(format: CompetitionFormatDto) {
    onChange({ format });
    clearError();
  }

  return (
    <div {...applyStyles(styles.stack)}>
      <Field
        className={fieldGap.className}
        invalid={fieldError?.field === "name"}
        name="name"
        style={fieldGap.style}
      >
        <FieldLabel>{copy.nameLabel}</FieldLabel>
        <Input
          aria-required="true"
          dense
          aria-describedby={fieldError?.field === "name" ? errorId : undefined}
          aria-invalid={fieldError?.field === "name"}
          disabled={disabled}
          id={`${idPrefix}-name`}
          maxLength={120}
          name="name"
          onChange={(event) => {
            onChange({ name: event.target.value });
            clearError();
          }}
          placeholder={copy.namePlaceholder}
          ref={nameInputRef}
          value={value.name}
        />
        {fieldError?.field === "name" ? (
          <FieldError id={errorId} match>
            {t(fieldError.messageKey)}
          </FieldError>
        ) : null}
      </Field>

      <fieldset {...applyStyles(styles.fieldset)} data-competition-platform="">
        <legend {...applyStyles(typography.label, styles.legend)} id={platformLabelId}>
          {copy.platformLabel}
        </legend>
        <ChoiceGroup<GamePlatformDto | "">
          aria-describedby={fieldError?.field === "platform" ? errorId : undefined}
          aria-invalid={fieldError?.field === "platform"}
          disabled={disabled}
          aria-labelledby={platformLabelId}
          className={styles.platformGrid}
          onValueChange={(next) => {
            if (next) onChange({ platform: next });
            clearError();
          }}
          value={value.platform ?? ""}
        >
          {(
            [
              GAME_PLATFORM.PLAYSTATION,
              GAME_PLATFORM.XBOX,
              GAME_PLATFORM.PC,
              GAME_PLATFORM.NINTENDO_SWITCH_1,
              GAME_PLATFORM.NINTENDO_SWITCH_2,
            ] as const
          ).map((platform) => {
            const label = competitionPlatformLabel(platform);
            return (
              <ChoiceGroupItem
                key={platform}
                value={platform}
                className={styles.platform}
                aria-label={label}
              >
                <PlatformLogo platform={platform} {...applyStyles(styles.logo)} />
                <span>{label.replace("Nintendo ", "")}</span>
              </ChoiceGroupItem>
            );
          })}
        </ChoiceGroup>
        {fieldError?.field === "platform" ? (
          <FieldsetError id={errorId}>{t(fieldError.messageKey)}</FieldsetError>
        ) : null}
      </fieldset>

      <div {...applyStyles(styles.pair)}>
        <Field
          className={fieldGap.className}
          data-competition-region=""
          invalid={fieldError?.field === "region"}
          style={fieldGap.style}
        >
          <FieldLabel htmlFor={`${idPrefix}-region`}>{copy.regionLabel}</FieldLabel>
          <OptionSelect
            items={copy.regions}
            onValueChange={(next) => {
              if (!next) return;
              const region = competitionRegionSchema.parse(next);
              onChange({ region });
              clearError();
            }}
            value={value.region}

            dense
            className={styles.trigger}
            aria-describedby={fieldError?.field === "region" ? errorId : undefined}
            aria-invalid={fieldError?.field === "region"}
            disabled={disabled}
            id={`${idPrefix}-region`}
            placeholder={copy.regionPlaceholder}
          />
          {fieldError?.field === "region" ? (
            <FieldError id={errorId} match>
              {t(fieldError.messageKey)}
            </FieldError>
          ) : null}
        </Field>

        <Field
          className={fieldGap.className}
          invalid={fieldError?.field === "time-zone"}
          style={fieldGap.style}
        >
          <FieldLabel htmlFor={`${idPrefix}-time-zone`}>{copy.timeZoneLabel}</FieldLabel>
          <OptionSelect
            items={competitionTimeZones}
            onValueChange={(next) => {
              if (next) onChange({ timeZone: next });
              clearError();
            }}
            value={value.timeZone}

            dense
            className={styles.trigger}
            aria-describedby={fieldError?.field === "time-zone" ? errorId : undefined}
            aria-invalid={fieldError?.field === "time-zone"}
            disabled={disabled}
            id={`${idPrefix}-time-zone`}
            ref={timeZoneTriggerRef}
            placeholder={copy.timeZonePlaceholder}
          />
          {fieldError?.field === "time-zone" ? (
            <FieldError id={errorId} match>
              {t(fieldError.messageKey)}
            </FieldError>
          ) : null}
        </Field>
      </div>

      <Field
        className={fieldGap.className}
        data-competition-format=""
        invalid={fieldError?.field === "format"}
        style={fieldGap.style}
      >
        <div {...applyStyles(styles.formatLine)}>
          <FieldLabel htmlFor={`${idPrefix}-format`}>{copy.initialFormatLabel}</FieldLabel>
          <CompetitionFormatPicker
            options={copy.formats}
            value={value.format}
            disabled={disabled}
            availability={formatAvailability}
            onSelect={selectFormat}
          />
        </div>
        <Select
          items={copy.formats}
          onValueChange={(next) => {
            if (!next) return;
            selectFormat(competitionFormatSchema.parse(next));
          }}
          value={value.format}
        >
          <SelectTrigger
            dense
            className={styles.trigger}
            aria-describedby={fieldError?.field === "format" ? errorId : undefined}
            aria-invalid={fieldError?.field === "format"}
            disabled={disabled}
            id={`${idPrefix}-format`}
          >
            <SelectValue {...applyStyles(styles.value)} placeholder={copy.formatPlaceholder} />
          </SelectTrigger>
          <SelectContent>
            {copy.formats.map((item) => {
              const unavailable = formatAvailability?.unavailable.has(item.value) ?? false;
              return (
                <SelectItem disabled={unavailable} key={item.value} value={item.value}>
                  {unavailable ? (
                    <span {...applyStyles(styles.formatItem)}>
                      {item.label}{" "}
                      <Badge variant="emphasis">{formatAvailability?.badgeLabel}</Badge>
                    </span>
                  ) : (
                    item.label
                  )}
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
        {formatAvailability?.hint && formatAvailability.unavailable.size > 0 ? (
          <FieldDescription>{formatAvailability.hint}</FieldDescription>
        ) : null}
        {fieldError?.field === "format" ? (
          <FieldError id={errorId} match>
            {t(fieldError.messageKey)}
          </FieldError>
        ) : null}
      </Field>
    </div>
  );
}
