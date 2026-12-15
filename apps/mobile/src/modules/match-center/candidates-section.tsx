import { View } from "react-native";
import type { EncounterCandidateDto, EncounterViewDto } from "@futrob/api-contracts";
import {
  candidateOrientation,
  candidateKey,
  slotOf,
  type OfficialSlot,
  type SlotAssignments,
} from "@futrob/sdk";
import type { MobileLanguage } from "@/modules/identity/mobile-copy";
import { theme } from "@/theme/theme";
import { Button, Card, EmptyState, ErrorState, LoadingState, Text } from "@/ui";
import { formatClock, type MatchCenterCopy } from "./match-center-copy";
import { EvidenceWarnings } from "./selection-record";
import { ProviderSyncControls } from "./provider-sync-controls";
import { SectionHeading } from "./match-center-parts";
import type { CandidatesState } from "./use-match-center";

/**
 * EA matches between both Teams' clubs around each official match's kickoff. Choosing one for an official slot is
 * a local draft: it previews the score and feeds a proposal, and sends nothing on its own.
 */
export function CandidatesSection({
  state,
  approvedResult,
  view,
  copy,
  language,
  at,
  assignments,
  proposed,
  approved,
  canAssign,
  onAssign,
}: {
  readonly state: CandidatesState;
  readonly approvedResult: boolean;
  readonly view: EncounterViewDto;
  readonly copy: MatchCenterCopy;
  readonly language: MobileLanguage;
  readonly at: (iso: string) => string;
  readonly assignments: SlotAssignments;
  readonly proposed: SlotAssignments;
  readonly approved: SlotAssignments;
  readonly canAssign: boolean;
  readonly onAssign: (slot: OfficialSlot, key: string) => void;
}) {
  return (
    <View style={{ gap: theme.spacing[3] }}>
      <SectionHeading title={copy.candidatesTitle} description={copy.candidatesDescription} />
      {state.kind === "ready" ? (
        <>
          <Text role="caption" color="muted-foreground">
            {copy.candidatesUpdated(
              formatClock(state.updatedAt, language, view.competition.timeZone),
            )}
          </Text>
          {state.sync && state.data.status === "ready" && !approvedResult ? (
            <ProviderSyncControls
              view={view}
              copy={copy}
              at={at}
              initial={state.sync}
              readAt={state.updatedAt}
              disabled={state.refreshing || state.refreshFailed}
            />
          ) : null}
          {state.data.status === "ready" ? (
            <Text role="caption" color="muted-foreground">
              {copy.candidatesWindow(
                state.data.windows.map((window) => ({ from: at(window.from), to: at(window.to) })),
              )}
            </Text>
          ) : null}
          <Button
            variant="outline"
            label={copy.candidatesRefresh}
            loading={state.refreshing}
            onPress={state.refresh}
          />
          {state.refreshFailed ? (
            <Text color="warning" accessibilityLiveRegion="polite">
              {copy.candidatesRefreshFailed}
            </Text>
          ) : null}
        </>
      ) : null}
      {state.kind === "loading" ? <LoadingState label={copy.candidatesTitle} rows={2} /> : null}
      {state.kind === "forbidden" ? (
        <EmptyState
          title={copy.candidatesForbiddenTitle}
          description={copy.candidatesForbiddenDescription}
        />
      ) : null}
      {state.kind === "error" ? (
        <ErrorState
          title={copy.candidatesError}
          retryLabel={copy.retry}
          onRetry={state.retry}
          retrying={state.retrying}
        />
      ) : null}
      {state.kind === "ready" && state.data.status === "clubs_not_connected" ? (
        <EmptyState
          title={copy.notConnectedTitle}
          description={copy.notConnectedDescription}
          action={state.data.sides.map((side) => (
            <Text key={side} style={{ textAlign: "center" }}>
              {copy.notConnectedSide(view[side].name)}
            </Text>
          ))}
        />
      ) : null}
      {state.kind === "ready" && state.data.status === "provider_mismatch" ? (
        <EmptyState
          title={copy.providerMismatchTitle}
          description={copy.providerMismatchDescription}
        />
      ) : null}
      {state.kind === "ready" && state.data.status === "ready" ? (
        state.data.candidates.length === 0 ? (
          <EmptyState
            title={copy.candidatesEmptyTitle}
            description={copy.candidatesEmptyDescription}
          />
        ) : (
          <>
            {state.data.candidates.map((candidate) => (
              <CandidateCard
                key={candidateKey(candidate)}
                candidate={candidate}
                copy={copy}
                at={at}
                view={view}
                canAssign={canAssign}
                proposed={slotOf(proposed, candidateKey(candidate))}
                approved={slotOf(approved, candidateKey(candidate))}
                assignedSlot={slotOf(assignments, candidateKey(candidate))}
                onAssign={(slot) => onAssign(slot, candidateKey(candidate))}
              />
            ))}
          </>
        )
      ) : null}
    </View>
  );
}

function CandidateCard({
  candidate,
  copy,
  at,
  view,
  canAssign,
  proposed,
  approved,
  assignedSlot,
  onAssign,
}: {
  readonly candidate: EncounterCandidateDto;
  readonly copy: MatchCenterCopy;
  readonly at: (iso: string) => string;
  readonly view: EncounterViewDto;
  readonly canAssign: boolean;
  readonly proposed: OfficialSlot | null;
  readonly approved: OfficialSlot | null;
  readonly assignedSlot: OfficialSlot | null;
  readonly onAssign: (slot: OfficialSlot) => void;
}) {
  const playedAt = at(candidate.occurredAt);
  const { metadata } = candidate;
  const orientation = candidateOrientation(view, candidate);
  const reversed = orientation === "reversed";
  const raw = `${candidate.home.name} ${candidate.home.goals}–${candidate.away.goals} ${candidate.away.name}`;
  const label = approved
    ? copy.candidateOfficial(approved)
    : proposed
      ? copy.candidateProposed(proposed)
      : null;
  return (
    <Card
      accessibilityLabel={`${copy.candidateLabel(candidate.home.name, candidate.away.name, playedAt)} · EA ${candidate.reference.externalId}`}
      style={assignedSlot === null ? undefined : { borderColor: theme.colors.primary }}
    >
      <Text role="label">{playedAt}</Text>
      <Text
        role="caption"
        color="muted-foreground"
      >{`EA · ${candidate.reference.externalId}`}</Text>
      {orientation ? (
        <Text role="score">
          {`${view.home.name} ${reversed ? candidate.away.goals : candidate.home.goals}–${reversed ? candidate.home.goals : candidate.away.goals} ${view.away.name}`}
        </Text>
      ) : (
        <Text color="warning">{copy.slotUnmatched}</Text>
      )}
      <Text
        role="caption"
        color="muted-foreground"
      >{`EA · ${reversed ? copy.reversed + " · " : ""}${raw}`}</Text>
      {label ? (
        <Text role="label" color="primary">
          {label}
        </Text>
      ) : null}
      <Text role="caption" color="muted-foreground">
        {[
          metadata.durationSeconds === null
            ? copy.candidateDurationUnknown
            : copy.candidateDuration(Math.round(metadata.durationSeconds / 60)),
          copy.candidatePlayers(candidate.playerObservationCount),
        ].join(" · ")}
      </Text>
      <EvidenceWarnings candidate={candidate} copy={copy} />
      {canAssign && orientation ? (
        <View style={{ gap: theme.spacing[2] }}>
          {view.officialMatches.map(({ officialSlot: slot, scheduledStartAt }) => {
            const pressed = assignedSlot === slot;
            return (
              <Button
                key={slot}
                accessibilityHint={`${candidate.reference.externalId} · ${playedAt} · ${at(scheduledStartAt)}`}
                variant={pressed ? "secondary" : "outline"}
                label={`${pressed ? copy.candidateUsedIn(slot) : copy.candidateUseIn(slot)} · ${at(scheduledStartAt)}`}
                accessibilityLabel={copy.candidateUseIn(slot)}
                accessibilityState={{ selected: pressed }}
                onPress={() => onAssign(slot)}
              />
            );
          })}
        </View>
      ) : null}
    </Card>
  );
}
