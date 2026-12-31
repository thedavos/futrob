import type { ProposalComparison } from "./encounter-comparison.ts";
import type { Dispatch } from "react";
import type {
  EncounterCandidateDto,
  EncounterViewDto,
  ManualCandidateDto,
} from "@futrob/api-contracts";
import {
  Alert,
  AlertDescription,
  Button,
  applyStyles,
  Caption,
  Card,
  SectionTitle,
} from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { CandidatesSection, type CandidatesState } from "./encounter-candidates.tsx";
import {
  assignmentsOf,
  currentProposalOf,
  NO_ASSIGNMENTS,
  type EncounterPreview,
  type OfficialSlot,
  type SlotAssignments,
  teamCommandsFor,
  type TeamDraft,
  type TeamDraftEvent,
} from "@futrob/sdk";
import { styles } from "./encounter-page.styles.ts";
import type { Formats } from "./encounter-parts.tsx";
import { OfficialSlotRow, SeriesPreviewPanel } from "./encounter-slots.tsx";
import { useManualResultsContext } from "./manual-results-context.tsx";
import { manualCandidateKey } from "./manual-results-model.ts";
import { ManualResultsSection } from "./manual-results-section.tsx";
import { TeamSelectionSection, type TeamSelectionState } from "./team-selection-section.tsx";

/** Drop the previous side's choices and open dialogs when representation changes. */
export function selectionWorkspaceKey(
  view: EncounterViewDto,
  team: TeamSelectionState | undefined,
) {
  const acting = team?.kind === "visible" ? team : null;
  const refused =
    acting?.read.kind === "forbidden" ||
    acting?.responseAccess === "denied" ||
    acting?.responseAccess === "error";
  return JSON.stringify([view.home.teamId, view.away.teamId, acting?.acting.side, refused]);
}

export function EncounterSelectionWorkspace({
  approvedAssignments,
  assignments,
  candidateList,
  comparison,
  onBackToReview,
  candidates,
  dispatch,
  displayedPreview,
  draft,
  formats,
  isApproved,
  onInteract,
  preview,
  t,
  teamSelection,
  view,
}: {
  readonly approvedAssignments: SlotAssignments | null;
  readonly assignments: SlotAssignments;
  readonly comparison: ProposalComparison | null;
  readonly onBackToReview: () => void;
  readonly candidateList: readonly EncounterCandidateDto[];
  readonly candidates: CandidatesState;
  readonly dispatch: Dispatch<TeamDraftEvent>;
  readonly displayedPreview: EncounterPreview;
  readonly draft: TeamDraft;
  readonly formats: Formats;
  readonly isApproved: boolean;
  readonly onInteract: () => void;
  readonly preview: EncounterPreview;
  readonly t: Translator;
  readonly teamSelection?: TeamSelectionState;
  readonly view: EncounterViewDto;
}) {
  const manual = useManualResultsContext();
  const team =
    teamSelection?.kind === "visible" &&
    teamSelection.read.kind === "ready" &&
    draft.submission.status !== "refused"
      ? teamSelection
      : null;
  const selection = team?.read.kind === "ready" ? team.read.view : null;
  const commands =
    team && selection ? teamCommandsFor(selection, view[team.acting.side].teamId) : [];
  const proposing = commands.includes("propose");
  const alternative = commands.includes("propose_alternative");
  const canAssign = !isApproved && (proposing || alternative);
  const current =
    selection?.selection?.status === "awaiting_opponent_confirmation"
      ? currentProposalOf(selection)
      : null;
  const proposedAssignments = current ? assignmentsOf(current.slots) : null;
  /** Takes the scores just saved into the draft and opens the step that sends them. */
  function reviewCaptured(captured: readonly ManualCandidateDto[]) {
    onInteract();
    const keys = captured.map((candidate) => ({
      slot: candidate.officialSlot,
      key: manualCandidateKey(candidate),
    }));
    for (const { slot, key } of keys) {
      // Assigning a key that is already there would clear the slot.
      if (assignments[slot] !== key) dispatch({ type: "assign", slot, key });
    }
    const agrees =
      proposedAssignments !== null &&
      keys.every(({ slot, key }) => proposedAssignments[slot] === key);
    dispatch({
      type: "open",
      command: proposing
        ? "propose"
        : agrees && commands.includes("confirm")
          ? "confirm"
          : "propose_alternative",
    });
  }
  const evidence = manual ? (
    <ManualResultsSection
      key="candidates"
      approvedAssignments={approvedAssignments}
      capture={
        canAssign && team
          ? {
              teamId: view[team.acting.side].teamId,
              alternative: !proposing,
              onCaptured: reviewCaptured,
            }
          : null
      }
      formats={formats}
      manual={manual}
      onInteract={onInteract}
      proposedAssignments={proposedAssignments}
      t={t}
      view={view}
    />
  ) : (
    <CandidatesSection
      key="candidates"
      comparison={comparison}
      canAssign={canAssign}
      proposedAssignments={proposedAssignments}
      approvedAssignments={approvedAssignments}
      assignments={canAssign ? assignments : NO_ASSIGNMENTS}
      formats={formats}
      onAssign={(slot: OfficialSlot, key: string) => {
        onInteract();
        dispatch({ type: "assign", slot, key });
      }}
      selectionLocked={isApproved}
      state={candidates}
      t={t}
      view={view}
    />
  );
  if (comparison)
    return (
      <>
        {evidence}
        <div {...applyStyles(styles.actions)}>
          <Button variant="outline" onClick={onBackToReview}>
            {t("encounter.compare.back")}
          </Button>
        </div>
      </>
    );
  const teamPanel = teamSelection ? (
    <TeamSelectionSection
      key="team"
      candidates={candidateList}
      dispatch={dispatch}
      draft={draft}
      encounter={view}
      onInteract={onInteract}
      preview={preview}
      state={teamSelection}
    />
  ) : null;
  const emptyDraft = preview.slots.every((slot) => slot.kind === "unassigned");
  // The manual form already shows every empty match; its draft appears once a score is saved.
  const hideSlots = manual
    ? !isApproved && (!canAssign || emptyDraft)
    : current !== null && (!canAssign || emptyDraft);
  const slotPanel = hideSlots ? null : (
    <Card key="slots" aria-labelledby="encounter-slots" className={styles.panelCard}>
      <div {...applyStyles(styles.sectionCopy)}>
        <SectionTitle id="encounter-slots">
          {alternative ? t("encounter.selection.alternativeDraft") : t("encounter.slots.title")}
        </SectionTitle>
        {canAssign ? <Caption>{t("encounter.slots.description")}</Caption> : null}
      </div>
      <ol aria-live="polite" {...applyStyles(styles.list)}>
        {displayedPreview.slots.map((slot, index) => (
          <OfficialSlotRow
            first={index === 0}
            formats={formats}
            key={slot.slot}
            locked={isApproved}
            onClear={() => {
              onInteract();
              dispatch({ type: "clear_slot", slot: slot.slot });
            }}
            preview={canAssign || isApproved ? slot : { kind: "unassigned", slot: slot.slot }}
            t={t}
            view={view}
          />
        ))}
      </ol>
      {canAssign ? <SeriesPreviewPanel series={preview.series} t={t} view={view} /> : null}
    </Card>
  );
  const panel = (
    <div key="decision" {...applyStyles(styles.column)}>
      {proposing ? [slotPanel, teamPanel] : [teamPanel, slotPanel]}
    </div>
  );
  return (
    <>
      {isApproved ? (
        <Alert variant="success">
          <AlertDescription>{t("encounter.selection.lockedNotice")}</AlertDescription>
        </Alert>
      ) : null}
      <div {...applyStyles(styles.workspace)}>
        {proposing ? [evidence, panel] : [panel, evidence]}
      </div>
    </>
  );
}
