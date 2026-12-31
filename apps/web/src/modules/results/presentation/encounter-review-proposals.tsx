import { ReviewSlot } from "./encounter-review-slot.tsx";
import { diff } from "./encounter-difference.styles.ts";
import type { EncounterCandidateDto, OfficialSelectionProposalDto } from "@futrob/api-contracts";
import type { TeamScore } from "@futrob/sdk";
import {
  SoccerBallIcon,
  CaretDownIcon,
  CheckCircleIcon,
  ChatTextIcon,
} from "@phosphor-icons/react";
import {
  applyStyles,
  Badge,
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  vis,
  Caption,
  Heading,
  Text,
  typography,
} from "@futrob/ui";
import { WorkspaceClubCrest } from "@/shared/presentation/club-crest-avatar.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import type { ProposalComparison } from "./encounter-comparison.ts";
import { ProposalTotal } from "./encounter-comparison-scores.tsx";
import { compare, review } from "./encounter-review.styles.ts";
import {
  proposalLabel,
  standingOf,
  teamNameIn,
  type SelectionRecordProps,
} from "./selection-record.tsx";
import { proposalPreview } from "./selection-slots.tsx";
import { styles } from "./selection.styles.ts";

type Props = SelectionRecordProps & {
  readonly comparison?: ProposalComparison | null;
  readonly onCompareEA?: () => void;
  readonly candidates: readonly EncounterCandidateDto[];
};

export function ReviewProposals(props: Props) {
  const { view, t, comparison } = props;
  const proposals = [...view.proposals].sort(
    (a, b) => b.round - a.round || b.sequence - a.sequence,
  );
  if (!proposals.length)
    return view.selection?.status === "approved" ? null : (
      <Caption>{t("encounter.review.empty")}</Caption>
    );
  const previous = proposals.filter(
    (p) => !comparison?.columns.some((c) => c.proposal.id === p.id),
  );
  return (
    <>
      {comparison && <ReviewDifferences {...props} comparison={comparison} />}
      {previous.length > 0 && (
        <ol
          aria-label={t(
            comparison ? "encounter.compare.prior" : "encounter.selection.proposals.title",
          )}
          {...applyStyles(styles.list)}
        >
          {previous.map((proposal) => (
            <li key={proposal.id} aria-label={proposalLabel(proposal, t)}>
              <ReviewProposal {...props} proposal={proposal} />
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

function ReviewDifferences({
  comparison,
  encounter,
  candidates,
  view,
  format,
  t,
  onCompareEA,
}: Props & { readonly comparison: ProposalComparison }) {
  const proposals = comparison.columns.map(({ proposal }) => ({
    proposal,
    label: proposalLabel(proposal, t),
    team: proposal.proposingTeamId === encounter.home.teamId ? encounter.home : encounter.away,
    standing: standingOf(view, proposal),
    ...proposalPreview({ encounter, candidates, slots: proposal.slots, t }),
  }));
  const played = getDateTimeFormat(t.locale, {
    timeZone: encounter.competition.timeZone,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  const showTotal = proposals.some((p) => p.preview.series.kind === "aggregate");
  const slots = comparison.slots.map((row, index) => ({ ...row, index }));
  const differences = slots.filter((row) => !row.same);
  const shared = slots.filter((row) => row.same);
  const commonSeries = differences.length === 0 ? proposals[0]?.preview.series : null;
  const teamName = teamNameIn(encounter, t);
  const dispute = view.activeDispute;

  return (
    <div
      role="group"
      aria-label={t("encounter.selection.proposals.title")}
      {...applyStyles(diff.root)}
    >
      {differences.map(({ slot, index }) => (
        <div
          key={slot}
          role="group"
          aria-label={t("encounter.slot.label", { slot })}
          {...applyStyles(compare.frame)}
        >
          {differences.length > 1 && (
            <div aria-hidden {...applyStyles(diff.mobileLabel, typography.caption)}>
              {t("encounter.slot.label", { slot })}
            </div>
          )}
          <div
            {...applyStyles(
              diff.grid,
              showTotal && diff.withTotal,
              diff.labels,
              typography.caption,
            )}
            aria-hidden
          >
            <span>{t("encounter.compare.from")}</span>
            <span>{t("encounter.compare.record")}</span>
            <span {...applyStyles(diff.end)}>{t("encounter.slot.label", { slot })}</span>
            {showTotal && (
              <span {...applyStyles(diff.end)}>{t("encounter.review.proposedTotal")}</span>
            )}
          </div>
          {proposals.map(({ proposal, team, label, standing, preview, lines }) => {
            const item = preview.slots[index]!;
            const line = lines[index]!;
            const candidate = item.kind === "unassigned" ? null : item.candidate;
            const series = preview.series;
            return (
              <div
                role="group"
                key={proposal.id}
                aria-label={label}
                {...applyStyles(compare.divider)}
              >
                <ReviewSlot
                  slot={item}
                  line={line}
                  encounter={encounter}
                  t={t}
                  metadata={
                    <Caption>
                      {label} ·{" "}
                      <time dateTime={proposal.createdAt}>
                        {format.format(new Date(proposal.createdAt))}
                      </time>
                    </Caption>
                  }
                >
                  <span {...applyStyles(diff.grid, showTotal && diff.withTotal)}>
                    <span {...applyStyles(vis.srOnly)}>{t("encounter.slot.label", { slot })}</span>
                    <span {...applyStyles(diff.club)}>
                      <WorkspaceClubCrest
                        name={team.name}
                        imageUrl={team.externalClub?.imageUrl ?? null}
                        className={diff.crest}
                      />
                      <span {...applyStyles(review.body)}>
                        <span {...applyStyles(review.eventName)}>{team.name}</span>
                        <Caption as="span">{t(standing.label)}</Caption>
                      </span>
                    </span>
                    <span {...applyStyles(diff.record)}>
                      {candidate && (
                        <time dateTime={candidate.occurredAt}>
                          {played.format(new Date(candidate.occurredAt))}
                        </time>
                      )}
                      <Caption as="span">
                        {candidate ? "EA " + candidate.reference.externalId : line.match}
                      </Caption>
                    </span>
                    <span {...applyStyles(diff.result)}>
                      {item.kind === "scored" ? (
                        <ProposedScore score={item.score} label={line.summary} />
                      ) : (
                        <MissingScore label={t("encounter.compare.noScore")} />
                      )}
                    </span>
                    {showTotal && (
                      <span {...applyStyles(diff.aggregate)}>
                        <span aria-hidden {...applyStyles(diff.totalLabel)}>
                          {t("encounter.compare.total")}{" "}
                        </span>
                        {series.kind === "aggregate" ? (
                          <ProposedScore
                            score={series.total}
                            label={`${t("encounter.review.proposedTotal")} ${series.total.home}–${series.total.away}`}
                          />
                        ) : (
                          <MissingScore label={t("encounter.compare.noTotal")} />
                        )}
                      </span>
                    )}
                  </span>
                </ReviewSlot>
              </div>
            );
          })}
        </div>
      ))}
      <Caption>
        {t("encounter.compare.order")} · {encounter.home.name} – {encounter.away.name}
      </Caption>
      {shared.map(({ slot, index }) => {
        const first = proposals[0]!;
        const item = first.preview.slots[index]!;
        return (
          <ReviewSlot key={slot} slot={item} line={first.lines[index]!} encounter={encounter} t={t}>
            <span {...applyStyles(diff.shared)}>
              <CheckCircleIcon size={18} aria-hidden {...applyStyles(diff.check)} />
              <span {...applyStyles(review.body)}>
                {t("encounter.slot.label", { slot })} · {t("encounter.compare.same")}
              </span>
              {item.kind === "scored" && (
                <ProposedScore score={item.score} label={`${item.score.home}–${item.score.away}`} />
              )}
            </span>
          </ReviewSlot>
        );
      })}
      {commonSeries?.kind === "aggregate" && (
        <div {...applyStyles(compare.inline)}>
          <Caption as="span">{t("encounter.review.proposedTotal")}</Caption>
          <ProposalTotal {...commonSeries.total} />
        </div>
      )}
      <div {...applyStyles(compare.inline)}>
        <Collapsible className={diff.reasons}>
          <CollapsibleTrigger className={[review.toggle, diff.reasonToggle]}>
            <ChatTextIcon aria-hidden size={17} />
            {t("encounter.compare.reasons")}
            <CaretDownIcon aria-hidden size={14} {...applyStyles(diff.caret)} />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div {...applyStyles(review.details)}>
              {dispute && (
                <div>
                  <Text weight="semibold">
                    {teamName(dispute.openedByTeamId)} ·{" "}
                    {t(`encounter.selection.dispute.status.${dispute.status}`)}
                  </Text>
                  <Text as="p" className={styles.reason}>
                    {dispute.openedReason}
                  </Text>
                </div>
              )}
              {proposals.map(({ proposal, label, team }) => (
                <div key={proposal.id}>
                  <Text weight="semibold">
                    {team.name} · {label}
                  </Text>
                  <Caption>{format.format(new Date(proposal.createdAt))}</Caption>
                  {proposal.reason && (
                    <Text as="p" className={styles.reason}>
                      {proposal.reason}
                    </Text>
                  )}
                </div>
              ))}
            </div>
          </CollapsibleContent>
        </Collapsible>
        {onCompareEA && (
          <Button variant="ghost" onClick={onCompareEA}>
            <SoccerBallIcon aria-hidden />
            {t("encounter.compare.check")}
          </Button>
        )}
      </div>
    </div>
  );
}

function MissingScore({ label }: { readonly label: string }) {
  return (
    <>
      <span {...applyStyles(vis.srOnly)}>{label}</span>
      <span aria-hidden>—</span>
    </>
  );
}

function ProposedScore({ score, label }: { readonly score: TeamScore; readonly label: string }) {
  return (
    <span>
      <span {...applyStyles(vis.srOnly)}>{label}</span>
      <span aria-hidden>
        {score.home} <span {...applyStyles(review.muted)}>–</span> {score.away}
      </span>
    </span>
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
            <ProposalTotal {...total} />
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
