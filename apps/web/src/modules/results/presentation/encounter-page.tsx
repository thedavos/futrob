import { useReducer, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { EncounterViewDto } from "@futrob/api-contracts";
import { applyStyles, Card, Tabs, TabsContent, Text } from "@futrob/ui";
import { I18nVariant, useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { LoadingStatus } from "@/shared/presentation/loading-status.tsx";
import {
  ScheduleChangesSection,
  type ScheduleChangesState,
} from "@/modules/scheduling/presentation/schedule-changes-section.tsx";
import { DISPUTE_REVIEW_ANCHOR } from "./dispute-review-anchor.ts";
import { walkoverEntry, type AdministrativeEntry } from "./administrative-entry.ts";
import { DisputeReviewSection, type DisputeReviewState } from "./dispute-review-section.tsx";
import { approvedSourcesOf, loadedSelectionOf, officialStateOf } from "./encounter-approval.ts";
import { EncounterHero } from "./encounter-hero.tsx";
import {
  EncounterUnavailable,
  EncounterTopBar,
  ScheduleAlert,
  listLink,
} from "./encounter-navigation.tsx";
import { EncounterReader } from "./encounter-reader.tsx";
import type { EncounterListReturn } from "./encounter-list-return.ts";
import { EncounterOverviewTab } from "./encounter-overview.tsx";
import type { CandidatesState } from "./encounter-candidates.tsx";
import { EncounterPageSkeleton, type ListLink } from "./encounter-page-skeleton.tsx";
import {
  EncounterSelectionWorkspace,
  selectionWorkspaceKey,
} from "./encounter-selection-workspace.tsx";
import { EncounterTabList, isEncounterTab, type EncounterTab } from "./encounter-tab-list.tsx";
import {
  EMPTY_OPERATOR_DRAFT,
  EMPTY_TEAM_DRAFT,
  operatorDraftReducer,
  previewEncounter,
  teamDraftReducer,
} from "@futrob/sdk";
import { styles } from "./encounter-page.styles.ts";
import { encounterFormats } from "./encounter-parts.tsx";
import { proposalComparison } from "./encounter-comparison.ts";
import { ManualResultsProvider, useManualResultsContext } from "./manual-results-context.tsx";
import { manualCandidatesState, manualEncounterView } from "./manual-results-model.ts";
import type { ManualResultsState } from "./manual-results-queries.ts";
import type { TeamSelectionState } from "./team-selection-section.tsx";

import type { EncounterHeader } from "./match-center-query.ts";
export type EncounterState =
  | { readonly kind: "loading"; readonly header?: EncounterHeader }
  | { readonly kind: "not_found" }
  | { readonly kind: "forbidden" }
  | { readonly kind: "error"; readonly retry: () => void }
  | { readonly kind: "ready"; readonly view: EncounterViewDto; readonly refresh?: ViewRefresh };

type Refreshable = { readonly refreshing: boolean; readonly refresh: () => void };
type ViewRefresh = Refreshable & { readonly refreshFailed: boolean };

type EncounterSharedProps = {
  /** Organization review panel; only an actor who approves results gets one. */
  readonly disputeReview?: DisputeReviewState;
  readonly scheduleChanges?: ScheduleChangesState;
  readonly teamSelection?: TeamSelectionState;
  readonly candidates: CandidatesState;
};

export function EncounterPageView({
  candidates,
  competitionId,
  disputeReview,
  encounter,
  listReturn = null,
  manualResults = null,
  organizationId,
  scheduleChanges,
  teamSelection,
}: EncounterSharedProps & {
  readonly competitionId: string;
  readonly encounter: EncounterState;
  /** The list the Match Center was opened from; null for a direct visit. */
  readonly listReturn?: EncounterListReturn | null;
  /** Set when the competition's results are typed in by hand; replaces `candidates`. */
  readonly manualResults?: ManualResultsState | null;
  readonly organizationId: string;
}) {
  const { t } = useI18n();
  const [selectedTab, setSelectedTab] = useState<EncounterTab | null>(null);
  const encountersLink = listLink({ competitionId, listReturn, organizationId, t });
  const activeCandidates = manualResults ? manualCandidatesState(manualResults.read) : candidates;
  const activeEncounter =
    manualResults && encounter.kind === "ready"
      ? { ...encounter, view: manualEncounterView(encounter.view) }
      : encounter;

  const content = (() => {
    switch (activeEncounter.kind) {
      case "not_found":
      case "forbidden":
        return <EncounterUnavailable kind={activeEncounter.kind} link={encountersLink} t={t} />;
      case "loading":
        return (
          <EncounterPageSkeleton header={activeEncounter.header} link={encountersLink} t={t} />
        );
      case "error":
        return (
          <EncounterUnavailable
            kind="error"
            link={encountersLink}
            retry={activeEncounter.retry}
            t={t}
          />
        );
      case "ready":
        return (
          <EncounterReady
            key={selectionWorkspaceKey(activeEncounter.view, teamSelection)}
            selectedTab={selectedTab}
            setSelectedTab={setSelectedTab}
            candidates={activeCandidates}
            disputeReview={disputeReview}
            scheduleChanges={scheduleChanges}
            encountersLink={encountersLink}
            teamSelection={teamSelection}
            view={activeEncounter.view}
            viewRefresh={activeEncounter.refresh}
          />
        );
      default: {
        const exhaustive: never = activeEncounter;
        return exhaustive;
      }
    }
  })();

  return (
    <>
      <LoadingStatus message={encounter.kind === "loading" ? t("encounter.loading") : ""} />
      <I18nVariant variant={manualResults ? "manual" : null}>
        <ManualResultsProvider state={manualResults}>{content}</ManualResultsProvider>
      </I18nVariant>
    </>
  );
}

function EncounterReady({
  selectedTab,
  setSelectedTab,
  candidates,
  disputeReview,
  encountersLink,
  scheduleChanges,
  teamSelection,
  view,
  viewRefresh,
}: EncounterSharedProps & {
  readonly encountersLink: ListLink;
  readonly view: EncounterViewDto;
  readonly viewRefresh?: ViewRefresh;
  readonly selectedTab: EncounterTab | null;
  readonly setSelectedTab: (tab: EncounterTab) => void;
}) {
  const { locale, t } = useI18n();
  const [draft, dispatch] = useReducer(teamDraftReducer, EMPTY_TEAM_DRAFT);
  const [operatorDraft, operatorDispatch] = useReducer(operatorDraftReducer, EMPTY_OPERATOR_DRAFT);

  /** Set when an entry point on this page asks for the administrative result (#356). */
  const [administrativeEntry, setAdministrativeEntry] = useState<AdministrativeEntry | null>(null);
  const { assignments } = draft.input;
  const formats = encounterFormats(locale, view.competition.timeZone);
  const candidateList =
    candidates.kind === "ready" && candidates.data.status === "ready"
      ? candidates.data.candidates
      : [];

  const hasReviewTab = disputeReview?.kind === "visible";

  // Role hygiene: an organizer who passes org-wide capability checks but does not represent
  // a Team should not see a broken "Actúas por / No puedes ver" block alongside their dossier.
  const effectiveTeamSelection: TeamSelectionState | undefined =
    hasReviewTab &&
    disputeReview.read.kind !== "forbidden" &&
    teamSelection?.kind === "visible" &&
    teamSelection.read.kind === "forbidden"
      ? { kind: "hidden" }
      : teamSelection;

  const hasTeamPanel = effectiveTeamSelection?.kind === "visible";

  const reader = !hasReviewTab && !hasTeamPanel && candidates.kind === "forbidden";
  const authorizedTeam = draft.submission.status === "refused" ? undefined : effectiveTeamSelection;
  const loadedSelection = loadedSelectionOf(disputeReview, authorizedTeam);
  const selectionView = loadedSelection?.view ?? null;

  const official = officialStateOf(view, loadedSelection);
  const selectionStatus = official.status;
  const isApproved = selectionStatus === "approved";
  const approved = approvedSourcesOf(view, selectionView, official, candidateList);
  const { proposal: approvedProposal, assignments: approvedAssignments } = approved;
  const approvedPreview = approved.preview;

  const preview = previewEncounter(view, candidateList, assignments);
  const displayedPreview = isApproved
    ? (approvedPreview ?? previewEncounter(view, [], assignments))
    : preview;
  const title = t("encounter.title", { home: view.home.name, away: view.away.name });

  const scheduleRequests = scheduleChanges?.kind === "ready" ? scheduleChanges.requests : [];
  const openScheduleRequests = scheduleRequests.filter(
    (request) => request.status === "open" || request.status === "escalated",
  ).length;
  const totalScheduleRequests = scheduleRequests.length;

  const prefersReviewHash = globalThis.location?.hash === `#${DISPUTE_REVIEW_ANCHOR}`;
  const reviewNeedsAttention =
    hasReviewTab &&
    (disputeReview.administrativeEntry ||
      selectionStatus === "disputed" ||
      selectionStatus === "organizer_review" ||
      disputeReview.read.kind === "forbidden" ||
      disputeReview.read.kind === "error" ||
      !hasTeamPanel);
  const defaultTab: EncounterTab =
    hasReviewTab && prefersReviewHash
      ? "review"
      : isApproved
        ? "overview"
        : reviewNeedsAttention
          ? "review"
          : "selection";
  const activeTab: EncounterTab =
    selectedTab && (selectedTab !== "review" || hasReviewTab) ? selectedTab : defaultTab;
  const tabs = useRef<HTMLDivElement>(null);
  function navigateToTab(tab: EncounterTab) {
    flushSync(() => setSelectedTab(tab));
    tabs.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
  }
  const pinTab = (tab: EncounterTab) => selectedTab === null && setSelectedTab(tab);

  const reviewRead =
    hasReviewTab && disputeReview.read.kind === "ready" ? disputeReview.read : null;
  const manual = useManualResultsContext();
  const comparison =
    reviewRead && !manual && !isApproved && operatorDraft.submission.status !== "refused"
      ? proposalComparison(view, reviewRead.view)
      : null;
  const candidateCount =
    candidates.kind === "ready" && candidates.data.status === "ready" ? candidateList.length : null;
  const refreshable = [
    viewRefresh ?? null,
    candidates.kind === "ready" ? candidates : null,
    scheduleChanges?.kind === "ready" ? scheduleChanges : null,
    effectiveTeamSelection?.kind === "visible" && effectiveTeamSelection.read.kind === "ready"
      ? effectiveTeamSelection.read
      : null,
    reviewRead,
  ].filter((entry) => entry !== null);
  const anyRefreshing = refreshable.some((entry) => entry.refreshing);
  const refreshAll = () => {
    for (const entry of refreshable) entry.refresh();
  };

  const reviewCount = selectionView ? selectionView.actions.length : null;
  const reviewAlert = selectionStatus === "disputed" || selectionStatus === "organizer_review";

  return (
    <main {...applyStyles(styles.main, hasReviewTab && styles.compact)}>
      <header {...applyStyles(styles.header, hasReviewTab && styles.compact)}>
        <EncounterTopBar
          title={title}
          link={encountersLink}
          refresh={refreshable.length ? refreshAll : undefined}
          refreshing={anyRefreshing}
          t={t}
        />
        <EncounterHero
          operator={hasReviewTab}
          reader={reader}
          pendingChange={openScheduleRequests > 0}
          team={authorizedTeam}
          canReview={reviewRead !== null && operatorDraft.submission.status !== "refused"}
          preview={preview}
          candidates={candidates}
          approvedPreview={approvedPreview}
          formats={formats}
          selectionView={selectionView}
          status={selectionStatus}
          t={t}
          view={view}
        />
        {viewRefresh?.refreshFailed ? (
          <Text role="status">{t("encounter.refreshFailed")}</Text>
        ) : null}
      </header>

      {reader ? (
        <EncounterReader
          view={view}
          approved={isApproved}
          preview={approvedPreview}
          formats={formats}
          schedule={scheduleChanges}
          pending={openScheduleRequests}
        />
      ) : (
        <>
          {openScheduleRequests > 0 && activeTab !== "schedule" && scheduleChanges ? (
            <ScheduleAlert
              count={openScheduleRequests}
              open={() => setSelectedTab("schedule")}
              t={t}
            />
          ) : null}

          <Tabs
            ref={tabs}
            className={styles.tabsRoot}
            onValueChange={(value) => {
              if (isEncounterTab(value)) setSelectedTab(value);
            }}
            value={activeTab}
            variant="pills"
          >
            <EncounterTabList
              candidates={candidateCount}
              review={
                hasReviewTab
                  ? reviewCount !== null
                    ? { count: reviewCount, alert: reviewAlert }
                    : undefined
                  : null
              }
              schedule={
                scheduleChanges
                  ? scheduleChanges.kind === "ready"
                    ? { count: totalScheduleRequests, alert: openScheduleRequests > 0 }
                    : undefined
                  : null
              }
              t={t}
            />

            <TabsContent value="overview">
              <div {...applyStyles(styles.tabPanel)}>
                <EncounterOverviewTab
                  approvedPreview={approvedPreview}
                  approvedProposal={approvedProposal}
                  candidatesCount={candidateCount}
                  comparison={comparison}
                  formats={formats}
                  hasReviewTab={hasReviewTab}
                  onNavigateTab={navigateToTab}
                  requestsCount={totalScheduleRequests}
                  selectionView={selectionView}
                  t={t}
                  view={view}
                />
              </div>
            </TabsContent>

            <TabsContent value="selection">
              <div {...applyStyles(styles.tabPanel)}>
                <EncounterSelectionWorkspace
                  approvedAssignments={approvedAssignments}
                  assignments={assignments}
                  comparison={hasTeamPanel ? null : comparison}
                  onBackToReview={() => navigateToTab("review")}
                  candidateList={candidateList}
                  candidates={candidates}
                  dispatch={dispatch}
                  displayedPreview={displayedPreview}
                  draft={draft}
                  formats={formats}
                  isApproved={isApproved}
                  onInteract={() => pinTab("selection")}
                  preview={preview}
                  t={t}
                  teamSelection={effectiveTeamSelection}
                  view={view}
                />
              </div>
            </TabsContent>

            {scheduleChanges ? (
              <TabsContent value="schedule">
                <div {...applyStyles(styles.tabPanel)}>
                  <Card className={styles.panelCard}>
                    <ScheduleChangesSection
                      operator={hasReviewTab}
                      onRecordWalkover={
                        hasReviewTab
                          ? (walkover) => {
                              setAdministrativeEntry(walkoverEntry(walkover));
                              setSelectedTab("review");
                            }
                          : undefined
                      }
                      state={scheduleChanges}
                      view={view}
                    />
                  </Card>
                </div>
              </TabsContent>
            ) : null}

            {hasReviewTab && disputeReview ? (
              <TabsContent value="review">
                <div {...applyStyles(styles.tabPanel)}>
                  <DisputeReviewSection
                    comparison={comparison}
                    onCompareEA={
                      hasTeamPanel || candidates.kind === "forbidden"
                        ? undefined
                        : () => navigateToTab("selection")
                    }
                    administrativeEntry={administrativeEntry}
                    candidates={candidateList}
                    dispatch={operatorDispatch}
                    draft={operatorDraft}
                    encounter={view}
                    onInteract={() => pinTab("review")}
                    state={disputeReview}
                  />
                </div>
              </TabsContent>
            ) : null}
          </Tabs>
        </>
      )}
    </main>
  );
}
