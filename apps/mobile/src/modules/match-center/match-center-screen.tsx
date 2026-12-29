import { PlayerMatchHeader, PlayerMatchDetails } from "./player-match-details";
import { PlayerFixture } from "@/modules/competition/player-fixture";
import { PlayerBar } from "@/modules/navigation/context-tabs-layout";
import { useReducer, useState } from "react";
import { View } from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import type { ManualCandidateDto } from "@futrob/api-contracts";
import { EMPTY_TEAM_DRAFT, NO_ASSIGNMENTS, referenceKey, teamDraftReducer } from "@futrob/sdk";
import { GateBoundary } from "@/modules/identity/gate-boundary";
import { competitionHref } from "@/modules/competition/competition-read-frame";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { nativeRoute } from "@/modules/identity/native-route";
import { useSessionGeneration } from "@/modules/query/session-query-client-provider";
import { EncounterScheduleChanges } from "@/modules/scheduling/schedule-changes-section";
import { Scene } from "@/ui/player-art";
import { theme } from "@/theme/theme";
import { Button, EmptyState, ErrorState, LoadingState, Screen, Text } from "@/ui";
import { formatInCompetitionZone, matchCenterCopy } from "./match-center-copy";
import { useFixtureFallbackAccess, type MatchScope as RouteParams } from "./match-center-query";
import { matchDecision } from "./match-decision";
import { manualCopy } from "./manual-copy";
import { ManualCaptureSection, type ManualAuthor } from "./manual-capture-section";
import { manualCandidateOf, manualEvidence, manualSeedSlots, manualViewOf } from "./manual-result";
import { useManualCapture } from "./use-manual-capture";
import { SeriesLine, SlotLines } from "./selection-record";
import { EncounterHeader, SlotsSection } from "./encounter-sections";
import { CandidatesSection } from "./candidates-section";
import { ReviewSection, useOrganizationReview } from "./review-section";
import { SanctionControl, useSanctionEntry } from "./sanction-control";
import { canRecordResult, WalkoverControl } from "./result-controls";
import { TeamSelectionSection } from "./team-selection-section";
import { useMatchCenter, type MatchCenter } from "./use-match-center";

/**
 * `/orgs/:orgId/competitions/:competitionId/encounters/:encounterId`, same path as web's
 * Encounter page: the Encounter, its EA candidates (or, in a `manual` competition, the form to
 * type its scores in), the official selection and its schedule change requests. The Team panel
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
  const readOnly = useLocalSearchParams<{ view?: string }>().view === "player";
  const { language } = useMobileCopy();
  const { manual } = state;
  const copy = matchCenterCopy(language, manual !== null);
  const capture = useManualCapture(route);
  const [seeded, setSeeded] = useState<readonly ManualCandidateDto[] | null>(null);
  const [draft, dispatch] = useReducer(teamDraftReducer, EMPTY_TEAM_DRAFT);
  const { candidates } = state;
  const team = readOnly ? { kind: "hidden" as const } : state.team;
  const review = readOnly ? { kind: "hidden" as const } : state.review;
  const encounter = state.cover ?? state.encounter;
  const entry = useSanctionEntry();
  const sanction = readOnly ? null : entry;
  const canReturnToFixture = useFixtureFallbackAccess(
    route,
    encounter.kind === "ready" && !sanction && !router.canGoBack(),
  );
  const fallbackRoute = sanction
    ? competitionHref(route, "/sanctions")
    : canReturnToFixture
      ? competitionHref(route, "/fixture")
      : "/player/competitions";
  const typed = manual?.kind === "ready" ? manual.data : null;
  const listed = manual
    ? (typed?.candidates.map(manualCandidateOf) ?? [])
    : candidates.kind === "ready" && candidates.data.status === "ready"
      ? candidates.data.candidates
      : [];
  // Keep draft owners mounted under the permission-scoped key, but remove their
  // native controls (including modal portals) until a fresh read authorizes them.
  const covered = state.cover !== null;
  const read = state.encounter.kind === "ready" ? state.encounter.view : null;
  const view = read && manual ? manualViewOf(read) : read;
  const at = (iso: string) =>
    formatInCompetitionZone(iso, view?.competition.timeZone ?? "UTC", language);
  const organizationReview = useOrganizationReview(review);
  const shared = view && {
    view,
    copy,
    language,
    candidates: listed,
    at,
    manual: typed ? manualEvidence(typed, manualCopy(language), at) : undefined,
  };
  const decision = shared && matchDecision(shared, team, review, draft);
  const primary = decision?.primary;
  // EA matches are on screen before one is picked; a typed-in score exists only once entered.
  const hasEvidence = manual ? (decision?.started ?? false) : listed.length > 0;
  const operator = organizationReview?.read;
  const author: ManualAuthor | null =
    decision?.canAssign && team.kind === "visible" && view
      ? {
          kind: "team",
          teamId: view[team.side].teamId,
          answering: !decision.allowed.includes("propose"),
        }
      : view && operator?.kind === "ready" && canRecordResult(view, operator)
        ? { kind: "operator" }
        : null;
  function takeCaptured(captured: readonly ManualCandidateDto[]) {
    if (author?.kind === "operator") return setSeeded(captured);
    for (const { officialSlot: slot, reference } of captured) {
      // Assigning the same score again would remove it.
      dispatch({ type: "clear_slot", slot });
      dispatch({ type: "assign", slot, key: referenceKey(reference) });
    }
    dispatch({
      type: "open",
      command: author?.kind === "team" && author.answering ? "propose_alternative" : "propose",
    });
  }
  const scheduled =
    readOnly && view && !decision?.status && new Date(view.scheduledStartAt) > new Date();
  const goBack = () =>
    router.canGoBack() ? router.back() : router.replace(nativeRoute(fallbackRoute));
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
          <ReviewSection
            covered={covered}
            {...shared}
            review={organizationReview}
            seed={
              seeded && {
                key: seeded.map(({ reference }) => reference.externalId).join(),
                slots: manualSeedSlots(seeded),
                caption: manualCopy(language).operatorReady,
                clear: () => setSeeded(null),
              }
            }
          />
        ) : null}
      </>
    ) : null;
  const footer =
    !covered && primary && decision && !(primary === "propose" && !hasEvidence) ? (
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
    <Screen
      scroll
      centered={false}
      contentPadding={readOnly ? 6 : undefined}
      bottomBar={readOnly ? <PlayerBar active="competitions" /> : null}
      footer={readOnly ? null : footer}
    >
      <View
        style={{
          gap: readOnly ? 16 : theme.spacing[6],
          maxWidth: 560,
          width: "100%",
          alignSelf: "center",
        }}
      >
        {readOnly ? (
          <PlayerMatchHeader upcoming={scheduled && !covered ? view : null} goBack={goBack} />
        ) : (
          <View style={{ alignItems: "flex-start" }}>
            <Button variant="ghost" label={copy.back} onPress={goBack} />
          </View>
        )}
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
            {!covered ? (
              scheduled ? (
                <PlayerFixture encounter={view} detail />
              ) : (
                <Scene variant="match">
                  <EncounterHeader view={view} copy={copy} at={shared.at} />
                </Scene>
              )
            ) : null}
            {sanction && organizationReview?.read.kind === "ready" ? (
              <SanctionControl
                covered={covered}
                key={JSON.stringify(sanction)}
                {...shared}
                read={organizationReview.read}
                entry={sanction}
              />
            ) : null}
            {!covered && !scheduled ? (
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
            {!covered && readOnly ? (
              <>
                <PlayerMatchDetails view={view} />
                <Button
                  label={language === "es" ? "Volver al calendario" : "Back to schedule"}
                  variant="outline"
                  onPress={() => router.push(nativeRoute(competitionHref(route, "/fixture")))}
                />
              </>
            ) : null}
            {!draftFirst ? panels : null}
            {!covered && decision.canAssign && hasEvidence ? (
              <SlotsSection
                {...shared}
                preview={decision.preview}
                onClear={(slot) => dispatch({ type: "clear_slot", slot })}
              />
            ) : null}
            {!covered && !readOnly && manual ? (
              <ManualCaptureSection
                state={manual}
                author={author}
                settled={decision.status === "approved"}
                capture={capture}
                proposed={decision.proposed}
                onCaptured={takeCaptured}
                view={view}
                copy={copy}
                manualCopy={manualCopy(language)}
                at={at}
              />
            ) : null}
            {!covered && !readOnly && !manual ? (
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
            {!readOnly ? (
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
            ) : null}
          </>
        ) : null}
      </View>
    </Screen>
  );
}
