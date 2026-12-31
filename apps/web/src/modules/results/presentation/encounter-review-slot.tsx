import { useState, type ReactNode } from "react";
import { candidateKey, candidateOrientation, type SlotPreview } from "@futrob/sdk";
import { CaretDownIcon, CaretUpIcon, WarningIcon } from "@phosphor-icons/react";
import { applyStyles, Caption, Text, typography } from "@futrob/ui";
import { WorkspaceClubCrest } from "@/shared/presentation/club-crest-avatar.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import { kickoffOffset } from "./encounter-candidate-row.tsx";
import { EncounterScorePill } from "./encounter-score.tsx";
import { compare, review } from "./encounter-review.styles.ts";
import { useManualResultsContext } from "./manual-results-context.tsx";
import { ManualResultDetail } from "./manual-result-detail.tsx";
import type { SelectionRecordProps } from "./selection-record.tsx";
import type { SlotLine } from "./selection-slots.tsx";
import { diff } from "./encounter-difference.styles.ts";

export function ReviewSlot({
  children,
  metadata,
  encounter,
  slot,
  line,
  t,
}: Pick<SelectionRecordProps, "encounter" | "t"> & {
  readonly children?: ReactNode;
  readonly metadata?: ReactNode;
  readonly slot: SlotPreview;
  readonly line: SlotLine;
}) {
  const [open, setOpen] = useState(false);
  const manual = useManualResultsContext() !== null;
  const candidate = slot.kind !== "unassigned" ? slot.candidate : null;
  const Caret = open ? CaretUpIcon : CaretDownIcon;
  if (!children && slot.kind !== "scored")
    return (
      <div {...applyStyles(review.details)}>
        <Text>{line.summary}</Text>
        {line.match && <Caption>{line.match}</Caption>}
      </div>
    );
  const played =
    !children &&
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
    <div {...applyStyles(review.slot, !!children && compare.plain)}>
      <button
        type="button"
        aria-expanded={open}
        {...applyStyles(review.toggle, !!children && diff.toggle)}
        onClick={() => setOpen(!open)}
      >
        {children ?? (
          <>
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
            <span {...applyStyles(compare.score)}>
              {slot.kind === "scored" && (
                <EncounterScorePill
                  label={line.summary}
                  score={[{ homeGoals: slot.score.home, awayGoals: slot.score.away }]}
                />
              )}
            </span>
          </>
        )}
        <Caret size={15} aria-hidden {...applyStyles(review.expand)} />
      </button>
      {children && slot.kind !== "scored" && (
        <Caption className={diff.unavailable}>{line.summary}</Caption>
      )}
      {warning && (
        <Caption as="p" className={review.warning}>
          <WarningIcon aria-hidden size={15} />
          {warning}
        </Caption>
      )}
      {open && (
        <div {...applyStyles(review.details)}>
          {metadata}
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
                <span>
                  {t("encounter.compare.closestKickoff")} · {kickoffOffset(encounter, candidate, t)}
                </span>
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
          ) : null}
        </div>
      )}
    </div>
  );
}
