import { ChampionShareButton } from "./champion-share-button.tsx";
import { Fragment, useId } from "react";
import { Link } from "@tanstack/react-router";
import { CaretRightIcon } from "@phosphor-icons/react";
import type {
  GetPublicCoverResponse,
  GetPublicStandingsResponse,
  PublicCalendarEntryDto,
  PublicCompetitionDto,
} from "@futrob/api-contracts";
import {
  applyStyles,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  Heading,
  typography,
} from "@futrob/ui";
import emptyFixturesUrl from "@/assets/illustration-pending-fixtures.webp";
import emptyResultsUrl from "@/assets/illustration-empty-matches.webp";
import {
  standingsGroupIds,
  coverRoundTargets,
  repeatedCoverRounds,
} from "./public-portal-fragments.ts";
import { PortalEmptyLayout, PortalEmptySection } from "./public-portal-empty-section.tsx";
import { CoverLeadersCard, type CoverLeaderItem } from "./public-portal-cover-leaders.tsx";
import { CoverStandingsCard } from "./public-portal-cover-standings.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  kickoffTimeOnly,
  zonedDateKey,
  featuredCoverEncounter,
  featuredStandings,
  latestResults,
  organizationSlugLabel,
  publicStandingsTables,
  upcomingEntries,
  type PortalRef,
} from "./public-portal-model.ts";
import { CoverFeaturedMatchCard, CoverGuideLinks } from "./public-portal-cover-hero.tsx";
import { PortalEncounterList } from "./public-portal-shared.tsx";
import { PortalError } from "./public-portal-states.tsx";
import { coverStyles } from "./public-portal-cover.styles.ts";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";

export { coverLeadersFromRankings, type CoverLeaderItem } from "./public-portal-cover-leaders.tsx";

const COVER_LIMIT = 3;

export interface PortalCalendar {
  readonly timeZone: string;
  readonly entries: readonly PublicCalendarEntryDto[];
}

function CoverCalendarSection({
  entries,
  repeatedRounds,
  portalRef,
  timeZone,
  title,
}: {
  readonly entries: readonly PublicCalendarEntryDto[];
  readonly repeatedRounds: ReadonlySet<number>;
  readonly portalRef: PortalRef;
  readonly timeZone: string;
  readonly title: string;
}) {
  const headingId = useId();
  const { locale, t } = useI18n();
  if (!entries.length) return null;
  const targets = coverRoundTargets(entries, repeatedRounds);
  return (
    <Card aria-labelledby={headingId} className={coverStyles.sectionCard}>
      <CardHeader className={coverStyles.sectionHeader}>
        <Heading as="h2" className={typography.title} id={headingId}>
          {title}
        </Heading>
      </CardHeader>
      <CardContent className={[coverStyles.sectionBody, coverStyles.matchList]}>
        <PortalEncounterList cover calendarRef={portalRef} entries={entries} timeZone={timeZone} />
      </CardContent>
      <CardFooter className={coverStyles.roundFooter}>
        {Array.from(targets, ([hash, entry], index) => {
          const round = entry.roundNumber;
          const other = entries.find((item) => item !== entry && item.roundNumber === round);
          let accessibleLabel: string | undefined;
          let label = t(targets.size === 1 ? "portal.cover.viewRound" : "portal.calendar.round", {
            round,
          });
          if (targets.size > 1 && other) {
            const iso = entry.scheduledStartAt;
            const sameDay =
              zonedDateKey(iso, timeZone) === zonedDateKey(other.scheduledStartAt, timeZone);
            const when = (start: string) =>
              sameDay
                ? kickoffTimeOnly(start, timeZone, locale)
                : getDateTimeFormat(locale, { day: "numeric", month: "short", timeZone }).format(
                    new Date(start),
                  );
            const kickoff = when(iso);
            const club =
              entry.homeTeamName === other.homeTeamName ? entry.awayTeamName : entry.homeTeamName;
            const detail = kickoff === when(other.scheduledStartAt) ? club : kickoff;
            const shortRound = t("portal.calendar.roundShort", { round });
            label = `${shortRound} · ${detail}`;
            const matchup = t("portal.encounter.label", {
              home: entry.homeTeamName,
              away: entry.awayTeamName,
            });
            accessibleLabel = `${detail === entry.homeTeamName ? shortRound : label} · ${matchup}`;
          }
          return (
            <Fragment key={hash}>
              {index > 0 ? (
                <span aria-hidden="true" {...applyStyles(coverStyles.roundDivider)} />
              ) : null}
              <Link
                params={portalRef}
                to="/$organizationSlug/$competitionKey/calendar"
                hash={hash}
                aria-label={accessibleLabel}
                {...applyStyles(typography.label, coverStyles.roundLink)}
              >
                {label}
                <CaretRightIcon
                  aria-hidden="true"
                  size={16}
                  {...applyStyles(coverStyles.roundCaret)}
                />
              </Link>
            </Fragment>
          );
        })}
      </CardFooter>
    </Card>
  );
}

export function PortalCoverView({
  calendar,
  championGraphic,
  competition,
  leaders = [],
  onCalendarRetry,
  portalRef,
  standings = null,
}: {
  readonly calendar: PortalCalendar | null;
  readonly championGraphic?: GetPublicCoverResponse["championGraphic"];
  readonly competition: PublicCompetitionDto;
  readonly leaders?: readonly CoverLeaderItem[];
  readonly onCalendarRetry?: () => void;
  readonly portalRef: PortalRef;
  readonly standings?: GetPublicStandingsResponse["standings"] | null;
}) {
  const { t } = useI18n();
  const entries = calendar?.entries ?? [];
  const finished = competition.status === "finished";
  const hasTeams = competition.approvedTeamCount > 0;
  const repeatedRounds = repeatedCoverRounds(entries, competition.format);
  const results = latestResults(entries, COVER_LIMIT);
  const upcoming = finished ? [] : upcomingEntries(entries, COVER_LIMIT);
  const featured = results[0] ?? upcoming[0] ?? (finished ? null : featuredCoverEncounter(entries));
  const next = featured?.status === "official" ? upcoming[0] : null;
  const tables = standings ? publicStandingsTables(standings) : [];
  const comparison = featured ? featuredStandings(featured, competition.format, tables) : null;
  const table = comparison?.table ?? tables.find((item) => item.rows.length > 0);
  const groupAnchor =
    table?.groupLabel && tables.filter((item) => item.groupLabel).length > 1
      ? standingsGroupIds(tables)[tables.indexOf(table)]
      : undefined;
  // A group's first-place team is never the overall leader. A playoff table isn't a final podium.
  const leader = table?.rows[0];
  const podium =
    finished &&
    (competition.format === "league" || competition.format === "swiss") &&
    tables.length === 1 &&
    !!table &&
    table.stageKind !== "groups" &&
    leader?.position === 1 &&
    !leader.withdrawn &&
    leader.teamName === competition.championName &&
    !table.rows.some((row, index) => index > 0 && row.position === 1);
  const showSummary = !!table || leaders.length > 0;
  const showMatches = !!featured || !!onCalendarRetry || !showSummary || !finished;
  const championAction = championGraphic ? (
    <ChampionShareButton
      key={championGraphic.version}
      graphic={championGraphic}
      portalRef={portalRef}
    />
  ) : null;
  const standingsCard = table ? (
    <CoverStandingsCard
      comparison={comparison}
      groupAnchor={groupAnchor}
      portalRef={portalRef}
      table={table}
      podium={podium}
    />
  ) : null;
  const moreFixtures =
    calendar && !onCalendarRetry && upcoming.length > 1 ? (
      <CoverCalendarSection
        repeatedRounds={repeatedRounds}
        portalRef={portalRef}
        entries={upcoming.slice(1)}
        timeZone={calendar.timeZone}
        title={t("portal.cover.upcoming")}
      />
    ) : null;
  const singleMatch =
    !!featured &&
    !!table &&
    !podium &&
    !onCalendarRetry &&
    results.length <= 1 &&
    !moreFixtures &&
    !next;
  const leadersCard = (
    <CoverLeadersCard fullWidth={singleMatch} leaders={leaders} portalRef={portalRef} />
  );
  return (
    <div
      {...applyStyles(
        podium || ((showSummary || moreFixtures) && showMatches)
          ? coverStyles.topGrid
          : coverStyles.stack,
        podium && showMatches && coverStyles.podiumGrid,
      )}
    >
      {podium ? standingsCard : null}
      {showMatches ? (
        <div
          {...applyStyles(
            coverStyles.stack,
            podium && coverStyles.finishedMatches,
            singleMatch && coverStyles.stretch,
          )}
        >
          {championAction}
          {onCalendarRetry ? (
            <PortalError onRetry={onCalendarRetry} />
          ) : featured && calendar ? (
            <>
              <CoverFeaturedMatchCard
                competition={competition}
                entry={featured}
                next={next ?? null}
                comparison={comparison}
                groupAnchor={comparison ? groupAnchor : undefined}
                portalRef={portalRef}
                timeZone={calendar.timeZone}
              />
              <CoverCalendarSection
                repeatedRounds={repeatedRounds}
                portalRef={portalRef}
                entries={results.slice(1)}
                timeZone={calendar.timeZone}
                title={t("portal.cover.results")}
              />
              {showSummary ? moreFixtures : null}
            </>
          ) : finished ? (
            <PortalEmptySection
              title={t("portal.cover.finished.title")}
              description={t("portal.cover.finished.description")}
              illustration={emptyResultsUrl}
              portalRef={portalRef}
              destination={hasTeams ? "teams" : "organization"}
              label={t(hasTeams ? "portal.viewTeams" : "portal.viewOrganization")}
              detail={
                hasTeams
                  ? t("portal.confirmedTeams", { count: competition.approvedTeamCount })
                  : organizationSlugLabel(portalRef.organizationSlug)
              }
            />
          ) : (
            <PortalEmptyLayout
              title={t("portal.noFixture.title")}
              description={t("portal.noFixture.description")}
              illustration={emptyFixturesUrl}
            >
              <CoverGuideLinks portalRef={portalRef} competition={competition} />
            </PortalEmptyLayout>
          )}
        </div>
      ) : (
        championAction
      )}
      {singleMatch ? (
        <>
          {standingsCard}
          {leadersCard}
        </>
      ) : podium ? (
        leadersCard
      ) : showSummary ? (
        <div {...applyStyles(coverStyles.stack)}>
          {standingsCard}
          {leadersCard}
        </div>
      ) : (
        moreFixtures
      )}
    </div>
  );
}
