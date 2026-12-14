import { Fragment, type Ref } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  CalendarBlankIcon,
  SealCheckIcon,
} from "@phosphor-icons/react";
import type { PublicCalendarEntryDto, PublicCompetitionStatusDto } from "@futrob/api-contracts";
import { applyStyles, Badge, Caption, Card, Eyebrow, Heading, typography } from "@futrob/ui";
import { ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { latestResults, upcomingEntries, type PortalRef } from "./public-portal-model.ts";
import { PortalMatchup } from "./public-portal-matchup.tsx";
import { PortalKickoff, PortalKickoffComparison } from "./public-portal-shared.tsx";
import { calendarStyles as styles } from "./public-portal-calendar.styles.ts";

function MatchSummary({
  entry,
  timeZone,
  paused,
  anchor,
  portalRef,
  team,
}: {
  readonly portalRef?: PortalRef;
  readonly team?: string | null;
  readonly anchor?: string;
  readonly entry: PublicCalendarEntryDto;
  readonly timeZone: string;
  readonly paused?: boolean;
}) {
  const { t } = useI18n();
  const official = entry.status === "official";
  const Icon = official ? SealCheckIcon : CalendarBlankIcon;
  const label = t(
    official
      ? "portal.cover.featured.official"
      : paused
        ? "portal.encounter.status.scheduled"
        : "portal.cover.featured.upcoming",
  );
  const round = t("portal.calendar.round", { round: entry.roundNumber });
  return (
    <article
      aria-label={label}
      {...applyStyles(styles.highlight, !!anchor && styles.calendarHighlight)}
    >
      <div {...applyStyles(styles.summaryHeader)}>
        <Eyebrow className={styles.summaryLabel}>
          <Icon aria-hidden="true" size={16} {...applyStyles(styles.summaryIcon)} />
          {label}
        </Eyebrow>
        {anchor ? (
          <a
            id={`summary-${anchor}`}
            href={`#${anchor}`}
            aria-label={t("portal.calendar.jump", {
              round,
              match: t("portal.encounter.label", {
                home: entry.homeTeamName,
                away: entry.awayTeamName,
              }),
            })}
            {...applyStyles(typography.label, styles.jump)}
          >
            {round}
            <ArrowDownIcon aria-hidden="true" size={14} />
          </a>
        ) : (
          <Caption>{round}</Caption>
        )}
      </div>
      <PortalMatchup entry={entry} portalRef={portalRef} selectedTeam={team} />
      {entry.status === "scheduled" ? (
        <PortalKickoffComparison compact iso={entry.scheduledStartAt} timeZone={timeZone} />
      ) : (
        <div {...applyStyles(styles.summaryFooter)}>
          {official && entry.resultOrigin ? (
            <Badge variant="outline">{t(`portal.encounter.origin.${entry.resultOrigin}`)}</Badge>
          ) : null}
          <PortalKickoff iso={entry.scheduledStartAt} timeZone={timeZone} />
        </div>
      )}
    </article>
  );
}

export function LatestTeamResult({
  entry,
  timeZone,
}: {
  readonly entry: PublicCalendarEntryDto;
  readonly timeZone: string;
}) {
  return (
    <Card className={styles.teamSummary}>
      <MatchSummary entry={entry} timeZone={timeZone} />
    </Card>
  );
}

// Both calendar groupings retain the original entry objects. No public match id is needed.
export function calendarHighlights(
  entries: readonly PublicCalendarEntryDto[],
  status: PublicCompetitionStatusDto,
) {
  const highlights = new Map<PublicCalendarEntryDto, string>();
  const [last] = latestResults(entries, 1);
  const next = status === "finished" ? undefined : upcomingEntries(entries, 1)[0];
  if (last) highlights.set(last, "calendar-result");
  if (next) highlights.set(next, "calendar-scheduled");
  return highlights;
}

export function CalendarMatchesSummary({
  ref,
  highlights,
  portalRef,
  team,
  timeZone,
  status,
}: {
  readonly portalRef?: PortalRef;
  readonly ref?: Ref<HTMLElement>;
  readonly highlights: ReadonlyMap<PublicCalendarEntryDto, string>;
  readonly team: string | null;
  readonly timeZone: string;
  readonly status: PublicCompetitionStatusDto;
}) {
  const { t } = useI18n();
  const [first] = highlights.keys();
  const missingResult = team && first?.status !== "official";
  const missingFixture = team && status !== "finished" && highlights.size === 1 && !missingResult;
  return (
    <Card
      className={[styles.teamSummary, styles.calendarCard, highlights.size > 1 && styles.paired]}
      role="region"
      ref={ref}
      tabIndex={-1}
      aria-label={team ? t("portal.team.calendar", { team }) : t("portal.calendar.highlights")}
    >
      {team ? (
        <div {...applyStyles(styles.clubHeader)}>
          <Heading as="h2" className={[typography.title, styles.clubTitle]}>
            <ClubCrestAvatar name={team} imageUrl={null} className={styles.clubCrest} />
            {team}
          </Heading>
          {portalRef ? (
            <Link
              params={portalRef}
              to="/$organizationSlug/$competitionKey/calendar"
              search={{}}
              activeOptions={{ exact: true }}
              resetScroll={false}
              {...applyStyles(typography.label, styles.allTeams)}
            >
              <ArrowLeftIcon aria-hidden="true" size={14} />
              {t("portal.calendar.filter.allTeams")}
            </Link>
          ) : null}
        </div>
      ) : null}
      {Array.from(highlights, ([entry, anchor], index) => (
        <Fragment key={anchor}>
          {index > 0 ? <span aria-hidden="true" {...applyStyles(styles.divider)} /> : null}
          <MatchSummary
            entry={entry}
            portalRef={portalRef}
            team={team}
            anchor={anchor}
            timeZone={timeZone}
            paused={status === "paused"}
          />
        </Fragment>
      ))}
      {missingResult || missingFixture ? (
        <Caption as="p" className={styles.summaryNote}>
          {t(missingResult ? "portal.cover.results.empty" : "portal.cover.upcoming.empty")}
        </Caption>
      ) : null}
    </Card>
  );
}
