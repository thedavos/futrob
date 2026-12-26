import { useState } from "react";
import type { EncounterCandidateDto, OfficialSelectionProposalDto } from "@futrob/api-contracts";
import { candidateKey, candidateOrientation, type SlotPreview } from "@futrob/sdk";
import { CaretDownIcon, CaretUpIcon, WarningIcon } from "@phosphor-icons/react";
import { applyStyles, Badge, Caption, Heading, Score, Text, typography } from "@futrob/ui";
import { WorkspaceClubCrest } from "@/shared/presentation/club-crest-avatar.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import { kickoffOffset } from "./encounter-candidate-row.tsx";
import { EncounterScorePill } from "./encounter-score.tsx";
import { review } from "./encounter-review.styles.ts";
import { useManualResultsContext } from "./manual-results-context.tsx";
import { ManualResultDetail } from "./manual-result-detail.tsx";
import {
  proposalLabel,
  standingOf,
  teamNameIn,
  type SelectionRecordProps,
} from "./selection-record.tsx";
import { proposalPreview, type SlotLine } from "./selection-slots.tsx";
import { styles } from "./selection.styles.ts";

type Props = SelectionRecordProps & { readonly candidates: readonly EncounterCandidateDto[] };

export function ReviewProposals(props: Props) {
  const { view, t } = props;
  const proposals = [...view.proposals].sort(
    (a, b) => b.round - a.round || b.sequence - a.sequence,
  );
  if (!proposals.length)
    return view.selection?.status === "approved" ? null : (
      <Caption>{t("encounter.review.empty")}</Caption>
    );
  return (
    <ol aria-label={t("encounter.selection.proposals.title")} {...applyStyles(styles.list)}>
      {proposals.map((proposal) => (
        <li key={proposal.id} aria-label={proposalLabel(proposal, t)}>
          <ReviewProposal {...props} proposal={proposal} />
        </li>
      ))}
    </ol>
  );
}

function ReviewProposal({
  proposal,
  view,
  candidates,
  encounter,
  format,
  t,
}: Props & { readonly proposal: OfficialSelectionProposalDto }) {
  const current = proposal.id === view.selection?.currentProposalId;
  const chosen = current && view.selection?.status === "approved";
  const approved =
    chosen && !!view.approvedResultId && view.approvedResultId === encounter.approvedResultId;
  const resolution = view.disputes.filter((dispute) => dispute.status === "resolved").at(-1);
  const byOperator =
    resolution?.resolution === "approved_proposal" &&
    resolution.resolutionProposalId === proposal.id;
  const standing = standingOf(view, proposal);
  const { preview, lines } = proposalPreview({
    encounter,
    candidates,
    slots: proposal.slots,
    t,
    approved,
  });
  const total = preview.series.kind === "aggregate" ? preview.series.total : null;
  const team = teamNameIn(encounter, t)(proposal.proposingTeamId);
  return (
    <div
      {...applyStyles(review.proposal)}
      role={chosen ? "group" : undefined}
      aria-label={chosen ? t("encounter.selection.outcome.approved") : undefined}
    >
      <div {...applyStyles(review.proposalHead)}>
        <div {...applyStyles(review.body)}>
          <Heading as="h3" className={review.title}>
            {t("encounter.review.by", { team })}
          </Heading>
          <div {...applyStyles(review.badgeLine)}>
            <Caption as="span">
              {proposalLabel(proposal, t)} ·{" "}
              {chosen ? (
                t(
                  byOperator
                    ? "encounter.selection.outcome.byOperator"
                    : "encounter.selection.outcome.byAgreement",
                )
              ) : (
                <time dateTime={proposal.createdAt}>
                  {format.format(new Date(proposal.createdAt))}
                </time>
              )}
            </Caption>
            {view.proposals.length > 1 && !(current && view.selection?.status === "voided") && (
              <Badge variant={standing.variant}>{t(standing.label)}</Badge>
            )}
          </div>
        </div>
        {total && (
          <div {...applyStyles(review.aggregate)}>
            <Caption as="span">
              {t(approved ? "encounter.review.approvedTotal" : "encounter.review.proposedTotal")}
            </Caption>
            <Score as="span" className={review.total}>
              <span {...applyStyles(total.home > total.away && review.leading)}>{total.home}</span>
              <span {...applyStyles(review.muted)}> – </span>
              <span {...applyStyles(total.away > total.home && review.leading)}>{total.away}</span>
            </Score>
          </div>
        )}
      </div>
      {proposal.reason && <Text className={styles.reason}>{proposal.reason}</Text>}
      <div {...applyStyles(review.rows)}>
        {preview.slots.map((slot, index) => (
          <ReviewSlot
            key={slot.slot}
            slot={slot}
            line={lines[index]!}
            encounter={encounter}
            t={t}
          />
        ))}
      </div>
    </div>
  );
}

function ReviewSlot({
  encounter,
  slot,
  line,
  t,
}: Pick<Props, "encounter" | "t"> & { readonly slot: SlotPreview; readonly line: SlotLine }) {
  const [open, setOpen] = useState(false);
  const manual = useManualResultsContext() !== null;
  const candidate = slot.kind !== "unassigned" ? slot.candidate : null;
  const Caret = open ? CaretUpIcon : CaretDownIcon;
  if (slot.kind !== "scored")
    return (
      <div {...applyStyles(review.details)}>
        <Text>{line.summary}</Text>
        {line.match && <Caption>{line.match}</Caption>}
      </div>
    );
  const played =
    candidate &&
    getDateTimeFormat(t.locale, {
      timeZone: encounter.competition.timeZone,
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(candidate.occurredAt));
  const warning = [
    line.warning,
    candidate?.metadata.winnerByForfeit && t("encounter.candidate.forfeit"),
  ]
    .filter(Boolean)
    .join(" · ");
  const duration = candidate?.metadata.durationSeconds;
  return (
    <div {...applyStyles(review.slot)}>
      <button
        type="button"
        aria-expanded={open}
        {...applyStyles(review.toggle)}
        onClick={() => setOpen(!open)}
      >
        <span {...applyStyles(review.crests)}>
          {[encounter.home, encounter.away].map((side) => (
            <WorkspaceClubCrest
              key={side.teamId}
              name={side.name}
              imageUrl={side.externalClub?.imageUrl ?? null}
              className={review.crest}
            />
          ))}
        </span>
        <span {...applyStyles(review.body)}>
          <span {...applyStyles(review.eventName)}>
            {t("encounter.slot.label", { slot: slot.slot })}
          </span>
          {candidate && (
            <Caption as="span">
              {played}
              {manual
                ? null
                : ` · EA ${
                    candidate.reference.externalId.length > 6
                      ? "…" + candidate.reference.externalId.slice(-4)
                      : candidate.reference.externalId
                  }`}
            </Caption>
          )}
        </span>
        <EncounterScorePill
          label={line.summary}
          score={[{ homeGoals: slot.score.home, awayGoals: slot.score.away }]}
        />
        <Caret size={15} aria-hidden {...applyStyles(review.expand)} />
      </button>
      {warning && (
        <Caption as="p" className={review.warning}>
          <WarningIcon aria-hidden size={15} />
          {warning}
        </Caption>
      )}
      {open && (
        <div {...applyStyles(review.details)}>
          {line.match && <Text as="p">{line.match}</Text>}
          {manual && candidate ? (
            <ManualResultDetail
              candidateKey={candidateKey(candidate)}
              timeZone={encounter.competition.timeZone}
            />
          ) : candidate ? (
            <>
              <Caption as="p">
                {candidateOrientation(encounter, candidate) === "reversed" &&
                  t("encounter.candidate.reversed") + " · "}
                {candidate.home.name} {candidate.home.goals}–{candidate.away.goals}{" "}
                {candidate.away.name}
              </Caption>
              <div {...applyStyles(typography.caption, review.meta)}>
                <span>{kickoffOffset(encounter, candidate, t)}</span>
                <span>
                  {duration == null
                    ? t("encounter.candidate.durationUnknown")
                    : t("encounter.candidate.duration", { minutes: Math.round(duration / 60) })}
                </span>
                <span>
                  {t("encounter.candidate.players", { count: candidate.playerObservationCount })}
                </span>
              </div>
            </>
          ) : (
            <Text>{line.summary}</Text>
          )}
        </div>
      )}
    </div>
  );
}
