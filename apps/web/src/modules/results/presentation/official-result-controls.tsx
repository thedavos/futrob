"use client";

import { useId, useReducer, useRef, useState, type RefObject } from "react";
import type { EncounterCandidateDto, EncounterViewDto } from "@futrob/api-contracts";
import {
  ADMINISTRATIVE_COMMAND,
  administrativeDraftReducer,
  buildAdministrativeIntent,
  canRecordAdministrativeResult,
  emptyAdministrativeDraft,
  FutrobApiError,
  type AdministrativeCommand,
  type AdministrativeDraft,
  type AdministrativeEncounter,
  type AdministrativeIntent,
} from "@futrob/sdk";
import { applyStyles, Button, Text } from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { administrativePrefillFor, type AdministrativeEntry } from "./administrative-entry.ts";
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

/**
 * Administrative result and void for an operator (#356). The administrative draft opens on
 * its own when an entry point (a reschedule closed as walkover, a sanction) linked here.
 */
export function OfficialResultControls({
  candidates,
  encounter,
  entry,
  heading,
  onInteract,
  read,
  t,
  voidResult,
}: {
  readonly candidates: readonly EncounterCandidateDto[];
  readonly encounter: EncounterViewDto;
  readonly entry: AdministrativeEntry | null;
  readonly heading: RefObject<HTMLHeadingElement | null>;
  readonly onInteract?: () => void;
  readonly read: ReadyRead<AdministrativeIntent>;
  readonly t: Translator;
  readonly voidResult?: VoidOfficialResult;
}) {
  const teams: AdministrativeEncounter = {
    homeTeamId: encounter.home.teamId,
    awayTeamId: encounter.away.teamId,
    officialMatchCount: encounter.officialMatchCount,
  };
  const actions = officialResultActionsOf(read.view, voidResult);
  const [reducer] = useState(() =>
    administrativeDraftReducer(teams, administrativePrefillFor(entry, teams)),
  );
  const [draft, dispatch] = useReducer(reducer, null, (): AdministrativeDraft => {
    const prefill = administrativePrefillFor(entry, teams);
    const empty = emptyAdministrativeDraft(teams, prefill);
    return prefill ? { ...empty, open: ADMINISTRATIVE_COMMAND } : empty;
  });
  const send = useCommandAttempt<AdministrativeCommand, AdministrativeIntent>(dispatch);
  const trigger = useRef<HTMLButtonElement>(null);
  const [voiding, setVoiding] = useState(false);
  const [voided, setVoided] = useState(false);
  const voidTrigger = useRef<HTMLButtonElement>(null);
  const readVersion = readVersionOf(read.view);

  return (
    <>
      <Text aria-live="polite" as="p" role="status" tone="default" weight="medium">
        {draft.accepted ? t("encounter.administrative.success") : ""}
        {voided ? t("encounter.void.success") : ""}
      </Text>
      {actions.record || actions.void ? (
        <div {...applyStyles(styles.actions)}>
          {actions.record ? (
            <Button
              ref={trigger}
              variant="outline"
              onClick={() => {
                onInteract?.();
                setVoided(false);
                dispatch({ type: "open", command: ADMINISTRATIVE_COMMAND });
              }}
            >
              {t("encounter.administrative.trigger")}
            </Button>
          ) : null}
          {actions.void ? (
            <Button
              ref={voidTrigger}
              variant="destructive"
              onClick={() => {
                onInteract?.();
                setVoided(false);
                setVoiding(true);
              }}
            >
              {t("encounter.void.trigger")}
            </Button>
          ) : null}
        </div>
      ) : null}
      <AdministrativeResultDialog
        available={actions.record}
        candidates={candidates}
        dispatch={dispatch}
        draft={draft}
        encounter={encounter}
        finalFocus={() => (trigger.current?.isConnected ? trigger.current : heading.current)}
        onSubmit={() => {
          const checked = buildAdministrativeIntent(draft.input, teams, draft.submission);
          if (!checked.ok) return checked.missing;
          if (actions.record) send(draft.submission, checked.intent, readVersion, read.submit);
          return null;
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
            setVoided(true);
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
          invalid={missingReason}
          onChange={setReason}
          t={t}
          value={reason}
        />
      </div>
    </CommandDialog>
  );
}
