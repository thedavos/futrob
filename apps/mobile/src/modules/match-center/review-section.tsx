import { useReducer, useState, type Dispatch } from "react";
import { Pressable, View } from "react-native";
import type { OfficialSelectionViewDto } from "@futrob/api-contracts";
import {
  acknowledgementRequired,
  approvableProposals,
  buildOperatorIntent,
  currentReviewWarning,
  EMPTY_OPERATOR_DRAFT,
  flagsFor,
  operatorCommandsFor,
  operatorDraftReducer,
  OPERATOR_COMMANDS,
  readVersionOf,
  REASON_MAX_LENGTH,
  type OperatorCommand,
  type OperatorDraft,
  type OperatorDraftEvent,
  type OperatorIntent,
  type SelectionRead,
} from "@futrob/sdk";
import { theme } from "@/theme/theme";
import { Button, Dialog, ErrorState, Icon, Input, LoadingState, Text } from "@/ui";
import { SectionHeading } from "./match-center-parts";
import {
  History,
  ProposalList,
  ProposalSlots,
  RefreshRow,
  SelectionSummary,
  SubmissionNotice,
  teamNameOf,
  type Ready,
  type Shared,
} from "./selection-record";
import type { ManualSeed } from "./manual-result";
import { canRecordResult, ResultControls } from "./result-controls";
import { useCommandAttempt, type ReviewIntent, type ReviewPanelState } from "./use-match-center";

/** The review panel and rescheduling history share one permission and submission lifecycle. */
export function useOrganizationReview(state: ReviewPanelState) {
  const [draft, dispatch] = useReducer(operatorDraftReducer, EMPTY_OPERATOR_DRAFT);
  const [refused, setRefused] = useState(false);
  const [notice, setNotice] = useState<{ command: ReviewIntent["kind"]; version: number } | null>(
    null,
  );
  if (state.kind === "hidden") return null;
  const read: SelectionRead<ReviewIntent> = refused ? { kind: "forbidden" } : state.read;
  const accepted =
    read.kind === "ready" && notice && readVersionOf(read.view) === notice.version
      ? notice.command
      : null;
  if (read.kind !== "ready") return { read, accepted, draft, dispatch };
  const ready: Ready<ReviewIntent> = {
    ...read,
    submit: async (attempt) => {
      setNotice(null);
      const outcome = await read.submit(attempt);
      if (outcome.ok) {
        setNotice({
          command: attempt.intent.kind,
          version: outcome.receipt?.version ?? attempt.expectedVersion + 1,
        });
      } else if (outcome.failure === "refused") setRefused(true);
      return outcome;
    },
  };
  return { read: ready, accepted, draft, dispatch };
}

export function ReviewSection({
  review,
  covered,
  seed,
  ...shared
}: Shared & {
  readonly covered: boolean;
  /** Scores the operator just typed in, to make official. */
  readonly seed?: ManualSeed | null;
  readonly review: NonNullable<ReturnType<typeof useOrganizationReview>>;
}) {
  const { copy } = shared;
  const { read, accepted, draft, dispatch } = review;
  const heading = covered ? null : (
    <>
      <SectionHeading title={copy.reviewTitle} description={copy.reviewDescription} />
      <Text accessibilityLiveRegion="polite" role="label">
        {accepted ? copy.review[accepted].success : ""}
      </Text>
      {read.kind === "loading" ? <LoadingState label={copy.reviewLoading} rows={2} /> : null}
      {read.kind === "forbidden" ? <Text>{copy.reviewForbidden}</Text> : null}
      {read.kind === "error" ? (
        <ErrorState title={copy.reviewError} retryLabel={copy.retry} onRetry={read.retry} />
      ) : null}
    </>
  );
  return (
    <View style={covered ? { display: "none" } : { gap: theme.spacing[3] }}>
      {heading}
      {read.kind === "ready" ? (
        <ReviewReady
          covered={covered}
          {...shared}
          read={read}
          draft={draft}
          dispatch={dispatch}
          seed={seed}
        />
      ) : null}
    </View>
  );
}

function ReviewReady({
  covered,
  read,
  draft,
  dispatch,
  seed,
  ...shared
}: Shared & {
  readonly covered: boolean;
  readonly seed?: ManualSeed | null;
  readonly read: Ready<ReviewIntent>;
  readonly draft: OperatorDraft;
  readonly dispatch: Dispatch<OperatorDraftEvent>;
}) {
  const { copy } = shared;
  const send = useCommandAttempt<OperatorCommand, OperatorIntent>(dispatch);
  const { view } = read;
  const allowed = operatorCommandsFor(view);
  const readVersion = readVersionOf(view);
  const fresh = !read.refreshing && !read.refreshFailed;
  const record = canRecordResult(shared.view, read);
  const voidId =
    view.allowedActions.includes("void") &&
    (shared.view.approvedResultId === undefined ||
      shared.view.approvedResultId === view.approvedResultId)
      ? view.approvedResultId
      : null;

  function submit(command: OperatorCommand) {
    const checked = buildOperatorIntent(command, view, draft.input, draft.submission);
    if (!checked.ok) return checked.missing;
    if (fresh && allowed.includes(command))
      send(draft.submission, checked.intent, readVersion, read.submit);
    return null;
  }

  // Once official, the typed-in scores must not reopen the dialog if the result is voided later.
  const submitSeeded: typeof read.submit = async (attempt) => {
    const outcome = await read.submit(attempt);
    if (outcome.ok) seed?.clear();
    return outcome;
  };

  const summary = covered ? null : (
    <>
      <RefreshRow
        label={copy.reviewRefresh}
        failed={read.refreshFailed ? copy.reviewRefreshFailed : null}
        read={read}
      />
      <SelectionSummary {...shared} selection={view} />
      {view.proposals.length === 0 ? (
        voidId ? null : (
          <Text role="caption" color="muted-foreground">
            {copy.reviewEmpty}
          </Text>
        )
      ) : (
        <ProposalList {...shared} selection={view} />
      )}
      {allowed.length > 0 ? (
        <View style={{ gap: theme.spacing[2] }}>
          {OPERATOR_COMMANDS.filter((command) => allowed.includes(command)).map((command) => (
            <Button
              key={command}
              disabled={!fresh}
              variant={command === "approve_proposal" ? "primary" : "outline"}
              label={copy.review[command].trigger}
              onPress={() => dispatch({ type: "open", command })}
            />
          ))}
        </View>
      ) : record || voidId ? null : (
        <Text role="caption" color="muted-foreground">
          {copy.reviewNoCommands}
        </Text>
      )}
    </>
  );
  return (
    <>
      {summary}
      {record || voidId ? (
        <ResultControls
          covered={covered}
          {...shared}
          read={seed ? { ...read, submit: submitSeeded } : read}
          voidId={voidId}
          linked={
            seed
              ? {
                  prefill: { kind: "manual_result", winningTeamId: null, origin: null },
                  slots: seed.slots,
                  trigger: copy.review.record_administrative_result.trigger,
                  caption: seed.caption,
                  openOnEntry: true,
                  onClose: seed.clear,
                }
              : undefined
          }
          key={voidId ?? seed?.key ?? "record"}
        />
      ) : null}
      {!covered && draft.open ? (
        <ReviewDialog
          {...shared}
          key={draft.open}
          command={draft.open}
          available={fresh && allowed.includes(draft.open)}
          draft={draft}
          dispatch={dispatch}
          selection={view}
          onSubmit={() => submit(draft.open!)}
        />
      ) : null}
      {!covered ? <History {...shared} selection={view} /> : null}
    </>
  );
}

function ReviewDialog({
  command,
  available,
  draft,
  dispatch,
  selection,
  onSubmit,
  ...shared
}: Shared & {
  readonly command: OperatorCommand;
  readonly available: boolean;
  readonly draft: OperatorDraft;
  readonly dispatch: Dispatch<OperatorDraftEvent>;
  readonly selection: OfficialSelectionViewDto;
  readonly onSubmit: () => "proposal" | "acknowledgement" | "reason" | null;
}) {
  const { copy } = shared;
  const [reported, setMissing] = useState<"proposal" | "acknowledgement" | "reason" | null>(null);
  const missing = currentReviewWarning(reported, command, selection, draft);
  const text = copy.review[command];
  const pending = draft.submission.status === "pending";
  const { input } = draft;
  const approving = command === "approve_proposal";
  const flags = approving ? flagsFor(selection, input.proposalId) : [];
  const needsAck = approving && acknowledgementRequired(selection, input, draft.submission);
  const teamName = teamNameOf(shared.view, copy);

  return (
    <Dialog
      open
      onClose={() => dispatch({ type: "close" })}
      title={text.title}
      description={text.description}
      closeLabel={copy.close}
      actions={
        <>
          <Button
            label={draft.submission.status === "unknown" ? copy.retry : text.submit}
            loading={pending}
            disabled={!available}
            onPress={() => setMissing(onSubmit())}
          />
          <Button
            variant="outline"
            label={copy.cancel}
            disabled={pending}
            onPress={() => dispatch({ type: "close" })}
          />
        </>
      }
    >
      {approving ? (
        <View style={{ gap: theme.spacing[2] }} accessibilityRole="radiogroup">
          <Text role="label">{copy.reviewChoose}</Text>
          {approvableProposals(selection).map((proposal) => {
            const chosen = input.proposalId === proposal.id;
            return (
              <Pressable
                key={proposal.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: chosen, disabled: pending }}
                accessibilityLabel={`${copy.proposalLabel(proposal.sequence, proposal.round)}, ${copy.proposalBy(teamName(proposal.proposingTeamId))}`}
                disabled={pending}
                onPress={() => dispatch({ type: "choose_proposal", proposalId: proposal.id })}
                style={{
                  minHeight: theme.controlHeight,
                  borderRadius: theme.corner.md,
                  borderWidth: 1,
                  borderColor: chosen ? theme.colors.primary : theme.colors.border,
                  padding: theme.spacing[3],
                  gap: theme.spacing[1],
                }}
              >
                <View style={{ flexDirection: "row", gap: theme.spacing[2], alignItems: "center" }}>
                  {chosen ? <Icon name="check" color="primary" size={18} /> : null}
                  <Text role="label">
                    {`${copy.proposalLabel(proposal.sequence, proposal.round)} · ${copy.proposalBy(teamName(proposal.proposingTeamId))}`}
                  </Text>
                </View>
                <ProposalSlots {...shared} proposal={proposal} />
              </Pressable>
            );
          })}
          {missing === "proposal" ? (
            <Text color="danger" accessibilityRole="alert">
              {copy.reviewChooseRequired}
            </Text>
          ) : null}
        </View>
      ) : null}
      {flags.length > 0 ? (
        <View style={{ gap: theme.spacing[1] }}>
          <Text role="label">{copy.reviewFlags}</Text>
          {flags.map((flag) => (
            <Text key={`${flag.code}:${flag.providerMatchRef.externalId}`} color="warning">
              {copy.flag[flag.code](flag.providerMatchRef.externalId)}
            </Text>
          ))}
        </View>
      ) : null}
      {needsAck ? (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: input.acknowledged, disabled: pending }}
          accessibilityLabel={copy.reviewAcknowledge}
          disabled={pending}
          onPress={() => dispatch({ type: "acknowledge", acknowledged: !input.acknowledged })}
          style={{
            minHeight: theme.controlHeight,
            flexDirection: "row",
            alignItems: "center",
            gap: theme.spacing[3],
          }}
        >
          <View
            style={{
              width: 24,
              height: 24,
              borderRadius: theme.corner.sm,
              borderWidth: 1,
              borderColor: input.acknowledged ? theme.colors.primary : theme.colors.input,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {input.acknowledged ? <Icon name="check" color="primary" size={16} /> : null}
          </View>
          <Text style={{ flex: 1 }}>{copy.reviewAcknowledge}</Text>
        </Pressable>
      ) : null}
      {missing === "acknowledgement" ? (
        <Text color="danger" accessibilityRole="alert">
          {copy.reviewAcknowledgeRequired}
        </Text>
      ) : null}
      <Input
        label={copy.reasonLabel}
        hint={copy.reviewReasonHelp}
        error={missing === "reason" ? copy.reasonRequired : null}
        multiline
        maxLength={REASON_MAX_LENGTH}
        value={input.reasons[command]}
        editable={!pending}
        onChangeText={(value) => dispatch({ type: "edit_reason", command, text: value })}
      />
      <SubmissionNotice
        submission={draft.submission}
        copy={copy}
        currentVersion={readVersionOf(selection)}
        available={available}
      />
    </Dialog>
  );
}
