import { useReducer } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import type { EncounterViewDto } from "@futrob/api-contracts";
import {
  EMPTY_TEAM_DRAFT,
  NO_ASSIGNMENTS,
  teamDraftReducer,
  type EncounterPreview,
  type OfficialSlot,
} from "@futrob/sdk";
import { GateBoundary } from "@/modules/identity/gate-boundary";
import { competitionHref } from "@/modules/competition/competition-read-frame";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { nativeRoute } from "@/modules/identity/native-route";
import { useSessionGeneration } from "@/modules/query/session-query-client-provider";
import { EncounterScheduleChanges } from "@/modules/scheduling/schedule-changes-section";
import { theme } from "@/theme/theme";
import { Button, Card, EmptyState, ErrorState, LoadingState, Screen, Text } from "@/ui";
import {
  formatInCompetitionZone,
  matchCenterCopy,
  type MatchCenterCopy,
} from "./match-center-copy";
import { useFixtureFallbackAccess, type MatchScope as RouteParams } from "./match-center-query";
import { matchDecision } from "./match-decision";
import { SeriesLine, SlotLines } from "./selection-record";
import { SectionHeading } from "./match-center-parts";
import { CandidatesSection } from "./candidates-section";
import { ReviewSection, useOrganizationReview } from "./review-section";
import { SanctionControl, useSanctionEntry } from "./sanction-control";
import { WalkoverControl } from "./result-controls";
import { TeamSelectionSection } from "./team-selection-section";
import { useMatchCenter, type MatchCenter } from "./use-match-center";

/**
 * `/orgs/:orgId/competitions/:competitionId/encounters/:encounterId`, same path as web's
 * Encounter page: the Encounter, its EA candidates, the official selection and its schedule
 * change requests. The Team panel
 * (propose, confirm, reject, alternative, dispute) and the organization review appear only
 * where `EffectiveAccess` allows them; the API authorizes every command again.
 */
export function MatchCenterScreen(params: RouteParams) {
  const generation = useSessionGeneration();
  return (
    <GateBoundary mode="ready">
      <MatchCenterContent key={generation} {...params} />
    </GateBoundary>
  );
}

function MatchCenterContent(params: RouteParams) {
  const state = useMatchCenter(params);
  const { team, encounter } = state;
  // Keep conflicts and unknown outcomes recoverable, but discard drafts when representation changes.
  const side =
    team.kind === "visible"
      ? [team.side, team.read.kind, team.resolve === "denied" || team.resolve === "failed"]
      : [];
  const fixture =
    encounter.kind === "ready" ? [encounter.view.home.teamId, encounter.view.away.teamId] : [];
  return (
    <MatchBody
      key={JSON.stringify([
        params.organizationId,
        params.competitionId,
        params.encounterId,
        ...fixture,
        ...side,
        state.review.kind === "visible" ? state.review.read.kind : "hidden",
        state.candidates.kind === "forbidden",
      ])}
      route={params}
      state={state}
    />
  );
}

function MatchBody({ route, state }: { route: RouteParams; state: MatchCenter }) {
  const router = useRouter();
  const { language } = useMobileCopy();
  const copy = matchCenterCopy(language);
  const [draft, dispatch] = useReducer(teamDraftReducer, EMPTY_TEAM_DRAFT);
  const { candidates, team, review } = state;
  const encounter = state.cover ?? state.encounter;
  const sanction = useSanctionEntry();
  const canReturnToFixture = useFixtureFallbackAccess(
    route,
    encounter.kind === "ready" && !sanction && !router.canGoBack(),
  );
  const fallbackRoute = sanction
    ? competitionHref(route, "/sanctions")
    : canReturnToFixture
      ? competitionHref(route, "/fixture")
      : "/player/competitions";
  const listed =
    candidates.kind === "ready" && candidates.data.status === "ready"
      ? candidates.data.candidates
      : [];
  // Keep draft owners mounted under the permission-scoped key, but remove their
  // native controls (including modal portals) until a fresh read authorizes them.
  const covered = state.cover !== null;
  const view = state.encounter.kind === "ready" ? state.encounter.view : null;
  const organizationReview = useOrganizationReview(review);
  const shared = view && {
    view,
    copy,
    language,
    candidates: listed,
    at: (iso: string) => formatInCompetitionZone(iso, view.competition.timeZone, language),
  };
  const decision = shared && matchDecision(shared, team, review, draft);
  const primary = decision?.primary;
  // Responders need the rival’s evidence first. New proposals start with the available EA games.
  const draftFirst =
    decision?.allowed.includes("propose") && team.kind === "visible" && team.sides.length === 1;
  const panels =
    shared && decision ? (
      <>
        {!covered ? (
          <TeamSelectionSection
            {...shared}
            state={team}
            draft={draft}
            dispatch={dispatch}
            decision={decision}
          />
        ) : null}
        {organizationReview ? (
          <ReviewSection covered={covered} {...shared} review={organizationReview} />
        ) : null}
      </>
    ) : null;
  const footer =
    !covered && primary && decision && !(primary === "propose" && !listed.length) ? (
      <View
        style={{
          paddingVertical: theme.spacing[2],
          gap: theme.spacing[1],
          maxWidth: 560,
          width: "100%",
          alignSelf: "center",
        }}
      >
        <Text role="caption" accessibilityLiveRegion="polite">
          {decision.next}
          {decision.nextKickoff ? ` · ${decision.nextKickoff}` : null}
        </Text>
        <Button
          label={copy.command[primary].trigger}
          disabled={!decision.available(primary) || draft.open !== null}
          onPress={() => dispatch({ type: "open", command: primary })}
        />
      </View>
    ) : null;
  return (
    <Screen scroll centered={false} footer={footer}>
      <View style={{ gap: theme.spacing[6], maxWidth: 560, width: "100%", alignSelf: "center" }}>
        <View style={{ alignItems: "flex-start" }}>
          <Button
            variant="ghost"
            label={copy.back}
            onPress={() =>
              router.canGoBack() ? router.back() : router.replace(nativeRoute(fallbackRoute))
            }
          />
        </View>
        {encounter.kind === "loading" ? (
          <>
            {encounter.header ? (
              <Text role="heading">{`${encounter.header.home} ${copy.vs} ${encounter.header.away}`}</Text>
            ) : null}
            <LoadingState label={copy.loading} />
          </>
        ) : null}
        {encounter.kind === "not_found" ? (
          <EmptyState title={copy.notFoundTitle} description={copy.notFoundDescription} />
        ) : null}
        {encounter.kind === "error" ? (
          <ErrorState
            title={copy.error}
            retryLabel={copy.retry}
            onRetry={encounter.retry}
            retrying={encounter.retrying}
          />
        ) : null}
        {view && shared && decision ? (
          <>
            {!covered ? <EncounterHeader view={view} copy={copy} at={shared.at} /> : null}
            {sanction && organizationReview?.read.kind === "ready" ? (
              <SanctionControl
                covered={covered}
                key={JSON.stringify(sanction)}
                {...shared}
                read={organizationReview.read}
                entry={sanction}
              />
            ) : null}
            {!covered ? (
              <View accessibilityLiveRegion="polite" style={{ gap: theme.spacing[2] }}>
                {!primary && decision.next ? <Text role="label">{decision.next}</Text> : null}
                {decision.status === "approved" ? (
                  <>
                    {decision.approved.preview ? (
                      <>
                        <SlotLines
                          {...shared}
                          previews={decision.approved.preview.slots}
                          sent={decision.approved.proposal?.slots}
                        />
                        <SeriesLine {...shared} preview={decision.approved.preview} />
                      </>
                    ) : null}
                    {view.administrativeDecision && decision.scoreMatches ? (
                      <Text>{copy.administrative[view.administrativeDecision.kind]}</Text>
                    ) : null}
                  </>
                ) : (
                  <Text role="caption" color="muted-foreground">
                    {decision.status === "voided" ? copy.nextVoid : copy.nextPending}
                  </Text>
                )}
                {decision.showCorrection ? <Text>{copy.nextCorrection}</Text> : null}
                {decision.missingEvidence && decision.allowed.includes("confirm") ? (
                  <Text color="warning">{copy.missingEvidence}</Text>
                ) : null}
              </View>
            ) : null}
            {!draftFirst ? panels : null}
            {!covered && decision.canAssign && listed.length > 0 ? (
              <SlotsSection
                {...shared}
                preview={decision.preview}
                onClear={(slot) => dispatch({ type: "clear_slot", slot })}
              />
            ) : null}
            {!covered ? (
              <CandidatesSection
                {...shared}
                state={candidates}
                approvedResult={decision.status === "approved"}
                assignments={decision.canAssign ? draft.input.assignments : NO_ASSIGNMENTS}
                canAssign={decision.canAssign}
                approved={decision.approved.assignments ?? NO_ASSIGNMENTS}
                proposed={decision.proposed}
                onAssign={(slot, key) => dispatch({ type: "assign", slot, key })}
              />
            ) : null}
            {draftFirst ? panels : null}
            <EncounterScheduleChanges
              covered={covered}
              changes={state.changes}
              view={view}
              renderWalkover={(requestId, winningTeamId) =>
                organizationReview?.read.kind === "ready" ? (
                  <WalkoverControl
                    covered={covered}
                    key={JSON.stringify([requestId, winningTeamId])}
                    {...shared}
                    read={organizationReview.read}
                    requestId={requestId}
                    winningTeamId={winningTeamId}
                  />
                ) : null
              }
            />
          </>
        ) : null}
      </View>
    </Screen>
  );
}

function EncounterHeader({
  view,
  copy,
  at,
}: {
  readonly view: EncounterViewDto;
  readonly copy: MatchCenterCopy;
  readonly at: (iso: string) => string;
}) {
  return (
    <View style={{ gap: theme.spacing[2] }}>
      <Text role="caption" color="muted-foreground">
        {view.round
          ? `${view.competition.name} · ${copy.round(view.round.number, view.round.total)}`
          : view.competition.name}
      </Text>
      <Text role="heading" accessibilityRole="header">
        {`${view.home.name} ${copy.vs} ${view.away.name}`}
      </Text>
      <Text>{at(view.scheduledStartAt)}</Text>
      <Text role="caption" color="muted-foreground">
        {copy.timeZone(view.competition.timeZone)}
      </Text>
    </View>
  );
}

function SlotsSection({
  view,
  copy,
  preview,
  at,
  onClear,
}: {
  readonly view: EncounterViewDto;
  readonly copy: MatchCenterCopy;
  readonly preview: EncounterPreview;
  readonly at: (iso: string) => string;
  readonly onClear: (slot: OfficialSlot) => void;
}) {
  return (
    <Card>
      <SectionHeading title={copy.slotsTitle} />
      {preview.slots.map((slot) => {
        const kickoff = view.officialMatches.find((match) => match.officialSlot === slot.slot);
        return (
          <View key={slot.slot}>
            <View style={{ gap: theme.spacing[1] }}>
              <Text role="label">
                {copy.slot(slot.slot)}
                {kickoff ? ` · ${at(kickoff.scheduledStartAt)}` : null}
              </Text>

              {slot.kind === "unmatched" ? <Text color="warning">{copy.slotUnmatched}</Text> : null}
              {slot.kind === "scored" ? (
                <>
                  <Text role="score">{`${view.home.name} ${slot.score.home}–${slot.score.away} ${view.away.name}`}</Text>
                  <Text role="caption" color="muted-foreground">
                    {slot.candidate
                      ? copy.slotPlayed(
                          slot.candidate.reference.externalId,
                          at(slot.candidate.occurredAt),
                        )
                      : null}
                  </Text>
                </>
              ) : null}
            </View>
            {slot.kind === "unassigned" ? null : (
              <Button
                variant="ghost"
                label={copy.slotClear(slot.slot)}
                onPress={() => onClear(slot.slot)}
              />
            )}
          </View>
        );
      })}
      <View accessibilityLiveRegion="polite" style={{ gap: theme.spacing[1] }}>
        {preview.series.kind === "incomplete" ? (
          <Text role="caption" color="muted-foreground">
            {copy.previewIncomplete}
          </Text>
        ) : (
          <SeriesLine view={view} copy={copy} preview={preview} />
        )}
        <Text role="caption" color="muted-foreground">
          {copy.previewNote}
        </Text>
      </View>
    </Card>
  );
}
