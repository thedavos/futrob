import type { Dispatch } from "react";
import type { EncounterCandidateDto, EncounterViewDto } from "@futrob/api-contracts";
import { Alert, AlertDescription, applyStyles, Caption, Card, SectionTitle } from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { CandidatesSection, type CandidatesState } from "./encounter-candidates.tsx";
import {
  assignmentsOf,
  currentProposalOf,
  NO_ASSIGNMENTS,
  type EncounterPreview,
  type OfficialSlot,
  type SlotAssignments,
} from "@futrob/sdk";
import { styles } from "./encounter-page.styles.ts";
import type { Formats } from "./encounter-parts.tsx";
import { OfficialSlotRow, SeriesPreviewPanel } from "./encounter-slots.tsx";
import { teamCommandsFor, type TeamDraft, type TeamDraftEvent } from "./team-selection-draft.ts";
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
  const evidence = (
    <CandidatesSection
      key="candidates"
      canAssign={canAssign}
      proposedAssignments={current ? assignmentsOf(current.slots) : null}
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
  const slotPanel =
    current && (!canAssign || preview.slots.every((slot) => slot.kind === "unassigned")) ? null : (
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
