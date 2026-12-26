"use client";

import { useId, useRef, useState, type Dispatch } from "react";
import type { EncounterCandidateDto, EncounterViewDto } from "@futrob/api-contracts";
import {
  ADMINISTRATIVE_RESULT_KINDS,
  administrativeAcknowledgementRequired,
  candidateKey,
  type AdministrativeDraft,
  type AdministrativeDraftEvent,
  type AdministrativeIntent,
  type AdministrativeIntentCheck,
  type AdministrativeMissing,
  type AdministrativeSlotDraft,
} from "@futrob/sdk";
import {
  applyStyles,
  Caption,
  Checkbox,
  ChoiceGroup,
  ChoiceGroupItem,
  Field,
  FieldLabel,
  Input,
  Text,
  typography,
} from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { useManualResultsContext } from "./manual-results-context.tsx";
import { capturedBy } from "./manual-result-detail.tsx";
import { CommandDialog, ReasonField } from "./selection-command-dialog.tsx";
import { styles } from "./selection.styles.ts";

const MISSING_COPY = {
  kind: "encounter.administrative.kindRequired",
  winner: "encounter.administrative.winnerRequired",
  score: "encounter.administrative.scoreRequired",
  provider_match: "encounter.administrative.matchRequired",
  administrative_slot: "encounter.administrative.administrativeSlotRequired",
  contradiction: "encounter.administrative.contradiction",
  acknowledgement: "encounter.review.dialog.acknowledgeRequired",
  confirmation: "encounter.administrative.confirmRequired",
} as const satisfies Record<Exclude<AdministrativeMissing, "reason">, string>;

/**
 * The operator records a manual result, a walkover or an administrative defeat (#356).
 * The model lives in `@futrob/sdk`; this renders it and says what is still missing.
 */
export function AdministrativeResultDialog({
  available,
  candidates,
  checked,
  dispatch,
  draft,
  encounter,
  finalFocus,
  onSubmit,
  readVersion,
  t,
}: {
  readonly available: boolean;
  readonly candidates: readonly EncounterCandidateDto[];
  readonly checked: AdministrativeIntentCheck;
  readonly dispatch: Dispatch<AdministrativeDraftEvent>;
  readonly draft: AdministrativeDraft;
  readonly encounter: EncounterViewDto;
  readonly finalFocus: () => HTMLElement | null;
  readonly onSubmit: (intent: AdministrativeIntent) => void;
  readonly readVersion: number;
  readonly t: Translator;
}) {
  const id = useId();
  const reasonInput = useRef<HTMLTextAreaElement>(null);
  const form = useRef<HTMLDivElement>(null);
  const [reported, setReported] = useState<AdministrativeMissing | null>(null);
  const missing = !checked.ok && checked.missing === reported ? reported : null;
  const errorId = missing ? `${id}-${missing}` : undefined;
  const { input, submission } = draft;
  const pending = submission.status === "pending";
  const decisive = input.kind !== null && input.kind !== "manual_result";
  const acknowledgement = administrativeAcknowledgementRequired(submission) || input.acknowledged;
  const teams = [encounter.home, encounter.away] as const;
  const teamName = (teamId: string) =>
    teams.find((team) => team.teamId === teamId)?.name ?? t("encounter.selection.team.unknown");
  const alert = (keys: readonly AdministrativeMissing[]) =>
    missing && keys.includes(missing) && missing !== "reason" ? (
      <Text id={errorId} role="alert" className={styles.danger}>
        {t(MISSING_COPY[missing])}
      </Text>
    ) : null;

  return (
    <CommandDialog
      available={available}
      description={t("encounter.administrative.description")}
      finalFocus={finalFocus}
      onClose={() => {
        setReported(null);
        dispatch({ type: "close" });
      }}
      onSubmit={() => {
        if (checked.ok) {
          setReported(null);
          onSubmit(checked.intent);
          return;
        }
        setReported(checked.missing);
        if (checked.missing === "reason") reasonInput.current?.focus();
        else
          form.current
            ?.querySelector<HTMLElement>(
              `[data-missing~="${checked.missing}"] :is([role=checkbox], [role=radio], input[type=number])`,
            )
            ?.focus();
      }}
      open={draft.open === "record_administrative_result"}
      readVersion={readVersion}
      submission={submission}
      submitLabel={t("encounter.administrative.submit")}
      t={t}
      title={t("encounter.administrative.title")}
      unknown={submission.status === "unknown"}
    >
      <div ref={form} {...applyStyles(styles.section)}>
        {input.origin ? (
          <Caption>{t(`encounter.administrative.origin.${input.origin.type}`)}</Caption>
        ) : null}
        <fieldset data-missing="kind" {...applyStyles(styles.fieldset)}>
          <legend {...applyStyles(typography.label)}>
            {t("encounter.administrative.kind.label")}
          </legend>
          <ChoiceGroup
            aria-label={t("encounter.administrative.kind.label")}
            aria-describedby={missing === "kind" ? errorId : undefined}
            aria-invalid={missing === "kind"}
            disabled={pending}
            value={input.kind}
            onValueChange={(kind) => {
              if (kind) dispatch({ type: "choose_kind", kind });
            }}
          >
            {ADMINISTRATIVE_RESULT_KINDS.map((kind) => (
              <ChoiceGroupItem className={styles.option} key={kind} value={kind}>
                <span {...applyStyles(styles.optionBody)}>
                  <span {...applyStyles(typography.label)}>
                    {t(`encounter.administrative.kind.${kind}`)}
                  </span>
                  <Caption as="span">{t(`encounter.administrative.kindHelp.${kind}`)}</Caption>
                </span>
              </ChoiceGroupItem>
            ))}
          </ChoiceGroup>
          {alert(["kind"])}
        </fieldset>
        {decisive ? (
          <fieldset data-missing="winner" {...applyStyles(styles.fieldset)}>
            <legend {...applyStyles(typography.label)}>
              {t("encounter.administrative.winner.label")}
            </legend>
            <ChoiceGroup
              aria-label={t("encounter.administrative.winner.label")}
              aria-describedby={missing === "winner" ? errorId : undefined}
              aria-invalid={missing === "winner"}
              className={styles.sides}
              disabled={pending}
              value={input.winningTeamId}
              onValueChange={(teamId) => {
                if (teamId) dispatch({ type: "choose_winner", teamId });
              }}
            >
              {teams.map((team) => (
                <ChoiceGroupItem appearance="pill" key={team.teamId} value={team.teamId}>
                  {team.name}
                </ChoiceGroupItem>
              ))}
            </ChoiceGroup>
            {alert(["winner"])}
          </fieldset>
        ) : null}
        {input.slots.map((slot) => (
          <SlotFields
            candidates={candidates}
            disabled={pending}
            dispatch={dispatch}
            encounter={encounter}
            issue={
              !checked.ok &&
              ("officialSlot" in checked
                ? checked.officialSlot === slot.officialSlot
                : checked.missing === "administrative_slot")
                ? checked
                : null
            }
            errorId={errorId}
            key={slot.officialSlot}
            slot={slot}
            t={t}
            teamName={teamName}
          />
        ))}
        {alert(["score", "provider_match", "administrative_slot", "contradiction"])}
        <Caption>{t("encounter.administrative.metricsNote")}</Caption>
        {acknowledgement ? (
          <div data-missing="acknowledgement" {...applyStyles(styles.check)}>
            <Checkbox
              aria-describedby={missing === "acknowledgement" ? errorId : undefined}
              aria-invalid={missing === "acknowledgement"}
              checked={input.acknowledged}
              disabled={pending}
              id={`${id}-ack`}
              onCheckedChange={(acknowledged) => dispatch({ type: "acknowledge", acknowledged })}
            />
            <label htmlFor={`${id}-ack`} {...applyStyles(typography.label, styles.checkLabel)}>
              {t("encounter.review.dialog.acknowledge")}
            </label>
          </div>
        ) : null}
        {alert(["acknowledgement"])}
        <ReasonField
          disabled={pending}
          help={t("encounter.administrative.reasonHelp")}
          inputRef={reasonInput}
          invalid={missing === "reason"}
          onChange={(text) => dispatch({ type: "edit_reason", text })}
          t={t}
          value={input.reason}
        />
        <div data-missing="confirmation" {...applyStyles(styles.check)}>
          <Checkbox
            aria-describedby={missing === "confirmation" ? errorId : undefined}
            aria-invalid={missing === "confirmation"}
            checked={input.confirmed}
            disabled={pending}
            id={`${id}-confirm`}
            onCheckedChange={(confirmed) => dispatch({ type: "confirm", confirmed })}
          />
          <label htmlFor={`${id}-confirm`} {...applyStyles(typography.label, styles.checkLabel)}>
            {t("encounter.administrative.confirm")}
          </label>
        </div>
        {alert(["confirmation"])}
      </div>
    </CommandDialog>
  );
}

function SlotFields({
  candidates: listed,
  disabled,
  dispatch,
  encounter,
  issue,
  errorId,
  slot,
  t,
  teamName,
}: {
  readonly candidates: readonly EncounterCandidateDto[];
  readonly disabled: boolean;
  readonly dispatch: Dispatch<AdministrativeDraftEvent>;
  readonly encounter: EncounterViewDto;
  readonly issue: Extract<AdministrativeIntentCheck, { ok: false }> | null;
  readonly errorId: string | undefined;
  readonly slot: AdministrativeSlotDraft;
  readonly t: Translator;
  readonly teamName: (teamId: string) => string;
}) {
  const id = useId();
  const manual = useManualResultsContext();
  // A score typed in by hand only counts for the match it was entered for.
  const candidates = manual
    ? listed.filter(
        (candidate) =>
          manual.candidateFor(candidateKey(candidate))?.officialSlot === slot.officialSlot,
      )
    : listed;
  const captionOf = (candidate: EncounterCandidateDto) => {
    const entered = manual?.candidateFor(candidateKey(candidate));
    return entered
      ? capturedBy(entered, encounter.competition.timeZone, t)
      : candidate.reference.externalId;
  };
  const edit = (change: Partial<Omit<AdministrativeSlotDraft, "officialSlot">>) =>
    dispatch({ type: "edit_slot", officialSlot: slot.officialSlot, change });
  const sourceIssue =
    issue?.missing === "administrative_slot" ||
    (issue?.missing === "provider_match" && !candidates.length);
  const matchIssue = issue?.missing === "provider_match" && candidates.length > 0;
  const scoreIssue = (side: "home" | "away") =>
    issue?.missing === "contradiction" || (issue?.missing === "score" && issue.side === side);
  return (
    <fieldset
      data-missing={sourceIssue ? issue.missing : undefined}
      {...applyStyles(styles.fieldset)}
    >
      <legend {...applyStyles(typography.label)}>
        {t("encounter.administrative.slot.label", { slot: slot.officialSlot })}
      </legend>
      <ChoiceGroup
        aria-label={t("encounter.administrative.slot.source")}
        aria-describedby={sourceIssue ? errorId : undefined}
        aria-invalid={sourceIssue && !!errorId}
        className={styles.sides}
        disabled={disabled}
        value={slot.source}
        onValueChange={(source) => {
          if (source) edit({ source });
        }}
      >
        {(["administrative", "provider"] as const).map((source) => (
          <ChoiceGroupItem appearance="pill" key={source} value={source}>
            {t(`encounter.administrative.slot.source.${source}`)}
          </ChoiceGroupItem>
        ))}
      </ChoiceGroup>
      {slot.source === "administrative" ? (
        <div {...applyStyles(styles.scores)}>
          {(["home", "away"] as const).map((side) => (
            <Field
              data-missing={scoreIssue(side) ? issue?.missing : undefined}
              disabled={disabled}
              invalid={scoreIssue(side) && !!errorId}
              key={side}
            >
              <FieldLabel>
                {t("encounter.administrative.slot.goals", {
                  team: teamName(encounter[side].teamId),
                })}
              </FieldLabel>
              <Input
                aria-required="true"
                aria-describedby={scoreIssue(side) ? errorId : undefined}
                aria-invalid={scoreIssue(side) && !!errorId}
                id={`${id}-${side}`}
                inputMode="numeric"
                max={99}
                min={0}
                onChange={(event) =>
                  edit(
                    side === "home"
                      ? { homeGoals: event.target.value }
                      : { awayGoals: event.target.value },
                  )
                }
                type="number"
                value={side === "home" ? slot.homeGoals : slot.awayGoals}
              />
            </Field>
          ))}
        </div>
      ) : candidates.length === 0 ? (
        <Caption>{t("encounter.administrative.slot.matchEmpty")}</Caption>
      ) : (
        <ChoiceGroup
          data-missing={matchIssue ? "provider_match" : undefined}
          aria-describedby={matchIssue ? errorId : undefined}
          aria-invalid={matchIssue && !!errorId}
          aria-label={t("encounter.administrative.slot.match")}
          disabled={disabled}
          value={slot.providerExternalId}
          onValueChange={(externalId) => {
            if (externalId) edit({ providerExternalId: externalId });
          }}
        >
          {candidates.map((candidate) => (
            <ChoiceGroupItem
              className={styles.option}
              key={candidate.reference.externalId}
              value={candidate.reference.externalId}
            >
              <span {...applyStyles(styles.optionBody)}>
                <span {...applyStyles(typography.label)}>
                  {`${candidate.home.name} ${candidate.home.goals}–${candidate.away.goals} ${candidate.away.name}`}
                </span>
                <Caption as="span">{captionOf(candidate)}</Caption>
              </span>
            </ChoiceGroupItem>
          ))}
        </ChoiceGroup>
      )}
    </fieldset>
  );
}
