import { useState } from "react";
import { View } from "react-native";
import type {
  EncounterViewDto,
  ListManualCandidatesResponse,
  ManualCandidateDto,
} from "@futrob/api-contracts";
import type { OfficialSlot, SlotAssignments } from "@futrob/sdk";
import { theme } from "@/theme/theme";
import { Button, Card, EmptyState, ErrorState, Input, Text } from "@/ui";
import type { ManualCopy } from "./manual-copy";
import {
  buildManualSlots,
  EMPTY_MANUAL_SLOT,
  MANUAL_STATS,
  manualCaptureOpensAt,
  manualPlayerName,
  manualStartingPoint,
  type ManualDraft,
  type ManualDraftEvent,
  type ManualIssue,
  type ManualSlotDraft,
} from "./manual-result";
import type { MatchCenterCopy } from "./match-center-copy";
import { SectionHeading } from "./match-center-parts";
import { ResultChoice } from "./result-fields";
import type { ManualCapture } from "./use-manual-capture";
import type { ManualState } from "./use-match-center";

/** Who may type a score in now: a Team's representative, an operator, or nobody. */
export type ManualAuthor =
  | { readonly kind: "team"; readonly teamId: string; readonly answering: boolean }
  | { readonly kind: "operator" };

/**
 * Where a `manual` competition gets its results, in place of the EA candidates. Saving only
 * creates candidates: `onCaptured` hands them to the proposal or the administrative result.
 */
export function ManualCaptureSection({
  state,
  author,
  settled,
  capture,
  proposed,
  onCaptured,
  ...shared
}: {
  readonly state: ManualState;
  readonly author: ManualAuthor | null;
  /** The result is already official. */
  readonly settled: boolean;
  readonly capture: ManualCapture;
  readonly proposed: SlotAssignments;
  readonly onCaptured: (candidates: readonly ManualCandidateDto[]) => void;
  readonly view: EncounterViewDto;
  readonly copy: MatchCenterCopy;
  readonly manualCopy: ManualCopy;
  readonly at: (iso: string) => string;
}) {
  const { copy, manualCopy: text, at } = shared;
  const [reported, setReported] = useState(false);
  if (state.kind === "forbidden") {
    return settled ? null : (
      <Text role="caption" color="muted-foreground">
        {text.forbidden}
      </Text>
    );
  }
  if (state.kind === "error") {
    return (
      <ErrorState
        title={text.error}
        description={text.errorDescription}
        retryLabel={copy.retry}
        onRetry={state.retry}
        retrying={state.retrying}
      />
    );
  }
  if (!author) return null;
  const { data } = state;
  const opensAt = manualCaptureOpensAt(data.slots, state.readAt);
  if (opensAt) {
    return (
      <EmptyState
        title={text.earlyTitle}
        description={text.earlyDescription(at(opensAt))}
        action={
          <Button
            variant="outline"
            label={text.check}
            loading={state.refreshing}
            onPress={state.refresh}
          />
        }
      />
    );
  }
  // A first proposal is the Team's main task; everyone else opens the form when they need it.
  const open = capture.open ?? (author.kind === "team" && !author.answering);
  if (!open) {
    return (
      <Button
        variant="outline"
        label={author.kind === "team" ? text.openTeam : text.openOperator}
        accessibilityState={{ expanded: false }}
        onPress={() => capture.setOpen(true)}
      />
    );
  }
  const start = manualStartingPoint(data, proposed);
  const checked = buildManualSlots(capture.draft, data);
  const issue = reported && !checked.ok ? checked.issue : null;
  function submit() {
    setReported(!checked.ok);
    if (!checked.ok || capture.pending) return;
    capture.capture(
      { actingTeamId: author?.kind === "team" ? author.teamId : null, slots: checked.slots },
      { onSuccess: ({ candidates }) => onCaptured(candidates) },
    );
  }
  const edit = (event: ManualDraftEvent) => {
    if (capture.failure) capture.clearFailure();
    capture.dispatch(event);
  };
  return (
    <Card>
      <SectionHeading
        title={text.title}
        description={
          data.playerStatsEnabled
            ? `${text.description} ${text.statsDescription}`
            : text.description
        }
      />
      {start ? (
        <Button
          variant="outline"
          label={text.fill}
          disabled={capture.pending}
          onPress={() => edit({ type: "fill", candidates: start })}
        />
      ) : null}
      {data.slots.map(({ officialSlot, scheduledStartAt }) => (
        <SlotForm
          key={officialSlot}
          {...shared}
          slot={officialSlot}
          kickoff={at(scheduledStartAt)}
          data={data}
          draft={capture.draft}
          issue={issue?.slot === officialSlot ? issue : null}
          disabled={capture.pending}
          onEdit={edit}
        />
      ))}
      {capture.failure ? (
        <Text color="danger" accessibilityRole="alert" accessibilityLiveRegion="assertive">
          {capture.failure.kind === "unknown" ? text.unknown : text.failure(capture.failure.code)}
        </Text>
      ) : null}
      <Button
        label={
          capture.failure?.kind === "unknown"
            ? copy.retry
            : author.kind === "team"
              ? text.submitTeam
              : text.submitOperator
        }
        loading={capture.pending}
        // A read already on its way would come back without the score saved meanwhile.
        disabled={state.refreshing}
        onPress={submit}
      />
      <Text role="caption" color="muted-foreground">
        {text.note}
      </Text>
      {author.kind === "operator" || author.answering ? (
        <Button
          variant="ghost"
          label={text.hide}
          disabled={capture.pending}
          accessibilityState={{ expanded: true }}
          onPress={() => capture.setOpen(false)}
        />
      ) : null}
    </Card>
  );
}

type SlotProps = {
  readonly slot: OfficialSlot;
  readonly data: ListManualCandidatesResponse;
  readonly copy: MatchCenterCopy;
  readonly manualCopy: ManualCopy;
  readonly disabled: boolean;
  readonly onEdit: (event: ManualDraftEvent) => void;
};

function SlotForm({
  kickoff,
  draft,
  issue,
  view,
  at: _at,
  ...props
}: SlotProps & {
  readonly kickoff: string;
  readonly draft: ManualDraft;
  readonly issue: ManualIssue | null;
  readonly view: EncounterViewDto;
  readonly at: (iso: string) => string;
}) {
  const { slot, data, copy, manualCopy: text, disabled, onEdit } = props;
  const title = copy.slot(slot);
  const value = draft[slot] ?? EMPTY_MANUAL_SLOT;
  return (
    <View style={{ gap: theme.spacing[3] }}>
      <Text role="label" accessibilityRole="header">
        {text.slotStart(title, kickoff)}
      </Text>
      <View style={{ flexDirection: "row", gap: theme.spacing[2], alignItems: "flex-end" }}>
        {(["home", "away"] as const).map((side) => {
          const label = copy.goalsFor(view[side].name);
          return (
            <View key={side} style={{ flex: 1 }}>
              <Input
                label={label}
                accessibilityLabel={`${title} · ${label}`}
                inputMode="numeric"
                maxLength={2}
                editable={!disabled}
                value={value[side]}
                onChangeText={(next) => onEdit({ type: "score", slot, side, text: next })}
              />
            </View>
          );
        })}
      </View>
      {data.playerStatsEnabled
        ? (["home", "away"] as const).map((side) => (
            <TeamPlayers key={side} {...props} side={side} value={value} />
          ))
        : null}
      {issue ? (
        <Text color="danger" accessibilityRole="alert">
          {`${title}: ${text.issue[issue.kind]}`}
        </Text>
      ) : null}
    </View>
  );
}

/** A Team's roster, folded until needed: most captures only list a few players. */
function TeamPlayers({
  slot,
  side,
  data,
  value,
  copy,
  manualCopy: text,
  disabled,
  onEdit,
}: SlotProps & { readonly side: "home" | "away"; readonly value: ManualSlotDraft }) {
  const [open, setOpen] = useState(false);
  const { name, roster } = data[side];
  const title = copy.slot(slot);
  const played = roster.filter((player) => value.lines[player.playerProfileId]).length;
  const label = open ? text.hidePlayers(name) : text.players(name);
  return (
    <View style={{ gap: theme.spacing[2] }}>
      <Button
        variant="outline"
        label={played > 0 ? `${label} · ${text.playersCount(played)}` : label}
        accessibilityLabel={`${title} · ${label}`}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((current) => !current)}
      />
      {open ? (
        <Text role="caption" color="muted-foreground">
          {roster.length === 0 ? text.emptyRoster(name) : text.playersHelp}
        </Text>
      ) : null}
      {open
        ? roster.map(({ playerProfileId: playerId }) => {
            const player = manualPlayerName(roster, playerId, text);
            const line = value.lines[playerId];
            return (
              <View key={playerId} style={{ gap: theme.spacing[2] }}>
                <ResultChoice
                  checkbox
                  label={player}
                  name={`${title} · ${text.playedLabel(player)}`}
                  selected={line !== undefined}
                  disabled={disabled}
                  onPress={() => onEdit({ type: "toggle_player", slot, playerId })}
                />
                {line ? (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] }}>
                    {MANUAL_STATS.map((stat) => (
                      <View key={stat} style={{ flexGrow: 1, flexBasis: "45%" }}>
                        <Input
                          label={text.stat[stat]}
                          accessibilityLabel={`${title} · ${player} · ${text.stat[stat]}`}
                          inputMode="numeric"
                          maxLength={stat === "goals" || stat === "assists" ? 2 : 1}
                          placeholder="0"
                          editable={!disabled}
                          value={line[stat]}
                          onChangeText={(next) =>
                            onEdit({ type: "stat", slot, playerId, stat, text: next })
                          }
                        />
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
            );
          })
        : null}
    </View>
  );
}
