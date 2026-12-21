"use client";
import { MatchScore, MatchMarker } from "@/shared/presentation/match-score.tsx";
import { rounds } from "./competition-encounters-rounds.styles.ts";

import { useId, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { CalendarBlankIcon, EyeIcon } from "@phosphor-icons/react";
import type { CompetitionEncounterDto, CompetitionEncounterStatusDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Button,
  Caption,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DropdownMenu,
  DropdownMenuActionsTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuGroup,
  DropdownMenuLabel,
  typography,
  vis,
} from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { StatusBadge } from "@/shared/presentation/status/status-badge.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { WorkspaceClubCrest } from "@/shared/presentation/club-crest-avatar.tsx";
import {
  encounterRoundKey,
  encounterScoreView,
  NO_ENCOUNTER_FILTERS,
  type CompetitionEncountersFilters,
  type EncounterScoreView,
} from "./competition-encounters-model.ts";
import { styles } from "./competition-encounters-page.styles.ts";
import { encounterLink, type EncounterDetailSearch } from "./encounter-list-return.ts";

export type EncounterRowContext = {
  readonly organizationId: string;
  readonly competitionId: string;
  readonly returnSearch: EncounterDetailSearch;
  readonly timeZone: string;
  readonly timeFormat: Intl.DateTimeFormat;
  readonly dateFormat: Intl.DateTimeFormat;
  readonly onFiltersChange: (next: CompetitionEncountersFilters) => void;
};

export function encounterFormatLabel(item: CompetitionEncounterDto, t: Translator) {
  const count = t("encounters.list.slots", { count: item.officialMatchCount });
  if (item.officialMatchCount === 1) return count;
  return [
    count,
    item.resolutionMode === "aggregate_score"
      ? t("encounter.preview.aggregate")
      : t("encounters.manage.independent"),
  ].join(" · ");
}

export function EncounterRow({
  competitionId,
  organizationId,
  encounter,
  returnSearch,
  roundLabel,
  timeFormat,
  dateFormat,
  timeZone,
  onFiltersChange,
  showDate,
  showFormat,
}: EncounterRowContext & {
  readonly encounter: CompetitionEncounterDto;
  readonly roundLabel: string;
  readonly showDate: boolean;
  readonly showFormat: boolean;
}) {
  const { t } = useI18n();
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const { home, away, status, administrativeKind } = encounter;
  const names = { home: home.name, away: away.name };
  const link = encounterLink(
    { orgId: organizationId, competitionId, encounterId: encounter.encounterId },
    returnSearch,
  );
  const score = encounterScoreView(encounter);
  const kickoff = new Date(encounter.scheduledStartAt);
  const date = dateFormat.format(kickoff);
  const time = timeFormat.format(kickoff);
  const format = encounterFormatLabel(encounter, t);
  const administrative = administrativeKind
    ? t(`encounter.administrative.kind.${administrativeKind}`)
    : null;
  const state = t(`encounters.list.status.${status}`);
  const team = (name: string, isHome: boolean) => (
    <span
      {...applyStyles(
        rounds.team,
        isHome && rounds.home,
        score &&
          score.kind !== "independent" &&
          score.leader === (isHome ? "away" : "home") &&
          rounds.muted,
      )}
    >
      <WorkspaceClubCrest name={name} imageUrl={null} className={rounds.crest} />
      <span>{name}</span>
    </span>
  );
  const matchup = (
    <div {...applyStyles(rounds.matchup)}>
      {team(home.name, true)}
      {score ? (
        <div {...applyStyles(rounds.result)}>
          <ScoreCenter encounterStatus={status} score={score} t={t} />
        </div>
      ) : (
        <span aria-hidden {...applyStyles(typography.caption, rounds.desktop, rounds.muted)}>
          <MatchMarker size="fixture">{t("encounter.vs")}</MatchMarker>
        </span>
      )}
      {team(away.name, false)}
    </div>
  );
  return (
    <>
      <Link
        {...link}
        aria-label={t("encounters.list.open", names)}
        aria-describedby={id}
        {...applyStyles(rounds.row, rounds.interactive)}
      >
        <span id={id} {...applyStyles(vis.srOnly)}>
          {[
            roundLabel,
            date,
            time,
            format,
            score && scoreAccessibleLabel(score, t),
            state,
            administrative,
          ]
            .filter(Boolean)
            .join(" ")}
        </span>
        <time dateTime={encounter.scheduledStartAt} {...applyStyles(rounds.time)}>
          {showDate && <span {...applyStyles(typography.caption, rounds.muted)}>{date}</span>}
          {time}
        </time>
        {matchup}
        <div {...applyStyles(typography.label, rounds.status, rounds.muted)}>
          <StatusBadge
            domain="encounter"
            status={status}
            label={t(`encounters.manage.status.${status}`)}
          />
          {administrative && <span>{administrative}</span>}
        </div>
        {showFormat && <span {...applyStyles(typography.caption, rounds.format)}>{format}</span>}
      </Link>
      <DropdownMenu>
        <DropdownMenuActionsTrigger label={t("fixture.actions.for", names)} ref={trigger} />
        <DropdownMenuContent
          align="end"
          contextLabel={home.name + " " + t("encounter.vs") + " " + away.name}
        >
          <DropdownMenuItem onClick={() => setOpen(true)}>
            <EyeIcon aria-hidden />
            {t("encounters.manage.quick")}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() =>
              onFiltersChange({
                ...NO_ENCOUNTER_FILTERS,
                order: returnSearch.order,
                roundKey: encounterRoundKey(encounter.round),
              })
            }
          >
            <CalendarBlankIcon aria-hidden />
            {t("encounters.manage.showRound", { round: roundLabel })}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t("encounters.manage.filterTeam")}</DropdownMenuLabel>
            {[home, away].map((side) => (
              <DropdownMenuItem
                key={side.teamId}
                aria-label={t("encounters.manage.showTeam", { team: side.name })}
                onClick={() =>
                  onFiltersChange({
                    ...NO_ENCOUNTER_FILTERS,
                    order: returnSearch.order,
                    teamId: side.teamId,
                  })
                }
              >
                <WorkspaceClubCrest name={side.name} imageUrl={null} className={rounds.crest} />
                {side.name}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent finalFocus={trigger} closeLabel={t("common.close")}>
          <DialogHeader>
            <DialogTitle>{roundLabel}</DialogTitle>
            <DialogDescription>
              {date} · {time} · {timeZone}
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <div {...applyStyles(rounds.preview)}>
              {matchup}
              {score && <span {...applyStyles(vis.srOnly)}>{scoreAccessibleLabel(score, t)}</span>}
              <div {...applyStyles(rounds.previewMeta)}>
                <StatusBadge domain="encounter" status={status} />
                <Caption as="p">{[administrative, format].filter(Boolean).join(" · ")}</Caption>
              </div>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button role="link" dense render={<Link {...link} />}>
              {t("fixture.actions.view")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

const legsText = (legs: readonly { homeGoals: number; awayGoals: number }[]) =>
  legs.map((leg) => `${leg.homeGoals}–${leg.awayGoals}`).join(" · ");

/** The official score as the row's description reads it, since the link name replaces its text. */
export function scoreAccessibleLabel(score: EncounterScoreView, t: Translator): string {
  switch (score.kind) {
    case "single":
      return t("encounters.list.score.singleAria", {
        home: score.homeGoals,
        away: score.awayGoals,
      });
    case "aggregate":
      return t("encounters.list.score.aggregateAria", {
        home: score.aggregateHome,
        away: score.aggregateAway,
        legs: legsText(score.legs),
      });
    case "independent":
      return t("encounters.list.score.seriesAria", { legs: legsText(score.legs) });
    default: {
      const exhaustive: never = score;
      return exhaustive;
    }
  }
}

/** Visual score only: the row's description carries the spoken one. */
export function ScoreCenter({
  encounterStatus,
  onPitch = false,
  score,
  t,
}: {
  readonly onPitch?: boolean;
  readonly encounterStatus: CompetitionEncounterStatusDto;
  readonly score: EncounterScoreView | null;
  readonly t: Translator;
}) {
  if (score) {
    return (
      <div aria-hidden="true" {...applyStyles(styles.scoreCenter)}>
        {score.kind === "independent" ? (
          <span {...applyStyles(styles.legs)}>
            {score.legs.map((leg, index) => (
              <MatchScore key={index} home={leg.homeGoals} away={leg.awayGoals} size="inline" />
            ))}
          </span>
        ) : (
          <MatchScore
            home={score.kind === "single" ? score.homeGoals : score.aggregateHome}
            away={score.kind === "single" ? score.awayGoals : score.aggregateAway}
            leader={score.leader}
            size={onPitch ? "detail" : "inline"}
          />
        )}
        {score.kind === "aggregate" && (
          <Caption as="span" className={styles.scoreSubLabel}>
            {t("encounters.list.score.aggregateMeta", { legs: legsText(score.legs) })}
          </Caption>
        )}
      </div>
    );
  }

  if (encounterStatus === "awaiting_result" || onPitch) {
    return (
      <div {...applyStyles(styles.scoreCenter)}>
        <span
          aria-hidden="true"
          {...applyStyles(styles.scorePending, onPitch && styles.pitchPlaceholder)}
        >
          – : –
        </span>
      </div>
    );
  }

  return (
    <div {...applyStyles(styles.scoreCenter)}>
      <span aria-hidden="true" {...applyStyles(styles.vs)}>
        {t("encounter.vs")}
      </span>
    </div>
  );
}
