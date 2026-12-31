import { useId, type ComponentProps, type ReactNode } from "react";
import type {
  EncounterCandidateDto,
  EncounterViewDto,
  OfficialSelectionActionDto,
  OfficialSelectionProposalDto,
  OfficialSelectionViewDto,
} from "@futrob/api-contracts";
import { applyStyles, Badge, Caption, Heading, Text, type Icon } from "@futrob/ui";
import {
  ClockIcon,
  FileDashedIcon,
  ProhibitIcon,
  SealCheckIcon,
  ScalesIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { currentProposalOf } from "./selection-draft.ts";
import { ProposalSlots } from "./selection-slots.tsx";
import { ReviewEvent } from "./encounter-review-event.tsx";
import { diff } from "./encounter-difference.styles.ts";
import { compare, review } from "./encounter-review.styles.ts";
import { styles } from "./selection.styles.ts";

/*
 * Read-only record of an Encounter's official selection: status, proposals and audit
 * history exactly as served. Team and operator panels render it beside their own controls.
 */

type SelectionStatus = NonNullable<OfficialSelectionViewDto["selection"]>["status"] | "none";

const STATUS = {
  none: { variant: "neutral", icon: FileDashedIcon },
  awaiting_provider_data: { variant: "neutral", icon: ClockIcon },
  candidates_available: { variant: "neutral", icon: ClockIcon },
  selection_in_progress: { variant: "neutral", icon: ClockIcon },
  awaiting_opponent_confirmation: { variant: "info", icon: ClockIcon },
  confirmed: { variant: "info", icon: ClockIcon },
  disputed: { variant: "warning", icon: WarningIcon },
  organizer_review: { variant: "warning", icon: ScalesIcon },
  approved: { variant: "approved", icon: SealCheckIcon },
  voided: { variant: "destructive", icon: ProhibitIcon },
} as const satisfies Record<
  SelectionStatus,
  { readonly variant: ComponentProps<typeof Badge>["variant"]; readonly icon: Icon }
>;

export type SelectionRecordProps = {
  readonly view: OfficialSelectionViewDto;
  readonly encounter: EncounterViewDto;
  readonly format: Intl.DateTimeFormat;
  readonly t: Translator;
};

export function teamNameIn(encounter: EncounterViewDto, t: Translator) {
  return (teamId: string | null) =>
    teamId === encounter.home.teamId
      ? encounter.home.name
      : teamId === encounter.away.teamId
        ? encounter.away.name
        : t("encounter.selection.team.unknown");
}

export function SelectionStatusSummary({
  view,
  encounter,
  format,
  t,
  operator = false,
  comparison,
}: SelectionRecordProps & {
  readonly operator?: boolean;
  readonly comparison?: { readonly title: string; readonly metadata: ReactNode };
}) {
  const status: SelectionStatus = view.selection?.status ?? "none";
  const { variant, icon: StatusIcon } = STATUS[status];
  const current = currentProposalOf(view);
  const teamName = teamNameIn(encounter, t);
  if (
    operator &&
    status === "voided" &&
    !view.activeDispute &&
    !view.integrityFlags.length &&
    !view.approvedResultId
  )
    return null;
  return (
    <div {...applyStyles(styles.summary)}>
      {(!operator || (status !== "voided" && status !== "approved")) && (
        <div {...applyStyles(styles.inline)}>
          <Badge variant={variant}>
            <StatusIcon aria-hidden="true" />
            {t(`encounter.selection.status.${status}`)}
          </Badge>
          {comparison?.metadata}
          {view.selection && !operator ? (
            <>
              <Caption as="span">
                {t("encounter.selection.version", { version: view.selection.version })}
              </Caption>
              <Caption as="span">
                {t("encounter.selection.round", { round: view.selection.round })}
              </Caption>
            </>
          ) : null}
        </div>
      )}
      {view.approvedResultId ? (
        <Text tone="default" weight="semibold" className={styles.status}>
          <SealCheckIcon aria-hidden="true" />
          {t("encounter.selection.approved")}
        </Text>
      ) : view.selection && !operator ? (
        <Caption>{t("encounter.selection.notOfficial")}</Caption>
      ) : null}
      {current && status === "awaiting_opponent_confirmation" ? (
        <Caption>
          {t("encounter.selection.deadline", {
            date: format.format(new Date(current.confirmationDeadline)),
          })}
        </Caption>
      ) : null}
      {comparison && (
        <Heading as="h3" className={diff.headline}>
          {comparison.title}
        </Heading>
      )}
      {view.activeDispute && comparison ? (
        <div
          role="group"
          aria-label={t("encounter.selection.dispute.title")}
          {...applyStyles(diff.excerpt)}
        >
          <span>
            {t("encounter.selection.dispute.openedBy", {
              team: teamName(view.activeDispute.openedByTeamId),
            })}
          </span>{" "}
          · <span>{view.activeDispute.openedReason}</span>
        </div>
      ) : view.activeDispute ? (
        <div
          {...applyStyles(operator && compare.reason)}
          aria-label={t("encounter.selection.dispute.title")}
          role="group"
        >
          <Text look="label">
            {t("encounter.selection.dispute.title")} ·{" "}
            {t(`encounter.selection.dispute.status.${view.activeDispute.status}`)}
          </Text>
          <Caption>
            {t("encounter.selection.dispute.openedBy", {
              team: teamName(view.activeDispute.openedByTeamId),
            })}
          </Caption>
          <Text className={styles.reason}>{view.activeDispute.openedReason}</Text>
        </div>
      ) : null}
      {view.integrityFlags.length > 0 ? (
        <div aria-label={t("encounter.selection.flags.title")} role="group">
          <Text look="label">{t("encounter.selection.flags.title")}</Text>
          <ul {...applyStyles(styles.slots)}>
            {view.integrityFlags.map((flag) => (
              <li key={`${flag.code}:${flag.providerMatchRef.externalId}`}>
                <Caption className={[styles.status, styles.warning]}>
                  <WarningIcon aria-hidden="true" />
                  {t(`encounter.selection.flags.${flag.code}`, {
                    match: flag.providerMatchRef.externalId,
                  })}
                </Caption>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

const STANDING = {
  approved: { variant: "approved", label: "encounter.selection.proposal.approved" },
  current: { variant: "emphasis", label: "encounter.selection.proposal.current" },
  closed_round: { variant: "outline", label: "encounter.selection.proposal.closedRound" },
  superseded: { variant: "outline", label: "encounter.selection.proposal.superseded" },
} as const satisfies Record<
  string,
  {
    readonly variant: ComponentProps<typeof Badge>["variant"];
    readonly label: `encounter.selection.proposal.${string}`;
  }
>;

export function standingOf(view: OfficialSelectionViewDto, proposal: OfficialSelectionProposalDto) {
  const selection = view.selection;
  if (proposal.id === selection?.currentProposalId) {
    return selection.status === "approved" ? STANDING.approved : STANDING.current;
  }
  return selection && proposal.round < selection.round
    ? STANDING.closed_round
    : STANDING.superseded;
}

export function proposalLabel(proposal: OfficialSelectionProposalDto, t: Translator) {
  return t("encounter.selection.proposal.label", {
    sequence: proposal.sequence,
    round: proposal.round,
  });
}

export function SelectionProposalList({
  candidates,
  encounter,
  format,
  t,
  view,
}: SelectionRecordProps & { readonly candidates: readonly EncounterCandidateDto[] }) {
  const id = useId();
  const teamName = teamNameIn(encounter, t);
  const proposals = [...view.proposals].sort(
    (a, b) => b.round - a.round || b.sequence - a.sequence,
  );
  return (
    <section aria-labelledby={`${id}-proposals`} {...applyStyles(styles.summary)}>
      <Heading as="h3" id={`${id}-proposals`}>
        {t("encounter.selection.proposals.title")}
      </Heading>
      <ol {...applyStyles(styles.list)}>
        {proposals.map((proposal) => {
          const label = proposalLabel(proposal, t);
          const standing = standingOf(view, proposal);
          return (
            <li aria-label={label} key={proposal.id} {...applyStyles(styles.item)}>
              <div {...applyStyles(styles.inline)}>
                <Text tone="default" weight="medium">
                  {label}
                </Text>
                <Badge variant={standing.variant}>{t(standing.label)}</Badge>
              </div>
              <Caption>
                {t("encounter.selection.proposal.by", { team: teamName(proposal.proposingTeamId) })}{" "}
                ·{" "}
                <time dateTime={proposal.createdAt}>
                  {format.format(new Date(proposal.createdAt))}
                </time>
              </Caption>
              <ProposalSlots
                candidates={candidates}
                encounter={encounter}
                approved={
                  standing === STANDING.approved &&
                  view.approvedResultId === encounter.approvedResultId
                }
                slots={proposal.slots}
                t={t}
              />
              {proposal.reason ? <Text className={styles.reason}>{proposal.reason}</Text> : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function SelectionHistory({
  timelineCandidates,
  actions,
  encounter,
  format,
  proposals,
  t,
}: {
  readonly timelineCandidates?: readonly EncounterCandidateDto[];
  readonly actions: readonly OfficialSelectionActionDto[];
  readonly encounter: EncounterViewDto;
  readonly format: Intl.DateTimeFormat;
  /** Resolves the proposal an operator chose to its label. */
  readonly proposals: readonly OfficialSelectionProposalDto[];
  readonly t: Translator;
}) {
  const teamName = teamNameIn(encounter, t);
  const by = (action: OfficialSelectionActionDto) =>
    action.capacity === "team"
      ? teamName(action.teamId)
      : t(
          action.capacity === "operator"
            ? "encounter.selection.history.byOperator"
            : "encounter.selection.history.bySystem",
        );
  const chosen = (action: OfficialSelectionActionDto) =>
    proposals.find((proposal) => proposal.id === action.details?.selectedProposalId);
  return (
    <ol
      aria-label={t("encounter.selection.history.title")}
      {...applyStyles(timelineCandidates ? review.events : [styles.history, styles.list])}
    >
      {[...actions].reverse().map((action, index) => {
        const selected = chosen(action);
        const acknowledged = action.details?.acknowledgedFlags?.length ?? 0;
        const meta = (
          <>
            {by(action)} ·{" "}
            <time dateTime={action.occurredAt}>{format.format(new Date(action.occurredAt))}</time>
          </>
        );
        const facts = (
          <>
            {selected ? (
              <Caption>
                {t("encounter.selection.history.selected", {
                  proposal: proposalLabel(selected, t),
                })}
              </Caption>
            ) : null}
            {acknowledged > 0 ? (
              <Caption>
                {t("encounter.selection.history.acknowledged", { count: acknowledged })}
              </Caption>
            ) : null}
            {action.details?.administrative ? (
              <Caption>
                {t(`encounter.administrative.kind.${action.details.administrative.kind}`)}
                {action.details.administrative.winningTeamId
                  ? ` · ${t("encounter.selection.history.winner", {
                      team: teamName(action.details.administrative.winningTeamId),
                    })}`
                  : ""}
              </Caption>
            ) : null}
            {action.reason ? <Text className={styles.reason}>{action.reason}</Text> : null}
          </>
        );
        if (timelineCandidates) {
          const linked =
            selected ?? proposals.find((proposal) => proposal.id === action.proposalId);
          return (
            <ReviewEvent
              key={action.id}
              meta={meta}
              action={action}
              last={index === actions.length - 1}
              t={t}
            >
              {facts}
              {linked && (
                <ProposalSlots
                  encounter={encounter}
                  candidates={timelineCandidates}
                  slots={linked.slots}
                  t={t}
                />
              )}
            </ReviewEvent>
          );
        }
        return (
          <li key={action.id} {...applyStyles(styles.summary)}>
            <Text tone="default" weight="medium">
              {t(`encounter.selection.history.action.${action.type}`)}
            </Text>
            <Caption>{meta}</Caption>
            {facts}
          </li>
        );
      })}
    </ol>
  );
}

/** The most recent resolution and any administrative award. */
export function SelectionOutcome({ encounter, format, t, view }: SelectionRecordProps) {
  const resolved = view.disputes.filter((dispute) => dispute.status === "resolved").at(-1);
  const administrative =
    view.selection?.status === "approved" && view.selection.currentProposalId === null
      ? [...view.actions]
          .reverse()
          .find((action) => action.type === "administrative_result_approved")?.details
          ?.administrative
      : undefined;
  if (!resolved && !administrative) return null;
  return (
    <div {...applyStyles(styles.summary)}>
      {administrative ? (
        <div aria-label={t("encounter.selection.outcome.approved")} role="group">
          <Text look="label">{t("encounter.selection.outcome.approved")}</Text>
          <Caption>
            {t(`encounter.administrative.kind.${administrative.kind}`)} ·{" "}
            {t("encounter.selection.outcome.byAdministrative")}
          </Caption>
          {administrative.winningTeamId ? (
            <Caption>
              {t("encounter.selection.history.winner", {
                team: teamNameIn(encounter, t)(administrative.winningTeamId),
              })}
            </Caption>
          ) : null}
        </div>
      ) : null}
      {resolved?.resolution ? (
        <div aria-label={t("encounter.selection.outcome.resolution")} role="group">
          <Text look="label">{t("encounter.selection.outcome.resolution")}</Text>
          <Text tone="default">{t(`encounter.selection.outcome.${resolved.resolution}`)}</Text>
          {resolved.resolvedAt ? (
            <Caption>
              <time dateTime={resolved.resolvedAt}>
                {format.format(new Date(resolved.resolvedAt))}
              </time>
            </Caption>
          ) : null}
          {resolved.resolutionReason ? (
            <Text className={styles.reason}>{resolved.resolutionReason}</Text>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
