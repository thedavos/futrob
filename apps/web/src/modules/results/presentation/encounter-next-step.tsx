import type { EncounterViewDto, OfficialSelectionViewDto } from "@futrob/api-contracts";
import { currentProposalOf, teamCommandsFor, type EncounterPreview } from "@futrob/sdk";
import { InfoIcon, ProhibitIcon, ScalesIcon, SealCheckIcon } from "@phosphor-icons/react";
import { applyStyles, Caption, motion, Text } from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import type { TeamSelectionState } from "./team-selection-section.tsx";
import type { CandidatesState } from "./encounter-candidates.tsx";
import type { SelectionStatus } from "./encounter-approval.ts";
import type { Formats } from "./encounter-parts.tsx";
import { styles } from "./encounter-page.styles.ts";

export type NextStepProps = {
  readonly status: SelectionStatus | null;
  readonly selection: OfficialSelectionViewDto | null;
  readonly team: TeamSelectionState | undefined;
  readonly canReview: boolean;
  readonly candidates: CandidatesState;
  readonly view: EncounterViewDto;
  readonly preview: EncounterPreview;
  readonly formats: Formats;
  readonly t: Translator;
};

function nextStep({
  status,
  selection,
  team,
  canReview,
  candidates,
  view,
  preview,
  formats,
  t,
}: NextStepProps) {
  const pending = t("encounter.next.pending");
  if (status === "approved")
    return {
      title: t("encounter.next.official"),
      detail: canReview ? t("encounter.selection.correct") : null,
    };
  if (status === "disputed" || status === "organizer_review") {
    const command = status === "disputed" ? "review_dispute" : "resolve_dispute";
    const actionable = canReview && selection?.allowedActions.includes(command);
    return {
      title: actionable
        ? t(status === "disputed" ? "encounter.next.take" : "encounter.next.resolve")
        : t("encounter.next.organizer"),
      detail: pending,
    };
  }
  const commands =
    team?.kind === "visible" && team.read.kind === "ready"
      ? teamCommandsFor(team.read.view, view[team.acting.side].teamId)
      : [];
  const current = selection && currentProposalOf(selection);
  if (status === "awaiting_opponent_confirmation" && current) {
    const proposer = current.proposingTeamId === view.home.teamId ? view.home : view.away;
    const rival = proposer === view.home ? view.away : view.home;
    const draftingAlternative =
      commands.includes("propose_alternative") &&
      preview.slots.some((slot) => slot.kind === "scored");
    return {
      title: draftingAlternative
        ? t("encounter.next.alternative")
        : commands.includes("confirm")
          ? t("encounter.next.respond", { team: proposer.name })
          : t("encounter.next.wait", { team: rival.name }),
      detail: t("encounter.next.expires", {
        date: formats.kickoff.format(new Date(current.confirmationDeadline)),
      }),
    };
  }
  const consequence = status === "voided" ? t("encounter.next.voided") : pending;
  if (
    commands.includes("propose") &&
    candidates.kind === "ready" &&
    candidates.data.status === "ready"
  ) {
    if (!candidates.data.candidates.length)
      return { title: t("encounter.next.empty"), detail: consequence };
    const missing = preview.slots.find((slot) => slot.kind !== "scored");
    const kickoff = view.officialMatches.find(
      (match) => match.officialSlot === missing?.slot,
    )?.scheduledStartAt;
    return {
      title: missing
        ? [
            t("encounter.next.pick", { slot: missing.slot }),
            kickoff && formats.kickoff.format(new Date(kickoff)),
          ]
            .filter(Boolean)
            .join(" · ")
        : t("encounter.next.review"),
      detail: preview.slots.some((slot) => slot.kind === "scored")
        ? t("encounter.next.draft")
        : consequence,
    };
  }
  return { title: consequence, detail: null };
}

export function EncounterNextStep(props: NextStepProps & { readonly operator: boolean }) {
  const { title, detail } = nextStep(props);
  if (props.operator) {
    const voided = props.status === "voided";
    const approved = props.status === "approved";
    const dispute = props.status === "disputed" || props.status === "organizer_review";
    const Icon = voided ? ProhibitIcon : approved ? SealCheckIcon : dispute ? ScalesIcon : InfoIcon;
    const reason =
      voided && props.canReview && props.selection?.selection?.status === "voided"
        ? [...props.selection.actions].reverse().find((action) => action.type === "voided")?.reason
        : null;
    return (
      <div {...applyStyles(styles.operatorNotice)} role="status">
        <Icon
          aria-hidden
          size={18}
          {...applyStyles(
            styles.noticeIcon,
            voided && styles.noticeDanger,
            approved && styles.noticeSuccess,
            approved && motion.confirm,
            dispute && styles.noticePending,
          )}
        />
        <div>
          <Text as="p" weight="semibold">
            {title}
          </Text>
          {(reason || detail) && <Caption as="p">{reason || detail}</Caption>}
        </div>
      </div>
    );
  }
  return (
    <div {...applyStyles(styles.nextStep)} role="status">
      <Text weight="semibold">{title}</Text>
      {detail ? <Caption>{detail}</Caption> : null}
    </div>
  );
}
