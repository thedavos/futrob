"use client";

import { useId } from "react";
import {
  applyStyles,
  Badge,
  Card,
  CardContent,
  Field,
  FieldError,
  FieldLabel,
  Input,
  Separator,
} from "@futrob/ui";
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
      <Card>
        <CardContent className={styles.content}>
          <section {...applyStyles(styles.section)}>
            <div {...applyStyles(styles.subsection)}>
              <StepHeading
                copy={t("competitions.setup.info.copy")}
                title={t("competitions.setup.info.title")}
              />
              <Field>
                <FieldLabel htmlFor="competition-name">{t("competitions.form.name")}</FieldLabel>
                <Input
                  disabled={disabled}
                  id="competition-name"
                  maxLength={120}
                  onChange={(event) => onChange({ name: event.target.value })}
                  value={form.name}
                />
              </Field>
              <div {...applyStyles(styles.pair)}>
                <Field>
                  <FieldLabel htmlFor="competition-edition">
                    {t("competitions.setup.info.edition")}
                  </FieldLabel>
                  <Input
                    disabled={disabled}
                    id="competition-edition"
                    maxLength={40}
                    onChange={(event) => onChange({ gameEdition: event.target.value })}
                    value={form.gameEdition}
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
                  onChange={(value) =>
                    onChange({ platform: competitionPlatformSchema.parse(value) })
                  }
                  value={form.platform}
                />
              </div>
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
            {profile && profileFields ? (
              <>
                <Separator />
                <div {...applyStyles(styles.subsection)}>
                  <StepHeading
                    copy={t("competitions.setup.info.participantsCopy")}
                    title={t("competitions.setup.info.participants")}
                  />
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
        </CardContent>
      </Card>
      {profile ? (
        <Card>
          <CardContent className={styles.content}>
            <CompetitionVisualIdentity
              cover={profile.value.cover}
              disabled={profile.coverDisabled}
              error={errorFor("cover")}
              gameEdition={form.gameEdition}
              name={form.name}
              onChange={(cover) => changeProfile({ cover })}
              platform={form.platform}
              region={form.region}
            />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
