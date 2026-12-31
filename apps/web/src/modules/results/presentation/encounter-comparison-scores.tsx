import type { EncounterViewDto } from "@futrob/api-contracts";
import { applyStyles, Caption, Score } from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { compare, review } from "./encounter-review.styles.ts";

export function ProposalTotal({ home, away }: { readonly home: number; readonly away: number }) {
  return (
    <Score as="span" className={review.total}>
      <span {...applyStyles(home > away && review.leading)}>{home}</span>
      <span {...applyStyles(review.muted)}> – </span>
      <span {...applyStyles(away > home && review.leading)}>{away}</span>
    </Score>
  );
}

/** A disputed selection has no approved matches, even when the proposals agree on a slot. */
export function PendingFacts({
  view,
  candidatesCount,
  t,
}: {
  readonly view: EncounterViewDto;
  readonly candidatesCount: number | null;
  readonly t: Translator;
}) {
  return (
    <div {...applyStyles(compare.frame, compare.strip)}>
      <div {...applyStyles(compare.fact)}>
        <Caption>{t("encounter.slots.title")}</Caption>
        <span {...applyStyles(review.total)}>0 / {view.officialMatches.length}</span>
      </div>
      {view.resolutionMode === "aggregate_score" && view.officialMatches.length > 1 && (
        <div {...applyStyles(compare.fact)}>
          <Caption>{t("encounter.review.approvedTotal")}</Caption>
          <span {...applyStyles(review.total)}>{t("encounter.compare.pending")}</span>
        </div>
      )}
      <div {...applyStyles(compare.fact)}>
        <Caption>{t("encounter.compare.records")}</Caption>
        <span {...applyStyles(review.total)}>{candidatesCount ?? "—"}</span>
      </div>
    </div>
  );
}
