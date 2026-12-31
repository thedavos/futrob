import type { EncounterCandidateDto, EncounterViewDto } from "@futrob/api-contracts";
import { candidateKey, candidateOrientation, slotOf } from "@futrob/sdk";
import { applyStyles, Badge, Caption, Text, Heading } from "@futrob/ui";
import { CaretDownIcon, WarningIcon } from "@phosphor-icons/react";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { CandidateDetails, kickoffOffset, nearestKickoff } from "./encounter-candidate-row.tsx";
import type { ProposalComparison } from "./encounter-comparison.ts";
import type { Formats } from "./encounter-parts.tsx";
import { compare, review } from "./encounter-review.styles.ts";
import { styles } from "./encounter-page.styles.ts";
import { EncounterScorePill } from "./encounter-score.tsx";

type Props = {
  readonly comparison: ProposalComparison;
  readonly formats: Formats;
  readonly view: EncounterViewDto;
  readonly t: Translator;
};

export function ComparisonCandidates({
  candidates,
  ...props
}: Props & { readonly candidates: readonly EncounterCandidateDto[] }) {
  const { view, t, formats } = props;
  const grouped = candidates.map((candidate) => ({
    candidate,
    slot: nearestKickoff(view, candidate).nearest.slot,
  }));
  return (
    <>
      <Caption>{t("encounter.compare.nearest")}</Caption>
      {view.officialMatches.map(({ officialSlot: slot, scheduledStartAt }) => {
        const rows = grouped.filter((item) => item.slot === slot);
        return (
          <div key={slot} {...applyStyles(compare.frame)}>
            <div {...applyStyles(compare.inline, compare.head, compare.inset)}>
              <Heading as="h3" className={review.title}>
                {t("encounter.slot.label", { slot })}
              </Heading>
              <time dateTime={scheduledStartAt}>
                {formats.kickoff.format(new Date(scheduledStartAt))}
              </time>
            </div>
            {rows.length === 0 ? (
              <div {...applyStyles(compare.inset)}>
                <Caption>{t("encounter.compare.none")}</Caption>
              </div>
            ) : (
              <ul {...applyStyles(styles.list)} aria-label={t("encounter.slot.label", { slot })}>
                {rows.map(({ candidate }) => (
                  <Evidence
                    nearestSlot={slot}
                    key={candidateKey(candidate)}
                    {...props}
                    candidate={candidate}
                  />
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </>
  );
}

function Evidence({
  nearestSlot,
  candidate,
  comparison,
  formats,
  view,
  t,
}: Props & { readonly nearestSlot: number; readonly candidate: EncounterCandidateDto }) {
  const key = candidateKey(candidate);
  const at = new Date(candidate.occurredAt);
  const orientation = candidateOrientation(view, candidate);
  const [home, away] =
    orientation === "reversed"
      ? [candidate.away, candidate.home]
      : [candidate.home, candidate.away];
  const uses = comparison.columns.flatMap(({ proposal, assignments }) => {
    const slot = slotOf(assignments, key);
    if (!slot) return [];
    const match = view.officialMatches.find((m) => m.officialSlot === slot);
    const differentDate =
      match && formats.day.format(new Date(match.scheduledStartAt)) !== formats.day.format(at);
    const team = proposal.proposingTeamId === view.home.teamId ? view.home.name : view.away.name;
    return [{ team, slot, differentDate }];
  });
  const same = uses.length === 2 && uses[0]!.slot === uses[1]!.slot;
  // A match just after midnight may still be closest to its proposed kickoff.
  const warning = uses.some((use) => use.differentDate && use.slot !== nearestSlot);
  return (
    <li {...applyStyles(compare.divider, warning && compare.difference)}>
      <details>
        <summary {...applyStyles(review.toggle, compare.inset, compare.wrap)}>
          <span {...applyStyles(review.body)}>
            <Text as="span" weight="semibold">
              <time dateTime={candidate.occurredAt}>{formats.kickoff.format(at)}</time>
            </Text>
            <Caption as="span">
              {t("encounter.candidate.reference", { match: candidate.reference.externalId })}
            </Caption>
          </span>
          <span {...applyStyles(review.body, compare.attribution)}>
            {uses.length === 0 && <Caption as="span">{t("encounter.candidate.unused")}</Caption>}
            {(same ? uses.slice(0, 1) : uses).map(({ team, slot }) => (
              <Text as="span" key={slot}>
                {same ? t("encounter.compare.both") : team} · {t("encounter.slot.label", { slot })}
              </Text>
            ))}
            {!warning && uses.some((use) => use.differentDate) && (
              <Caption as="span">{kickoffOffset(view, candidate, t)}</Caption>
            )}
            {warning && (
              <span {...applyStyles(review.warning)}>
                <WarningIcon aria-hidden size={16} {...applyStyles(review.expand)} />
                {t("encounter.compare.dateWarning")}
              </span>
            )}
            {(candidate.metadata.wasDisconnected ||
              candidate.metadata.winnerByForfeit ||
              candidate.metadata.completeness !== "complete") && (
              <Badge variant="warning">
                <WarningIcon aria-hidden />
                {t("encounter.selection.flags.title")}
              </Badge>
            )}
          </span>
          <span {...applyStyles(compare.score)}>
            {orientation === null ? (
              <Text as="span">{t("encounter.slot.unmatched")}</Text>
            ) : (
              <EncounterScorePill
                label={`${view.home.name} ${home.goals}–${away.goals} ${view.away.name}`}
                score={[{ homeGoals: home.goals, awayGoals: away.goals }]}
              />
            )}
            <CaretDownIcon aria-hidden size={16} {...applyStyles(compare.caret)} />
          </span>
        </summary>
        <div {...applyStyles(compare.inset, review.proposal)}>
          <CandidateDetails view={view} candidate={candidate} t={t} />
        </div>
      </details>
    </li>
  );
}
