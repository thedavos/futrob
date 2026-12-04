import type { EncounterCandidateDto } from "@futrob/api-contracts";
import { applyStyles, Badge, Button, Caption, elevation, Score, Text, vis } from "@futrob/ui";
import { CheckIcon, InfoIcon, SealCheckIcon, WarningIcon } from "@phosphor-icons/react";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import type { OfficialSlot } from "./encounter-preview.ts";
import { styles } from "./encounter-page.styles.ts";
import { type Formats } from "./encounter-parts.tsx";

export function CandidateRow({
  approvedSlot,
  assignedSlot,
  candidate,
  first,
  formats,
  onAssign,
  selectionLocked,
  slots,
  t,
}: {
  readonly approvedSlot: OfficialSlot | null;
  readonly assignedSlot: OfficialSlot | null;
  readonly candidate: EncounterCandidateDto;
  readonly first: boolean;
  readonly formats: Formats;
  readonly onAssign: (slot: OfficialSlot) => void;
  readonly selectionLocked: boolean;
  readonly slots: readonly OfficialSlot[];
  readonly t: Translator;
}) {
  const playedAt = formats.kickoff.format(new Date(candidate.occurredAt));
  const { metadata } = candidate;
  const homeLeads = candidate.home.goals > candidate.away.goals;
  const awayLeads = candidate.away.goals > candidate.home.goals;
  return (
    <li
      aria-label={t("encounter.candidate.label", {
        home: candidate.home.name,
        away: candidate.away.name,
        time: playedAt,
      })}
      {...applyStyles(
        styles.row,
        first && styles.rowFirst,
        !selectionLocked && assignedSlot !== null && styles.rowSelected,
      )}
    >
      <div {...applyStyles(styles.rowTop)}>
        <Caption as="span">
          <time dateTime={candidate.occurredAt}>{playedAt}</time>
        </Caption>
        {approvedSlot !== null ? (
          <Badge variant="approved">
            <SealCheckIcon aria-hidden="true" />
            {t("encounter.candidate.officialIn", { slot: approvedSlot })}
          </Badge>
        ) : (
          <Text look="caption" weight="semibold" className={styles.status}>
            {assignedSlot === null ? (
              t("encounter.candidate.unused")
            ) : (
              <>
                <CheckIcon aria-hidden="true" />
                {t("encounter.candidate.usedIn", { slot: assignedSlot })}
              </>
            )}
          </Text>
        )}
      </div>
      <div {...applyStyles(styles.scoreLine)}>
        <Text tone="default" weight="semibold" className={styles.scoreHome}>
          {candidate.home.name}
        </Text>
        <span {...applyStyles(styles.scorePill, elevation.sm)}>
          <Score as="span">
            <span {...applyStyles(vis.srOnly)}>
              {`${candidate.home.goals}–${candidate.away.goals}`}
            </span>
            <span aria-hidden="true">
              <span {...applyStyles(homeLeads && styles.scoreLead)}>{candidate.home.goals}</span>
              <span {...applyStyles(styles.scoreDash)}>–</span>
              <span {...applyStyles(awayLeads && styles.scoreLead)}>{candidate.away.goals}</span>
            </span>
          </Score>
        </span>
        <Text tone="default" weight="semibold" className={styles.scoreAway}>
          {candidate.away.name}
        </Text>
      </div>
      <div {...applyStyles(styles.inline)}>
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
      {selectionLocked ? (
        <Caption>{t("encounter.candidate.selectionClosed")}</Caption>
      ) : (
        <div {...applyStyles(styles.actions)}>
          {slots.map((slot) => {
            const pressed = assignedSlot === slot;
            return (
              <Button
                aria-pressed={pressed}
                key={slot}
                onClick={() => onAssign(slot)}
                variant={pressed ? "secondary" : "outline"}
              >
                {pressed ? <CheckIcon aria-hidden="true" /> : null}
                {t("encounter.candidate.useIn", { slot })}
              </Button>
            );
          })}
        </div>
      )}
    </li>
  );
}
