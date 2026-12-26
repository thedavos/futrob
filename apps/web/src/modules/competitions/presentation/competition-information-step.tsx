"use client";

import { useId } from "react";
import { applyStyles, Badge, Field, FieldError, FieldLabel, Input, Separator } from "@futrob/ui";
import {
  competitionPlatformSchema,
  competitionRegionSchema,
  type UpdateCompetitionDraftRequest,
} from "@futrob/api-contracts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  competitionPlatformLabel,
  competitionRegionOptions,
  competitionTimeZones,
} from "./competition-draft-meta.ts";
import {
  CompetitionScheduleFields,
  CompetitionTeamCapacityFields,
} from "./competition-profile-fields.tsx";
import { CompetitionResultSourceFields } from "./competition-result-source-fields.tsx";
import { DEFAULT_RESULT_SOURCE } from "./competition-result-source.ts";
import { CompetitionVisualIdentity } from "./competition-visual-identity.tsx";
import { SelectField, StepHeading } from "./competition-setup-fields.tsx";
import { styles } from "./competition-setup-steps.styles.ts";
import type {
  CompetitionProfileFieldError,
  CompetitionProfileFieldsValue,
} from "./competition-profile-fields-value.ts";

const platforms = ["playstation", "xbox", "pc", "nintendo-switch-1", "nintendo-switch-2"] as const;
export function InformationStep({
  form,
  onChange,
  disabled,
  profile = null,
}: {
  form: UpdateCompetitionDraftRequest;
  onChange: (patch: Partial<UpdateCompetitionDraftRequest>) => void;
  disabled: boolean;
  profile?: {
    readonly value: CompetitionProfileFieldsValue;
    readonly onChange: (patch: Partial<CompetitionProfileFieldsValue>) => void;
    readonly fieldError: CompetitionProfileFieldError | null;
    readonly onClearFieldError?: () => void;
    readonly coverDisabled: boolean;
  } | null;
}) {
  const { t } = useI18n();
  const errorId = useId();
  function changeProfile(patch: Partial<CompetitionProfileFieldsValue>) {
    profile?.onChange(patch);
    profile?.onClearFieldError?.();
  }
  const fieldError = profile?.fieldError ?? null;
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
  const profileFields = profile
    ? {
        value: profile.value,
        dense: true,
        onChange: changeProfile,
        disabled,
        idPrefix: "competition",
        fieldError,
        invalidProps,
        errorFor,
      }
    : null;

  return (
    <div {...applyStyles(styles.columns)}>
      <section {...applyStyles(styles.section)}>
        <div {...applyStyles(styles.subsection)}>
          <StepHeading title={t("competitions.setup.info.title")} />
          <Field>
            <FieldLabel>{t("competitions.form.name")}</FieldLabel>
            <Input
              aria-required="true"
              dense
              disabled={disabled}
              id="competition-name"
              maxLength={120}
              onChange={(event) => onChange({ name: event.target.value })}
              value={form.name}
            />
          </Field>
          <SelectField
            disabled={disabled}
            id="competition-platform"
            items={platforms.map((value) => ({
              value,
              label: competitionPlatformLabel(value),
            }))}
            label={t("competitions.setup.info.platform")}
            onChange={(value) => onChange({ platform: competitionPlatformSchema.parse(value) })}
            value={form.platform}
          />
          <div {...applyStyles(styles.pair)}>
            <SelectField
              disabled={disabled}
              id="competition-region"
              items={competitionRegionOptions(t)}
              label={t("competitions.setup.info.region")}
              onChange={(value) => onChange({ region: competitionRegionSchema.parse(value) })}
              value={form.region}
            />
            <SelectField
              disabled={disabled}
              id="competition-timezone"
              items={competitionTimeZones}
              label={t("competitions.form.timeZone")}
              onChange={(value) => onChange({ timeZone: value })}
              value={form.timeZone}
            />
          </div>
        </div>
        <Separator />
        <CompetitionResultSourceFields
          disabled={disabled}
          onChange={onChange}
          value={{
            resultSource: form.resultSource ?? DEFAULT_RESULT_SOURCE.resultSource,
            manualPlayerStatsEnabled: form.manualPlayerStatsEnabled ?? false,
          }}
        />
        {profile && profileFields ? (
          <>
            <Separator />
            <div {...applyStyles(styles.subsection)}>
              <StepHeading title={t("competitions.setup.info.participants")} />
              <CompetitionTeamCapacityFields {...profileFields} />
            </div>
            <Separator />
            <div {...applyStyles(styles.subsection)}>
              <StepHeading
                badge={<Badge variant="outline">{t("competitions.setup.info.optional")}</Badge>}
                title={t("competitions.setup.info.dates")}
              />
              <CompetitionScheduleFields {...profileFields} />
            </div>
          </>
        ) : null}
      </section>

      {profile ? (
        <CompetitionVisualIdentity
          cover={profile.value.cover}
          disabled={profile.coverDisabled}
          error={errorFor("cover")}
          name={form.name}
          onChange={(cover) => changeProfile({ cover })}
          platform={form.platform}
          region={form.region}
        />
      ) : null}
    </div>
  );
}
