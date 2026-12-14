import { useState, type Dispatch } from "react";
import { View } from "react-native";
import type { OfficialSelectionProposalDto, OfficialSelectionViewDto } from "@futrob/api-contracts";
import {
  buildTeamIntent,
  currentProposalOf,
  currentSelectionCommand,
  needsReason,
  needsSlots,
  readVersionOf,
  REASON_MAX_LENGTH,
  selectionsFor,
  type EncounterPreview,
  type SelectionRead,
  type TeamCommand,
  type TeamDraft,
  type TeamDraftEvent,
  type TeamIntent,
} from "@futrob/sdk";
import { theme } from "@/theme/theme";
import { Button, Dialog, ErrorState, Input, LoadingState, Tabs, Text } from "@/ui";
import type { MatchDecision } from "./match-decision";
import { SectionHeading } from "./match-center-parts";
import {
  History,
  ProposalList,
  ProposalSlots,
  SlotLines,
  SeriesLine,
  RefreshRow,
  SelectionSummary,
  SubmissionNotice,
  type Ready,
  type Shared,
} from "./selection-record";
import { useCommandAttempt, type TeamPanelState } from "./use-match-center";

export function TeamSelectionSection({
  state,
  draft,
  dispatch,
  decision,
  ...shared
}: Shared & {
  readonly state: TeamPanelState;
  readonly draft: TeamDraft;
  readonly dispatch: Dispatch<TeamDraftEvent>;
  readonly decision: MatchDecision;
}) {
  const { view, copy } = shared;
  if (state.kind === "hidden") return null;
  // A refused command means the server no longer lets this actor speak for the Team.
  const read: SelectionRead<TeamIntent> =
    draft.submission.status === "refused" ? { kind: "forbidden" } : state.read;
  const accepted = currentSelectionCommand(draft, read);
  return (
    <View style={{ gap: theme.spacing[3] }}>
      <SectionHeading title={copy.selectionTitle} description={copy.selectionDescription} />
      <Text accessibilityLiveRegion="polite" role="label">
        {accepted === "open_dispute" && draft.receipt?.existingCase
          ? copy.existingDispute
          : accepted
            ? copy.command[accepted].success
            : ""}
      </Text>
      {state.sides.length < 2 ? (
        <Text role="label">{`${copy.actingAs}: ${view[state.side].name}`}</Text>
      ) : (
        <View style={{ gap: theme.spacing[2] }}>
          <Text role="label">{copy.actingAs}</Text>
          <Tabs
            label={copy.actingAs}
            variant="pills"
            value={state.side}
            onChange={state.choose}
            items={state.sides.map((side) => ({ id: side, label: view[side].name }))}
          />
        </View>
      )}
      {state.resolve === "checking" ? (
        <LoadingState label={copy.selectionLoading} rows={1} />
      ) : null}
      {state.resolve === "denied" || state.resolve === "failed" ? (
        <Text color="warning" accessibilityRole="alert">
          {state.resolve === "denied" ? copy.resolveDenied : copy.resolveFailed}
        </Text>
      ) : null}
      {read.kind === "loading" ? <LoadingState label={copy.selectionLoading} rows={2} /> : null}
      {read.kind === "forbidden" ? <Text>{copy.selectionForbidden}</Text> : null}
      {read.kind === "error" ? (
        <ErrorState title={copy.selectionError} retryLabel={copy.retry} onRetry={read.retry} />
      ) : null}
      {read.kind === "ready" ? (
        <TeamReady {...shared} read={read} draft={draft} dispatch={dispatch} decision={decision} />
      ) : null}
    </View>
  );
}

function TeamReady({
  read,
  draft,
  dispatch,
  decision,

  ...shared
}: Shared & {
  readonly read: Ready<TeamIntent>;
  readonly draft: TeamDraft;
  readonly dispatch: Dispatch<TeamDraftEvent>;
  readonly decision: MatchDecision;
}) {
  const { view: encounter, copy, candidates } = shared;
  const send = useCommandAttempt<TeamCommand, TeamIntent>(dispatch);
  const { view } = read;
  const { allowed, primary, available, preview } = decision;
  const target = currentProposalOf(view);
  const readVersion = readVersionOf(view);

  function submit(command: TeamCommand) {
    const checked = buildTeamIntent(command, {
      proposalId: target?.id ?? null,
      selections: selectionsFor(encounter, candidates, draft.input.assignments),
      reason: needsReason(command) ? draft.input.reasons[command] : "",
    });
    if (!checked.ok) return checked.missing;
    if (available(command)) send(draft.submission, checked.intent, readVersion, read.submit);
    return null;
  }

  return (
    <>
      <RefreshRow
        label={copy.selectionRefresh}
        failed={read.refreshFailed ? copy.selectionRefreshFailed : null}
        read={read}
      />
      <SelectionSummary {...shared} selection={view} />
      {view.selection === null ? (
        <View style={{ gap: theme.spacing[1] }}>
          <Text role="label">{copy.selectionEmptyTitle}</Text>
          <Text role="caption" color="muted-foreground">
            {copy.selectionEmptyDescription}
          </Text>
        </View>
      ) : null}
      <ProposalList {...shared} selection={view} />
      {allowed.length > 0 ? (
        <View style={{ gap: theme.spacing[2] }}>
          {allowed
            .filter(
              (command) =>
                command !== primary &&
                !(primary === "propose_alternative" && command === "confirm"),
            )
            .map((command) => (
              <Button
                key={command}
                disabled={!available(command)}
                variant="outline"
                label={copy.command[command].trigger}
                onPress={() => dispatch({ type: "open", command })}
              />
            ))}
        </View>
      ) : (
        <Text role="caption" color="muted-foreground">
          {copy.noCommands}
        </Text>
      )}
      {draft.open ? (
        <TeamCommandDialog
          {...shared}
          key={draft.open}
          command={draft.open}
          available={available(draft.open)}
          same={decision.same}
          draft={draft}
          dispatch={dispatch}
          preview={preview}
          target={target}
          selection={view}
          onSubmit={() => submit(draft.open!)}
        />
      ) : null}
      <History {...shared} selection={view} />
    </>
  );
}

function TeamCommandDialog({
  command,
  same,
  available,
  draft,
  dispatch,
  preview,
  target,
  selection,
  onSubmit,
  ...shared
}: Shared & {
  readonly command: TeamCommand;
  readonly available: boolean;
  readonly same: boolean;
  readonly draft: TeamDraft;
  readonly dispatch: Dispatch<TeamDraftEvent>;
  readonly preview: EncounterPreview;
  readonly target: OfficialSelectionProposalDto | null;
  readonly selection: OfficialSelectionViewDto;
  readonly onSubmit: () => "slots" | "reason" | "proposal" | null;
}) {
  const { copy } = shared;
  const [missing, setMissing] = useState<"slots" | "reason" | "proposal" | null>(null);
  const text = copy.command[command];
  const pending = draft.submission.status === "pending";
  const responds = command !== "propose" && command !== "open_dispute";

  return (
    <Dialog
      open
      onClose={() => dispatch({ type: "close" })}
      title={text.title}
      description={
        command === "propose_alternative"
          ? same
            ? copy.sameAlternative
            : copy.differentAlternative
          : text.description
      }
      closeLabel={copy.close}
      actions={
        <>
          <Button
            label={draft.submission.status === "unknown" ? copy.retry : text.submit}
            loading={pending}
            disabled={!available}
            variant={command === "reject" || command === "open_dispute" ? "destructive" : "primary"}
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
      {responds && target ? (
        <View style={{ gap: theme.spacing[1] }}>
          <Text role="label">{copy.dialogTarget}</Text>
          <ProposalSlots {...shared} proposal={target} />
        </View>
      ) : null}
      {needsSlots(command) ? (
        <View style={{ gap: theme.spacing[1] }}>
          <Text role="label">{copy.dialogSlots}</Text>
          <SlotLines {...shared} previews={preview.slots} />
          <SeriesLine {...shared} preview={preview} />
          {missing === "slots" && preview.slots.some((slot) => slot.kind !== "scored") ? (
            <Text color="danger" accessibilityRole="alert">
              {copy.dialogSlotsIncomplete}
            </Text>
          ) : null}
        </View>
      ) : null}
      {needsReason(command) ? (
        <Input
          label={copy.reasonLabel}
          hint={copy.reasonHelp}
          error={
            missing === "reason" && !draft.input.reasons[command].trim()
              ? copy.reasonRequired
              : null
          }
          multiline
          maxLength={REASON_MAX_LENGTH}
          value={draft.input.reasons[command]}
          editable={!pending}
          onChangeText={(text) => dispatch({ type: "edit_reason", command, text })}
        />
      ) : null}
      <SubmissionNotice
        submission={draft.submission}
        copy={copy}
        currentVersion={readVersionOf(selection)}
        available={available}
      />
    </Dialog>
  );
}
