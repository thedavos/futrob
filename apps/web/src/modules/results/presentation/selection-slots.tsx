import type { EncounterCandidateDto, EncounterViewDto } from "@futrob/api-contracts";
import { applyStyles, Caption, Text } from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import {
  assignmentsOf,
  candidateKey,
  previewApprovedEncounter,
  previewEncounter,
  type OfficialSlot,
  type SlotPreview,
  type SlotSelection,
} from "@futrob/sdk";
import { ManualResultDetail } from "./manual-result-detail.tsx";
import { styles } from "./selection.styles.ts";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";

type ProposalSlotsProps = {
  readonly approved?: boolean;
  readonly candidates: readonly EncounterCandidateDto[];
  readonly encounter: EncounterViewDto;
  readonly slots: readonly SlotSelection[];
  readonly t: Translator;
};

/**
 * One official slot as the record shows it: what it counts and which EA match backs it.
 * Matches between the same clubs can share a score, so `match` is what tells them apart.
 */
export type SlotLine = {
  readonly slot: OfficialSlot;
  readonly summary: string;
  readonly match: string | null;
  /** Candidate behind the slot, so a result typed in by hand can show its players. */
  readonly candidateKey?: string | null;
  readonly warning?: string;
};

/** Each slot resolved to its persisted official or candidate score; the provider reference when gone. */
export function proposalPreview({
  approved = false,
  candidates,
  encounter,
  slots,
  t,
}: ProposalSlotsProps) {
  const assignments = assignmentsOf(slots);
  const preview =
    (approved ? previewApprovedEncounter(encounter, candidates, assignments) : null) ??
    previewEncounter(encounter, candidates, assignments);
  const lines = preview.slots.map((slotPreview) => slotLine(slotPreview, slots, encounter, t));
  return { preview, lines };
}
export function proposalSlotLines(props: ProposalSlotsProps): SlotLine[] {
  return proposalPreview(props).lines;
}

export function ProposalSlots(props: ProposalSlotsProps) {
  return (
    <SlotLineList
      lines={proposalSlotLines(props)}
      timeZone={props.encounter.competition.timeZone}
    />
  );
}

/** One line per official slot of a local draft. */
export function SlotLines({
  encounter,
  previews,
  t,
}: {
  readonly encounter: EncounterViewDto;
  readonly previews: readonly SlotPreview[];
  readonly t: Translator;
}) {
  return (
    <SlotLineList
      lines={previews.map((preview) => slotLine(preview, [], encounter, t))}
      timeZone={encounter.competition.timeZone}
    />
  );
}

function SlotLineList({
  lines,
  timeZone,
}: {
  readonly lines: readonly SlotLine[];
  readonly timeZone: string;
}) {
  return (
    <ul {...applyStyles(styles.slots)}>
      {lines.map((line) => (
        <li key={line.slot} {...applyStyles(styles.slot)}>
          <Text tone="default">{line.summary}</Text>
          {line.match ? <Caption as="span">{line.match}</Caption> : null}
          {line.warning ? <Text className={styles.warning}>{line.warning}</Text> : null}
          <ManualResultDetail candidateKey={line.candidateKey ?? null} timeZone={timeZone} />
        </li>
      ))}
    </ul>
  );
}

function slotLine(
  preview: SlotPreview,
  sent: readonly SlotSelection[],
  encounter: EncounterViewDto,
  t: Translator,
): SlotLine {
  const slot = preview.slot;
  switch (preview.kind) {
    case "scored": {
      const selection = sent.find((row) => row.officialSlot === slot);
      const metadata = preview.candidate?.metadata;
      const warning = [
        metadata?.wasDisconnected && t("encounter.candidate.disconnected"),
        metadata &&
          metadata.completeness !== "complete" &&
          t(
            metadata.completeness === "partial"
              ? "encounter.candidate.partial"
              : "encounter.candidate.unverified",
          ),
      ]
        .filter(Boolean)
        .join(" · ");
      return {
        warning,
        slot,
        candidateKey: preview.candidate ? candidateKey(preview.candidate) : null,
        summary: t("encounter.selection.slot.score", {
          slot,
          home: encounter.home.name,
          homeGoals: preview.score.home,
          awayGoals: preview.score.away,
          away: encounter.away.name,
        }),
        match: preview.candidate
          ? playedMatch(preview.candidate, encounter, t)
          : selection
            ? t("encounter.selection.slot.match", {
                match: selection.providerMatchRef.externalId,
              })
            : null,
      };
    }
    case "unmatched":
      return {
        slot,
        summary: t("encounter.selection.slot.unmatched", { slot }),
        match: playedMatch(preview.candidate, encounter, t),
      };
    case "unassigned": {
      const selection = sent.find((row) => row.officialSlot === slot);
      return selection
        ? {
            slot,
            summary: t("encounter.selection.slot.missing", { slot }),
            match: t("encounter.selection.slot.match", {
              match: selection.providerMatchRef.externalId,
            }),
          }
        : { slot, summary: t("encounter.selection.slot.empty", { slot }), match: null };
    }
    default: {
      const exhaustive: never = preview;
      return exhaustive;
    }
  }
}

/** The full EA reference and when it was played, as the candidate list shows that time. */
function playedMatch(candidate: EncounterCandidateDto, encounter: EncounterViewDto, t: Translator) {
  return t("encounter.selection.slot.played", {
    match: candidate.reference.externalId,
    time: getDateTimeFormat(t.locale, {
      timeZone: encounter.competition.timeZone,
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(candidate.occurredAt)),
  });
}
