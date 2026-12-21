"use client";

import { DateField } from "@/shared/presentation/date-picker/date-field.tsx";
import { CalendarXIcon, BracketsSquareIcon, ProhibitIcon } from "@phosphor-icons/react";
import { useId, useRef, useState } from "react";
import { defaultSwissRounds, type PreviewCompetitionFixtureResponse } from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import {
  Alert,
  AlertDescription,
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  applyStyles,
  Button,
  Caption,
  Card,
  CardContent,
  Checkbox,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Heading,
  Input,
  Subtitle,
  typography,
} from "@futrob/ui";
import { PlanUpsellAlert } from "@/modules/billing/presentation/plan-upsell-alert.tsx";
import { ImpactConfirmation } from "@/shared/presentation/impact-confirmation.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { styles } from "./competition-fixture-page.styles.ts";
import { FixtureGeneratePreview } from "./fixture-generate-preview.tsx";
import {
  fixtureGenerateBounds,
  fixtureGenerateDefaults,
  fixtureGenerateFields,
  validateFixtureGenerate,
  type FixtureGenerateContext,
  type FixtureGenerateField,
  type FixtureGenerateValues,
} from "./fixture-generate-model.ts";
import {
  swissCommandRecovery,
  swissRecoveryText,
  type FixtureCommands,
  type SwissCommandRecovery,
} from "./swiss-fixture-commands.ts";

export type FixtureNotice = {
  readonly tone: "success" | "warning";
  readonly text: string;
};

type Previewed = {
  readonly request: Parameters<FixtureCommands["generate"]>[0];
  readonly response: PreviewCompetitionFixtureResponse;
};

/**
 * A competition's calendar in two steps: the organizer fills the fields its format reads, sees
 * what the server would save, and only then generates it. Replacing a calendar asks once more.
 */
export function FixtureGenerateForm({
  commands,
  context,
  onCancel,
  onNotice,
  organizationId,
}: {
  readonly commands: Pick<FixtureCommands, "generate" | "preview">;
  readonly context: FixtureGenerateContext;
  /** Set while replacing a calendar, which the organizer may give up on. */
  readonly onCancel?: () => void;
  readonly onNotice: (notice: FixtureNotice) => void;
  readonly organizationId: string;
}) {
  const { t } = useI18n();
  const id = useId();
  const [values, setValues] = useState(() => fixtureGenerateDefaults(context));
  const [invalid, setInvalid] = useState<readonly FixtureGenerateField[]>([]);
  const [failure, setFailure] = useState<SwissCommandRecovery | null>(null);
  const [pending, setPending] = useState(false);
  const [previewed, setPreviewed] = useState<Previewed | null>(null);
  const [confirming, setConfirming] = useState(false);
  const inFlight = useRef(false);
  const replacing = context.generationVersion > 1;
  const fields = new Set(fixtureGenerateFields(context.format));
  const groupCount = Number(values.groupCount) || 0;
  const bounds = fixtureGenerateBounds(context.teamCount, groupCount);

  // A preview answers for the values it was made from; any change asks for a new one.
  const field = <K extends FixtureGenerateField>(name: K, value: FixtureGenerateValues[K]) => {
    setValues((current) => ({ ...current, [name]: value }));
    setInvalid((current) => current.filter((entry) => entry !== name));
    setPreviewed(null);
  };

  async function run(step: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setFailure(null);
    try {
      await step();
    } catch (cause) {
      // Approvals since the preview made it stale: a new one must be seen before generating.
      if (cause instanceof FutrobApiError && cause.code === "scheduling.fixture_seed_conflict") {
        setPreviewed(null);
      }
      const recovery = swissCommandRecovery(
        cause instanceof FutrobApiError ? cause : null,
        "generate",
      );
      if (recovery.draft === "close") {
        onNotice({ tone: "warning", text: swissRecoveryText(recovery, t) });
      } else {
        setFailure(recovery);
      }
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  function preview() {
    const validation = validateFixtureGenerate(values, context, new Date());
    if (!validation.ok) {
      setInvalid(validation.invalid);
      return;
    }
    setInvalid([]);
    void run(async () => {
      const response = await commands.preview(validation.request);
      setPreviewed({ request: validation.request, response });
    });
  }

  /** Generates the previewed fixture: its seed pins the Teams, so new approvals are refused. */
  function generate({ request, response }: Previewed) {
    setConfirming(false);
    void run(async () => {
      await commands.generate({ ...request, seed: [...response.fixture.seed] });
      onNotice({
        tone: "success",
        text: t(replacing ? "fixture.regenerate.done" : "fixture.generate.done"),
      });
    });
  }

  const numberField = (
    name: "intervalDays" | "groupCount" | "qualifiersPerGroup" | "playoffTeams" | "rounds",
    label: string,
    hint: string | null,
    error: string,
    max?: number,
  ) => (
    <Field disabled={pending} invalid={invalid.includes(name)}>
      <FieldLabel htmlFor={`${id}-${name}`}>{label}</FieldLabel>
      <Input
        aria-describedby={hint ? `${id}-${name}-hint` : undefined}
        aria-invalid={invalid.includes(name)}
        id={`${id}-${name}`}
        inputMode="numeric"
        max={max}
        min={1}
        onChange={(event) => field(name, event.target.value)}
        required
        type="number"
        value={values[name]}
      />
      {hint ? <FieldDescription id={`${id}-${name}-hint`}>{hint}</FieldDescription> : null}
      {invalid.includes(name) ? <FieldError match>{error}</FieldError> : null}
    </Field>
  );

  return (
    <Card>
      <CardContent className={styles.generateCard}>
        <div {...applyStyles(styles.generateCopy)}>
          <Heading as="h2" {...applyStyles(typography.title)}>
            {t(replacing ? "fixture.regenerate.title" : "fixture.generate.title")}
          </Heading>
          <Subtitle>
            {t(`fixture.generate.description.${context.format}`, { count: context.teamCount })}
          </Subtitle>
        </div>
        {replacing ? (
          <Alert variant="warning">
            <AlertDescription>{t("fixture.regenerate.warning")}</AlertDescription>
          </Alert>
        ) : null}
        <form
          aria-busy={pending}
          aria-label={t(replacing ? "fixture.regenerate.title" : "fixture.generate.title")}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            preview();
          }}
          {...applyStyles(styles.generateForm)}
        >
          {failure && "upsell" in failure.message ? (
            <PlanUpsellAlert code={failure.message.upsell} organizationId={organizationId} />
          ) : failure ? (
            <Alert variant="destructive">
              <AlertDescription>{swissRecoveryText(failure, t)}</AlertDescription>
            </Alert>
          ) : null}
          <div {...applyStyles(styles.generateFields)}>
            <Field disabled={pending} invalid={invalid.includes("startsAt")}>
              <FieldLabel htmlFor={`${id}-start`}>{t("fixture.generate.start")}</FieldLabel>
              <DateField
                matchTimes
                timeZone={context.timeZone}
                label={t("fixture.generate.start")}
                disabled={pending}
                aria-describedby={`${id}-start-zone`}
                aria-invalid={invalid.includes("startsAt")}
                id={`${id}-start`}
                onValueChange={(next) => field("startsAt", next)}
                required
                type="datetime-local"
                value={values.startsAt}
              />
              <FieldDescription id={`${id}-start-zone`}>
                {t("fixture.timeZone", { zone: context.timeZone })}
              </FieldDescription>
              {invalid.includes("startsAt") ? (
                <FieldError match>{t("fixture.generate.startInvalid")}</FieldError>
              ) : null}
            </Field>
            {numberField(
              "intervalDays",
              t("fixture.generate.interval"),
              null,
              t("fixture.generate.intervalInvalid"),
            )}
            {fields.has("groupCount")
              ? numberField(
                  "groupCount",
                  t("fixture.generate.groupCount"),
                  t("fixture.generate.groupCountHint", { max: bounds.maxGroups }),
                  t("fixture.generate.groupCountInvalid", { max: bounds.maxGroups }),
                  bounds.maxGroups,
                )
              : null}
            {fields.has("qualifiersPerGroup")
              ? numberField(
                  "qualifiersPerGroup",
                  t("fixture.generate.qualifiers"),
                  bounds.maxQualifiers > 0
                    ? t("fixture.generate.qualifiersHint", { max: bounds.maxQualifiers })
                    : null,
                  t("fixture.generate.qualifiersInvalid", { max: bounds.maxQualifiers }),
                  bounds.maxQualifiers,
                )
              : null}
            {fields.has("playoffTeams")
              ? numberField(
                  "playoffTeams",
                  t("fixture.generate.playoffTeams"),
                  t("fixture.generate.playoffTeamsHint", { max: bounds.maxPlayoffTeams }),
                  t("fixture.generate.playoffTeamsInvalid", { max: bounds.maxPlayoffTeams }),
                  bounds.maxPlayoffTeams,
                )
              : null}
            {fields.has("rounds")
              ? numberField(
                  "rounds",
                  t("fixture.generate.rounds"),
                  t("fixture.generate.roundsHint", {
                    recommended: defaultSwissRounds(context.teamCount),
                    max: bounds.maxRounds,
                  }),
                  t("fixture.generate.roundsInvalid", { max: bounds.maxRounds }),
                  bounds.maxRounds,
                )
              : null}
          </div>
          {fields.has("homeAndAway") ? (
            <div {...applyStyles(styles.toggle)}>
              <Checkbox
                aria-describedby={`${id}-legs-hint`}
                checked={values.homeAndAway}
                disabled={pending}
                id={`${id}-legs`}
                onCheckedChange={(checked) => field("homeAndAway", checked === true)}
              />
              <div {...applyStyles(styles.toggleCopy)}>
                <label htmlFor={`${id}-legs`} {...applyStyles(typography.label)}>
                  {t("fixture.generate.homeAndAway")}
                </label>
                <Caption as="p" aria-live="polite" id={`${id}-legs-hint`}>
                  {t(
                    values.homeAndAway
                      ? "fixture.generate.homeAndAwayHint"
                      : "fixture.generate.singleLegHint",
                  )}
                </Caption>
              </div>
            </div>
          ) : null}
          {previewed ? null : (
            <div {...applyStyles(styles.generateActions)}>
              <Button disabled={pending} type="submit">
                {t("fixture.generate.previewAction")}
              </Button>
              {onCancel ? (
                <Button disabled={pending} onClick={onCancel} type="button" variant="ghost">
                  {t("common.cancel")}
                </Button>
              ) : null}
            </div>
          )}
        </form>
        {previewed ? (
          <>
            <FixtureGeneratePreview preview={previewed.response} />
            <div {...applyStyles(styles.generateActions)}>
              <Button
                disabled={pending}
                onClick={() => (replacing ? setConfirming(true) : generate(previewed))}
                type="button"
              >
                {t(replacing ? "fixture.regenerate.submit" : "fixture.generate.submit")}
              </Button>
              <Button
                disabled={pending}
                onClick={() => setPreviewed(null)}
                type="button"
                variant="outline"
              >
                {t("fixture.preview.change")}
              </Button>
              {onCancel ? (
                <Button disabled={pending} onClick={onCancel} type="button" variant="ghost">
                  {t("common.cancel")}
                </Button>
              ) : null}
            </div>
            <AlertDialog onOpenChange={setConfirming} open={confirming}>
              <AlertDialogContent layout="impact">
                <ImpactConfirmation
                  icon={CalendarXIcon}
                  title={t("fixture.regenerate.confirmTitle")}
                  tone="danger"
                  facts={[
                    [BracketsSquareIcon, t("fixture.regenerate.confirmDescription")],
                    [ProhibitIcon, t("fixture.regenerate.cancelSelections")],
                  ]}
                  notice={t("fixture.regenerate.irreversible")}
                  actions={
                    <>
                      <AlertDialogCancel render={<Button dense variant="outline" />}>
                        {t("common.cancel")}
                      </AlertDialogCancel>
                      <Button
                        dense
                        onClick={() => generate(previewed)}
                        type="button"
                        variant="destructive"
                      >
                        {t("fixture.regenerate.submit")}
                      </Button>
                    </>
                  }
                />
              </AlertDialogContent>
            </AlertDialog>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
