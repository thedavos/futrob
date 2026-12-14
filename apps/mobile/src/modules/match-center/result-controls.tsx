import { useReducer, useState, type ReactNode } from "react";
import {
  ADMINISTRATIVE_COMMAND,
  administrativeAcknowledgementRequired,
  administrativeDraftReducer,
  approvedSourcesOf,
  buildAdministrativeIntent,
  canRecordAdministrativeResult,
  candidateOrientation,
  commandDraftReducer,
  emptyAdministrativeDraft,
  emptyDraft,
  officialStateOf,
  previewApprovedEncounter,
  previewEncounter,
  readVersionOf,
  REASON_MAX_LENGTH,
  referenceKey,
  type AdministrativeCommand,
  type AdministrativeIntent,
  type AdministrativeMissing,
  type AdministrativeInput,
  type AdministrativePrefill,
} from "@futrob/sdk";
import { Button, Dialog, Input, Text } from "@/ui";
import { decisionLabel, ResultChoice, ResultFields } from "./result-fields";
import {
  SeriesLine,
  SlotLines,
  SubmissionNotice,
  teamNameOf,
  type Shared,
  type Ready,
} from "./selection-record";
import { useCommandAttempt, type ReviewIntent, type VoidIntent } from "./use-match-center";

type Props = Shared & { covered: boolean; read: Ready<ReviewIntent> };

export function canRecordResult(encounter: Shared["view"], read: Ready<ReviewIntent>) {
  return (
    !encounter.approvedResultId &&
    !read.view.approvedResultId &&
    canRecordAdministrativeResult(read.view)
  );
}

type Walkover = { readonly requestId: string; readonly winningTeamId: string };

export function WalkoverControl({ requestId, winningTeamId, ...props }: Props & Walkover) {
  const { view, read, copy } = props;
  if (winningTeamId !== view.home.teamId && winningTeamId !== view.away.teamId) return null;
  if (canRecordResult(view, read)) {
    return (
      <RecordControl
        {...props}
        linked={{
          trigger: copy.recordWalkover,
          caption: copy.walkoverOrigin,
          prefill: {
            kind: "walkover",
            winningTeamId,
            origin: { type: "schedule_change_request", id: requestId },
          },
        }}
      />
    );
  }
  if (props.covered) return null;
  // A previous approval can remain in history after a correction or annulment.
  const resultId = read.view.approvedResultId;
  if (!resultId || (view.approvedResultId !== undefined && view.approvedResultId !== resultId))
    return null;
  const origin = read.view.actions.find(
    (action) =>
      action.officialResultId === resultId && action.type === "administrative_result_approved",
  )?.details?.administrative?.origin;
  return origin?.type === "schedule_change_request" && origin.id === requestId ? (
    <Text role="label" accessibilityLiveRegion="polite">
      {copy.walkoverApproved}
    </Text>
  ) : null;
}

export function ResultControls({ voidId, ...props }: Props & { voidId: string | null }) {
  return voidId ? <VoidControl {...props} resultId={voidId} /> : <RecordControl {...props} />;
}

const voidReducer = commandDraftReducer<
  "void",
  VoidIntent,
  string,
  { type: "reason"; text: string }
>("", (_, event) => event.text);

function VoidControl({ read, covered, resultId, ...shared }: Props & { resultId: string }) {
  const { view, copy, candidates } = shared;
  const text = copy.review.void;
  const [draft, dispatch] = useReducer(voidReducer, emptyDraft<"void", VoidIntent, string>(""));
  const [missing, setMissing] = useState(false);
  const send = useCommandAttempt<"void", VoidIntent>(dispatch);
  if (covered) return null;
  const version = readVersionOf(read.view);
  const fresh = !read.refreshing && !read.refreshFailed;
  const pending = draft.submission.status === "pending";
  const approved = approvedSourcesOf(view, read.view, officialStateOf(view, read), candidates);
  const close = () => {
    setMissing(false);
    dispatch({ type: "close" });
  };
  function submit() {
    if (!fresh) return;
    const reason = draft.input.trim();
    if (!reason) {
      setMissing(true);
      return;
    }
    send(
      draft.submission,
      { kind: "void", officialResultId: resultId, reason },
      version,
      read.submit,
    );
  }
  return (
    <>
      <Text role="caption" color="muted-foreground">
        {copy.correctionHint}
      </Text>
      <Button
        variant="destructive"
        disabled={!fresh}
        label={text.trigger}
        onPress={() => dispatch({ type: "open", command: "void" })}
      />
      {draft.open ? (
        <Dialog
          open
          title={text.title}
          closeLabel={copy.close}
          onClose={close}
          actions={
            <>
              <Button
                variant="destructive"
                loading={pending}
                disabled={!fresh}
                label={draft.submission.status === "unknown" ? copy.retry : text.submit}
                onPress={submit}
              />
              <Button variant="outline" disabled={pending} label={copy.cancel} onPress={close} />
            </>
          }
        >
          <Text role="label">
            {view.home.name} {copy.vs} {view.away.name}
          </Text>
          {approved.preview ? (
            <>
              <SlotLines
                {...shared}
                previews={approved.preview.slots}
                sent={approved.proposal?.slots}
              />
              <SeriesLine {...shared} preview={approved.preview} />
            </>
          ) : null}
          <Text>{text.description}</Text>
          <Input
            label={copy.reasonLabel}
            hint={copy.voidReason}
            error={missing && !draft.input.trim() ? copy.reasonRequired : null}
            multiline
            maxLength={REASON_MAX_LENGTH}
            editable={!pending}
            value={draft.input}
            onChangeText={(value) => dispatch({ type: "reason", text: value })}
          />
          <SubmissionNotice
            submission={draft.submission}
            copy={copy}
            currentVersion={version}
            available={fresh}
          />
        </Dialog>
      ) : null}
    </>
  );
}

// Orient provider games first. Manual scores already follow fixture order.
function resultPreview({ view, candidates }: Shared, input: AdministrativeInput) {
  const key = (slot: number) => {
    const pick = input.slots.find((s) => s.officialSlot === slot);
    return pick?.source === "provider" && pick.providerExternalId
      ? referenceKey({ providerKey: "ea-clubs", externalId: pick.providerExternalId })
      : null;
  };
  const assignments = { 1: key(1), 2: key(2) };
  const ea = previewEncounter(view, candidates, assignments);
  const score = [];
  for (const slot of input.slots) {
    if (slot.source === "administrative") {
      score.push({ homeGoals: Number(slot.homeGoals), awayGoals: Number(slot.awayGoals) });
    } else {
      const game = ea.slots.find((s) => s.slot === slot.officialSlot);
      if (game?.kind !== "scored" || !game.candidate || !candidateOrientation(view, game.candidate))
        return null;
      score.push({ homeGoals: game.score.home, awayGoals: game.score.away });
    }
  }
  return previewApprovedEncounter({ ...view, score }, candidates, assignments);
}

type LinkedResult = {
  prefill: AdministrativePrefill;
  trigger: string;
  caption: string;
  openOnEntry?: boolean;
  authorize?: (control: ReactNode) => ReactNode;
  onClose?: () => void;
};

export function RecordControl({
  read,
  covered,
  linked,
  ...shared
}: Props & { linked?: LinkedResult }) {
  const { copy, view } = shared;
  const text = copy.review.record_administrative_result;
  const teams = {
    homeTeamId: view.home.teamId,
    awayTeamId: view.away.teamId,
    officialMatchCount: view.officialMatchCount,
  };
  const prefill = linked?.prefill ?? null;
  const [draft, dispatch] = useReducer(
    administrativeDraftReducer(teams, prefill),
    teams,
    (encounter) => {
      const initial = emptyAdministrativeDraft(encounter, prefill);
      return linked?.openOnEntry
        ? ({ ...initial, open: ADMINISTRATIVE_COMMAND } as const)
        : initial;
    },
  );
  const [reviewVersion, setReviewVersion] = useState<number | null>(null);
  const [reported, setReported] = useState<AdministrativeMissing | null>(null);
  const send = useCommandAttempt<AdministrativeCommand, AdministrativeIntent>(dispatch);
  if (covered) return null;
  const version = readVersionOf(read.view);
  const reviewing = reviewVersion !== null;
  const { input, submission } = draft;
  const checked = buildAdministrativeIntent(input, teams, submission);
  // Reason, acknowledgement and confirmation belong to the review step.
  const required = checked.ok ? null : checked.missing;
  const canPreview =
    !required ||
    required === "reason" ||
    required === "confirmation" ||
    required === "acknowledgement";
  const preview = canPreview ? resultPreview(shared, input) : null;
  const issue = !canPreview || reviewing ? required : preview ? null : "provider_match";
  const missing = reported === issue ? reported : null;
  const pending = submission.status === "pending";
  const fresh = !read.refreshing && !read.refreshFailed;
  const available = fresh && (!reviewing || (version === reviewVersion && !!preview));
  function edit() {
    setReported(null);
    setReviewVersion(null);
    dispatch({ type: "confirm", confirmed: false });
    dispatch({ type: "acknowledge", acknowledged: false });
  }
  function close() {
    if (pending) return;
    edit();
    linked?.onClose?.();
    dispatch({ type: "close" });
  }
  function submit() {
    if (!available) return;
    setReported(issue);
    if (!reviewing) {
      if (preview) setReviewVersion(version);
      return;
    }
    if (checked.ok) send(submission, checked.intent, version, read.submit);
  }
  const label = !reviewing
    ? copy.reviewResult
    : submission.status === "unknown"
      ? copy.retry
      : text.submit;
  const error =
    missing === "reason"
      ? copy.reasonRequired
      : missing === "acknowledgement"
        ? copy.reviewAcknowledgeRequired
        : missing
          ? copy.resultMissing[missing]
          : null;
  const control = (
    <>
      <Button
        variant="outline"
        label={linked?.trigger ?? text.trigger}
        disabled={!fresh}
        onPress={() => {
          setReviewVersion(null);
          setReported(null);
          dispatch({ type: "open", command: ADMINISTRATIVE_COMMAND });
        }}
      />
      {draft.open ? (
        <Dialog
          open
          title={reviewing ? copy.reviewResult : text.title}
          closeLabel={copy.close}
          onClose={close}
          actions={
            <>
              {error ? (
                <Text color="danger" accessibilityRole="alert" accessibilityLiveRegion="assertive">
                  {error}
                </Text>
              ) : null}
              <SubmissionNotice
                submission={submission}
                copy={copy}
                currentVersion={version}
                available={available}
              />
              <Button label={label} loading={pending} disabled={!available} onPress={submit} />
              <Button
                variant="outline"
                disabled={pending}
                label={reviewing ? copy.editResult : copy.cancel}
                onPress={reviewing ? edit : close}
              />
            </>
          }
        >
          <Text role="label">
            {view.home.name} {copy.vs} {view.away.name}
          </Text>
          {(reviewing || linked) && input.kind ? (
            <Text role="label">
              {decisionLabel(copy, input.kind)}
              {input.winningTeamId ? ` · ${teamNameOf(view, copy)(input.winningTeamId)}` : ""}
            </Text>
          ) : null}
          {linked ? <Text role="caption">{linked.caption}</Text> : null}
          {reviewing ? (
            <>
              {preview ? (
                <>
                  <SlotLines {...shared} previews={preview.slots} />
                  <SeriesLine {...shared} preview={preview} />
                </>
              ) : null}
              {input.slots.some((slot) => slot.source === "administrative") ? (
                <Text role="caption">{copy.metricsNote}</Text>
              ) : null}
              <Input
                label={copy.reasonLabel}
                hint={copy.adminReason}
                value={input.reason}
                editable={!pending}
                maxLength={REASON_MAX_LENGTH}
                multiline
                onChangeText={(value) => dispatch({ type: "edit_reason", text: value })}
              />
              {administrativeAcknowledgementRequired(submission) ? (
                <ResultChoice
                  checkbox
                  label={copy.reviewAcknowledge}
                  selected={input.acknowledged}
                  disabled={pending}
                  onPress={() =>
                    dispatch({ type: "acknowledge", acknowledged: !input.acknowledged })
                  }
                />
              ) : null}
              <ResultChoice
                checkbox
                label={copy.confirmResult}
                selected={input.confirmed}
                disabled={pending}
                onPress={() => dispatch({ type: "confirm", confirmed: !input.confirmed })}
              />
            </>
          ) : (
            <>
              {!linked ? <Text>{text.description}</Text> : null}
              <ResultFields {...shared} input={input} dispatch={dispatch} />
            </>
          )}
        </Dialog>
      ) : null}
    </>
  );
  return linked?.authorize ? linked.authorize(control) : control;
}
