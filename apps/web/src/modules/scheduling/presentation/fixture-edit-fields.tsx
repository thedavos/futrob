import { DateField } from "@/shared/presentation/date-picker/date-field.tsx";
import { useId } from "react";
import { applyStyles, Caption, Field, FieldError, FieldLabel, Textarea } from "@futrob/ui";
import { OptionSelect } from "@/shared/presentation/option-select.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { editStyles, FixturePair } from "./fixture-edit-summary.tsx";
import type { EncounterEditValues, EncounterEditField } from "./fixture-encounter-edit-model.ts";

export function FixtureEditFields({
  home,
  away,
  values,
  timeZone,
  teamItems,
  invalid,
  field,
}: {
  readonly home: string;
  readonly away: string;
  readonly values: EncounterEditValues;
  readonly timeZone: string;
  readonly teamItems: readonly { value: string; label: string }[] | null;
  readonly invalid: readonly EncounterEditField[];
  readonly field: (name: keyof EncounterEditValues, value: string) => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const [day = "", time = ""] = values.startsAt.split("T");
  const sideSelect = (side: "homeTeamId" | "awayTeamId", label: string, name: string) =>
    teamItems ? (
      <OptionSelect
        className={editStyles.teamOption}
        items={teamItems}
        onValueChange={(value) => field(side, value)}
        value={values[side] || null}
        aria-label={label}
        title={label}
        aria-invalid={invalid.includes("pairing")}
        aria-describedby={invalid.includes("pairing") ? id + "-pair-error" : undefined}
        teamOptions
      >
        <span>{name}</span>
      </OptionSelect>
    ) : null;
  return (
    <>
      <FixturePair
        home={home}
        away={away}
        homeControl={sideSelect("homeTeamId", t("encounter.side.home"), home)}
        awayControl={sideSelect("awayTeamId", t("encounter.side.away"), away)}
      />
      {invalid.includes("pairing") ? (
        <p id={id + "-pair-error"} role="alert" {...applyStyles(editStyles.error)}>
          {t("fixture.edit.pairingInvalid")}
        </p>
      ) : null}
      <div {...applyStyles(editStyles.inputs)}>
        <div {...applyStyles(editStyles.dateRow)}>
          {(["date", "time"] as const).map((kind) => (
            <Field key={kind} invalid={invalid.includes("startsAt")}>
              <FieldLabel htmlFor={id + kind}>
                {kind === "date" ? t("fixture.edit.date") : t("fixture.edit.time")}
              </FieldLabel>
              <DateField
                matchTimes
                timeZone={timeZone}
                label={kind === "date" ? t("fixture.edit.date") : t("fixture.edit.time")}
                aria-describedby={
                  invalid.includes("startsAt") ? id + "-start-error" : id + "-start-zone"
                }
                aria-invalid={invalid.includes("startsAt")}
                id={id + kind}
                required
                type={kind}
                value={kind === "date" ? day : time}
                onValueChange={(next) =>
                  field("startsAt", kind === "date" ? next + "T" + time : day + "T" + next)
                }
              />
            </Field>
          ))}
        </div>
        <Caption id={id + "-start-zone"}>{t("fixture.timeZone", { zone: timeZone })}</Caption>
        {invalid.includes("startsAt") ? (
          <p id={id + "-start-error"} role="alert" {...applyStyles(editStyles.error)}>
            {t("fixture.edit.startInvalid")}
          </p>
        ) : null}
      </div>
      {!teamItems ? <Caption as="p">{t("fixture.edit.pairingLocked")}</Caption> : null}
      <Field invalid={invalid.includes("reason")}>
        <FieldLabel htmlFor={`${id}-reason`}>{t("fixture.action.reason")}</FieldLabel>
        <Textarea
          aria-invalid={invalid.includes("reason")}
          id={`${id}-reason`}
          maxLength={500}
          onChange={(event) => field("reason", event.target.value)}
          required
          rows={2}
          className={editStyles.reason}
          value={values.reason}
        />
        {invalid.includes("reason") ? (
          <FieldError match>{t("fixture.action.reasonRequired")}</FieldError>
        ) : null}
      </Field>
      {invalid.includes("unchanged") ? (
        <Caption as="p" role="alert">
          {t("fixture.edit.unchanged")}
        </Caption>
      ) : null}
    </>
  );
}
