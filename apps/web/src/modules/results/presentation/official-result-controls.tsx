"use client";

import { useId, useReducer, useRef, useState, type RefObject } from "react";
import type { EncounterCandidateDto, EncounterViewDto } from "@futrob/api-contracts";
import {
  ADMINISTRATIVE_COMMAND,
  administrativeDraftReducer,
  assignmentsOf,
  buildAdministrativeIntent,
  canRecordAdministrativeResult,
  emptyAdministrativeDraft,
  FutrobApiError,
  type AdministrativeCommand,
  type AdministrativeDraft,
  type AdministrativeEncounter,
  type AdministrativeIntent,
  type AdministrativeIntentCheck,
} from "@futrob/sdk";
import { GavelIcon, ProhibitIcon } from "@phosphor-icons/react";
import { review } from "./encounter-review.styles.ts";
import {
  applyStyles,
  Button,
  Caption,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Text,
} from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { administrativePrefillFor, type AdministrativeEntry } from "./administrative-entry.ts";
import { SanctionEntryCheck } from "./sanction-entry-check.tsx";
import { encounterFormats } from "./encounter-parts.tsx";
import { ManualCaptureForm } from "./manual-capture-form.tsx";
import { useManualResultsContext } from "./manual-results-context.tsx";
import { styles as manualStyles } from "./manual-results.styles.ts";
import { AdministrativeResultDialog } from "./administrative-result-dialog.tsx";
import { CommandDialog, ReasonField } from "./selection-command-dialog.tsx";
import { readVersionOf, type SelectionRead, type Submission } from "./selection-draft.ts";
import { styles } from "./selection.styles.ts";
import { useCommandAttempt } from "./use-command-attempt.ts";

type ReadyRead<Intent> = Extract<SelectionRead<Intent>, { kind: "ready" }>;

/**
 * Voids the approved result and refreshes every Encounter view; rejects with the API error.
 * Voiding is idempotent in the API, so an unknown outcome is safe to send again.
 */
export type VoidOfficialResult = (officialResultId: string, reason: string) => Promise<void>;

/** What the operator can still do with the official result itself, beyond the dispute. */
export function officialResultActionsOf(
  view: ReadyRead<unknown>["view"],
  voidResult?: VoidOfficialResult,
) {
  return {
    record: canRecordAdministrativeResult(view),
    void:
      voidResult !== undefined &&
      view.allowedActions.includes("void") &&
      view.approvedResultId !== null,
  };
}

type ControlsProps = {
  readonly candidates: readonly EncounterCandidateDto[];
  readonly encounter: EncounterViewDto;
  readonly entry: AdministrativeEntry | null;
  readonly heading: RefObject<HTMLHeadingElement | null>;
  readonly onInteract?: () => void;
  readonly read: ReadyRead<AdministrativeIntent>;
  readonly t: Translator;
  readonly voidResult?: VoidOfficialResult;
};

/** The SDK names EA as the provider of a chosen match; a manual one names its own. */
function withManualReferences(check: AdministrativeIntentCheck): AdministrativeIntentCheck {
  if (!check.ok) return check;
  const { intent } = check;
  return {
    ok: true,
    intent: {
      ...intent,
      request: {
        ...intent.request,
        slots: intent.request.slots.map((slot) =>
          slot.source === "provider"
            ? { ...slot, providerMatchRef: { ...slot.providerMatchRef, providerKey: "manual" } }
            : slot,
        ),
      },
    },
  };
}

/** The parent keys this component by entry. A later annulment must not replay the URL. */
export function OfficialResultControls(props: ControlsProps) {
  const { entry, encounter, read, t } = props;
  const recordable =
    canRecordAdministrativeResult(read.view) &&
    !read.view.approvedResultId &&
    !encounter.approvedResultId;
  const [requested] = useState(() => (recordable ? entry : null));
  if (requested?.kind === "administrative_defeat" || requested?.origin?.type === "sanction") {
    return (
      <SanctionEntryCheck encounter={encounter} entry={requested} t={t}>
        {(validated) => <ResultControls {...props} entry={recordable ? validated : null} />}
      </SanctionEntryCheck>
    );
  }
  return <ResultControls {...props} entry={requested} />;
}

function ResultControls({
  candidates,
  encounter,
  entry,
  heading,
  onInteract,
  read,
  t,
  voidResult,
}: ControlsProps) {
  const teams: AdministrativeEncounter = {
    homeTeamId: encounter.home.teamId,
    awayTeamId: encounter.away.teamId,
    officialMatchCount: encounter.officialMatchCount,
  };
  const actions = officialResultActionsOf(read.view, voidResult);
  const manual = useManualResultsContext();
  const answered = read.view.proposals.find(
    ({ id }) => id === read.view.selection?.currentProposalId,
  );
  // A completed sanction is consumed. A later correction starts with a clean draft.
  const [reducer] = useState(() =>
    administrativeDraftReducer(
      teams,
      entry?.origin?.type === "sanction" ? null : administrativePrefillFor(entry, teams),
    ),
  );
  const [draft, dispatch] = useReducer(reducer, null, (): AdministrativeDraft => {
    const prefill = administrativePrefillFor(entry, teams);
    const empty = emptyAdministrativeDraft(teams, prefill);
    return prefill ? { ...empty, open: ADMINISTRATIVE_COMMAND } : empty;
  });
  const checked = buildAdministrativeIntent(draft.input, teams, draft.submission);
  const send = useCommandAttempt<AdministrativeCommand, AdministrativeIntent>(dispatch);
  const trigger = useRef<HTMLButtonElement>(null);
  const [voiding, setVoiding] = useState(false);
  const [notice, setNotice] = useState<{
    readonly command: "administrative" | "void";
    readonly fromVersion: number;
  } | null>(null);
  const voidTrigger = useRef<HTMLButtonElement>(null);
  const readVersion = readVersionOf(read.view);
  // A confirmed command advances the selection once. Its readback may arrive
  // before or after the response, but a later decision supersedes the notice.
  const currentNotice =
    notice && (readVersion === notice.fromVersion || readVersion === notice.fromVersion + 1)
      ? notice.command
      : null;

  return (
    <>
      <Text
        aria-live="polite"
        className={review.emptyStatus}
        as="p"
        role="status"
        tone="default"
        weight="medium"
      >
        {currentNotice ? t(`encounter.${currentNotice}.success`) : ""}
      </Text>
      {actions.record || actions.void ? (
        <div {...applyStyles(styles.actions)}>
          {actions.record ? (
            <Button
              dense
              className={review.command}
              ref={trigger}
              variant="outline"
              onClick={() => {
                onInteract?.();
                setNotice(null);
                dispatch({ type: "open", command: ADMINISTRATIVE_COMMAND });
              }}
            >
              <GavelIcon aria-hidden /> {t("encounter.administrative.trigger")}
            </Button>
          ) : null}
          {actions.void ? (
            <Button
              dense
              className={review.command}
              ref={voidTrigger}
              destructiveTrigger
              aria-haspopup="dialog"
              variant="destructive"
              onClick={() => {
                onInteract?.();
                setNotice(null);
                setVoiding(true);
              }}
            >
              <ProhibitIcon aria-hidden /> {t("encounter.void.trigger")}
            </Button>
          ) : null}
        </div>
      ) : null}
      {manual?.data && actions.record ? (
        <Collapsible>
          <CollapsibleTrigger>{t("encounter.manual.form.operator")}</CollapsibleTrigger>
          <CollapsibleContent>
            <div {...applyStyles(manualStyles.operator)}>
              <Caption>{t("encounter.manual.form.operatorDescription")}</Caption>
              <ManualCaptureForm
                actor={{ teamId: null }}
                answering={answered ? assignmentsOf(answered.slots) : null}
                data={manual.data}
                formats={encounterFormats(t.locale, encounter.competition.timeZone)}
                label={t("encounter.manual.form.operator")}
                manual={manual}
                submitLabel={t("encounter.manual.form.operatorSubmit")}
                onInteract={onInteract}
                onCaptured={(captured) => {
                  setNotice(null);
                  dispatch({ type: "choose_kind", kind: "manual_result" });
                  for (const { officialSlot, reference } of captured) {
                    dispatch({
                      type: "edit_slot",
                      officialSlot,
                      change: { source: "provider", providerExternalId: reference.externalId },
                    });
                  }
                  dispatch({ type: "open", command: ADMINISTRATIVE_COMMAND });
                }}
              />
            </div>
          </CollapsibleContent>
        </Collapsible>
      ) : null}
      <AdministrativeResultDialog
        available={actions.record}
        candidates={candidates}
        checked={manual ? withManualReferences(checked) : checked}
        dispatch={dispatch}
        draft={draft}
        encounter={encounter}
        finalFocus={() => (trigger.current?.isConnected ? trigger.current : heading.current)}
        onSubmit={(intent) => {
          if (actions.record) {
            onInteract?.();
            send(draft.submission, intent, readVersion, async (attempt) => {
              const outcome = await read.submit(attempt);
              if (outcome.ok) {
                setNotice({ command: "administrative", fromVersion: attempt.expectedVersion });
              }
              return outcome;
            });
          }
        }}
        readVersion={readVersion}
        t={t}
      />
      {read.view.approvedResultId && voidResult ? (
        <VoidResultDialog
          available={actions.void}
          finalFocus={() =>
            voidTrigger.current?.isConnected ? voidTrigger.current : heading.current
          }
          officialResultId={read.view.approvedResultId}
          onClose={() => setVoiding(false)}
          onVoided={() => {
            setVoiding(false);
            setNotice({ command: "void", fromVersion: readVersion });
            read.refresh();
          }}
          open={voiding}
          t={t}
          voidResult={voidResult}
        />
      ) : null}
    </>
  );
}

const VOID_ATTEMPT = { intent: null, expectedVersion: 0, commandKey: "void" } as const;

function VoidResultDialog({
  available,
  finalFocus,
  officialResultId,
  onClose,
  onVoided,
  open,
  t,
  voidResult,
}: {
  readonly available: boolean;
  readonly finalFocus: () => HTMLElement | null;
  readonly officialResultId: string;
  readonly onClose: () => void;
  readonly onVoided: () => void;
  readonly open: boolean;
  readonly t: Translator;
  readonly voidResult: VoidOfficialResult;
}) {
  const id = useId();
  const reasonInput = useRef<HTMLTextAreaElement>(null);
  const [reason, setReason] = useState("");
  const [missingReason, setMissingReason] = useState(false);
  const [submission, setSubmission] = useState<Submission<null>>({ status: "idle" });

  async function submit() {
    const trimmed = reason.trim();
    if (!trimmed) {
      setMissingReason(true);
      reasonInput.current?.focus();
      return;
    }
    setMissingReason(false);
    setSubmission({ status: "pending", attempt: VOID_ATTEMPT });
    try {
      await voidResult(officialResultId, trimmed);
    } catch (error) {
      if (!(error instanceof FutrobApiError) || error.status >= 500) {
        setSubmission({ status: "unknown", attempt: VOID_ATTEMPT });
      } else if ([401, 403, 404].includes(error.status)) {
        setSubmission({ status: "refused" });
      } else {
        setSubmission({ status: "invalid", code: error.code });
      }
      return;
    }
    setReason("");
    setSubmission({ status: "idle" });
    onVoided();
  }

  return (
    <CommandDialog
      available={available && submission.status !== "refused"}
      description={t("encounter.void.description")}
      finalFocus={finalFocus}
      onClose={() => {
        setMissingReason(false);
        if (submission.status !== "unknown") setSubmission({ status: "idle" });
        onClose();
      }}
      onSubmit={() => void submit()}
      open={open}
      readVersion={0}
      submission={submission}
      submitLabel={t("encounter.void.submit")}
      t={t}
      title={t("encounter.void.title")}
      unknown={submission.status === "unknown"}
    >
      <div id={`${id}-void`}>
        <ReasonField
          disabled={submission.status === "pending"}
          help={t("encounter.void.reasonHelp")}
          inputRef={reasonInput}
          invalid={missingReason && !reason.trim()}
          onChange={setReason}
          t={t}
          value={reason}
        />
      </div>
    </CommandDialog>
  );
}
