import type { EncounterCandidateDto, EncounterViewDto } from "@futrob/api-contracts";
import { applyStyles, Badge, Button, Caption, Text } from "@futrob/ui";
import { CheckIcon, InfoIcon, PlusIcon, SealCheckIcon, WarningIcon } from "@phosphor-icons/react";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { candidateOrientation, type OfficialSlot } from "@futrob/sdk";
import { styles } from "./encounter-page.styles.ts";
import { compareTime } from "@futrob/shared-kernel";
import { TeamScoreLine, type Formats } from "./encounter-parts.tsx";

export function CandidateRow({
  approvedSlot,
  assignedSlot,
  candidate,
  first,
  formats,
  onAssign,
  selectionLocked,
  view,
  proposedSlot,
  canAssign,
  t,
}: {
  readonly approvedSlot: OfficialSlot | null;
  readonly assignedSlot: OfficialSlot | null;
  readonly candidate: EncounterCandidateDto;
  readonly first: boolean;
  readonly formats: Formats;
  readonly onAssign: (slot: OfficialSlot) => void;
  readonly selectionLocked: boolean;
  readonly view: EncounterViewDto;
  readonly proposedSlot: OfficialSlot | null;
  readonly canAssign: boolean;
  readonly t: Translator;
}) {
  const playedAt = formats.kickoff.format(new Date(candidate.occurredAt));
  const orientation = candidateOrientation(view, candidate);
  const reversed = orientation === "reversed";
  const matched = orientation !== null;
  const reference = t("encounter.candidate.reference", { match: candidate.reference.externalId });
  return (
    <li
      aria-label={`${t("encounter.candidate.label", {
        home: candidate.home.name,
        away: candidate.away.name,
        time: playedAt,
      })} · ${reference}`}
      {...applyStyles(
        styles.row,
        first && styles.rowFirst,
        !selectionLocked && assignedSlot !== null && styles.rowSelected,
      )}
    >
      <div {...applyStyles(styles.rowTop)}>
        <Text as="span" weight="semibold">
          <time dateTime={candidate.occurredAt}>{playedAt}</time>
        </Text>
        {approvedSlot !== null ? (
          <Badge variant="approved">
            <SealCheckIcon aria-hidden="true" />
            {t("encounter.candidate.officialIn", { slot: approvedSlot })}
          </Badge>
        ) : (
          <Text look="caption" weight="semibold" className={styles.status}>
            {assignedSlot === null ? (
              proposedSlot ? (
                t("encounter.candidate.proposed", { slot: proposedSlot })
              ) : (
                t("encounter.candidate.unused")
              )
            ) : (
              <>
                <CheckIcon aria-hidden="true" />
                {t("encounter.candidate.usedIn", { slot: assignedSlot })}
              </>
            )}
          </Text>
        )}
      </div>
      {matched ? (
        <TeamScoreLine
          view={view}
          score={{
            home: reversed ? candidate.away.goals : candidate.home.goals,
            away: reversed ? candidate.home.goals : candidate.away.goals,
          }}
        />
      ) : (
        <Text className={styles.warning}>{t("encounter.slot.unmatched")}</Text>
      )}
      <CandidateDetails view={view} candidate={candidate} t={t} />
      {selectionLocked ? (
        <Caption>{t("encounter.candidate.selectionClosed")}</Caption>
      ) : !canAssign || !matched ? null : (
        <div {...applyStyles(styles.assignmentActions)}>
          {view.officialMatches.map(({ officialSlot: slot }) => {
            const pressed = assignedSlot === slot;
            return (
              <Button
                aria-label={t("encounter.candidate.useIn", { slot })}
                aria-pressed={pressed}
                key={slot}
                onClick={() => onAssign(slot)}
                className={styles.assignButton}
                variant={pressed ? "secondary" : "outline"}
              >
                {pressed ? <CheckIcon aria-hidden="true" /> : <PlusIcon aria-hidden="true" />}
                {t("encounter.slot.label", { slot })}
              </Button>
            );
          })}
        </div>
      )}
    </li>
  );
}

export function CandidateDetails({
  candidate,
  view,
  t,
}: {
  readonly candidate: EncounterCandidateDto;
  readonly view: EncounterViewDto;
  readonly t: Translator;
}) {
  const { metadata } = candidate;
  const reversed = candidateOrientation(view, candidate) === "reversed";
  const eaScore = `${candidate.home.name} ${candidate.home.goals}–${candidate.away.goals} ${candidate.away.name}`;
  const reference = t("encounter.candidate.reference", { match: candidate.reference.externalId });
  return (
    <>
      <div {...applyStyles(styles.sectionCopy)}>
        <Caption className={styles.teamName}>
          {reversed ? `${t("encounter.candidate.reversed")} · ` : ""}
          {eaScore}
        </Caption>
        <Caption className={styles.teamName}>{reference}</Caption>
      </div>
      <div {...applyStyles(styles.inline)}>
        <Caption as="span">{kickoffOffset(view, candidate, t)}</Caption>
        <Caption as="span">
          {metadata.durationSeconds === null
            ? t("encounter.candidate.durationUnknown")
            : t("encounter.candidate.duration", {
                minutes: Math.round(metadata.durationSeconds / 60),
              })}
        </Caption>
        <Caption as="span">
          {t("encounter.candidate.players", { count: candidate.playerObservationCount })}
        </Caption>
        {metadata.wasDisconnected ? (
          <Badge variant="warning">
            <WarningIcon aria-hidden="true" />
            {t("encounter.candidate.disconnected")}
          </Badge>
        ) : null}
        {metadata.winnerByForfeit ? (
          <Badge variant="warning">
            <WarningIcon aria-hidden="true" />
            {t("encounter.candidate.forfeit")}
          </Badge>
        ) : null}
        {metadata.completeness === "complete" ? null : (
          <Badge variant="neutral">
            <InfoIcon aria-hidden="true" />
            {metadata.completeness === "partial"
              ? t("encounter.candidate.partial")
              : t("encounter.candidate.unverified")}
          </Badge>
        )}
      </div>
    </>
  );
}

// The nearest kickoff is context only. Association and eligibility remain server decisions.
export function nearestKickoff(view: EncounterViewDto, candidate: EncounterCandidateDto) {
  const at = new Date(candidate.occurredAt);
  const offsets = view.officialMatches.map((match) => ({
    slot: match.officialSlot,
    delta: compareTime(at, new Date(match.scheduledStartAt)),
  }));
  const nearest = offsets.reduce((best, item) =>
    Math.abs(item.delta) < Math.abs(best.delta) ? item : best,
  );
  return { nearest, simultaneous: offsets.every((item) => item.delta === nearest.delta) };
}

export function kickoffOffset(
  view: EncounterViewDto,
  candidate: EncounterCandidateDto,
  t: Translator,
) {
  const { nearest, simultaneous } = nearestKickoff(view, candidate);
  const minutes = Math.round(Math.abs(nearest.delta) / 60_000);
  const relative =
    minutes === 0
      ? t("encounter.candidate.onTime")
      : t(nearest.delta < 0 ? "encounter.candidate.before" : "encounter.candidate.after", {
          minutes,
        });
  return simultaneous
    ? relative
    : `${t("encounter.slot.label", { slot: nearest.slot })} · ${relative}`;
}
