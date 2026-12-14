import { Fragment, useId } from "react";
import { Link } from "@tanstack/react-router";
import { CaretRightIcon } from "@phosphor-icons/react";
import type {
  GetPublicRankingResponse,
  GetPublicStandingsResponse,
  PublicCalendarEntryDto,
  PublicCompetitionDto,
  PublicRankingKindDto,
} from "@futrob/api-contracts";
import {
  applyStyles,
  Caption,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  Eyebrow,
  Heading,
  Score,
  Text,
  TextLink,
  typography,
} from "@futrob/ui";
import emptyFixturesUrl from "@/assets/illustration-pending-fixtures.webp";
import emptyResultsUrl from "@/assets/illustration-empty-matches.webp";
import { PortalEmptyLayout, PortalEmptySection } from "./public-portal-empty-section.tsx";
import { CoverStandingsCard } from "./public-portal-cover-standings.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  calendarRoundId,
  featuredCoverEncounter,
  featuredStandings,
  standingsGroupId,
  latestResults,
  organizationSlugLabel,
  publicStandingsTables,
  rankingComparisonLabel,
  upcomingEntries,
  type PortalRef,
} from "./public-portal-model.ts";
import { CoverFeaturedMatchCard, CoverGuideLinks } from "./public-portal-cover-hero.tsx";
import { PortalEncounterList } from "./public-portal-shared.tsx";
import { PortalError } from "./public-portal-states.tsx";
import { coverStyles } from "./public-portal-cover.styles.ts";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";

const COVER_LIMIT = 3;

export interface PortalCalendar {
  readonly timeZone: string;
  readonly entries: readonly PublicCalendarEntryDto[];
}

export interface CoverLeaderItem {
  readonly kind: PublicRankingKindDto;
  readonly playerName: string;
  readonly teamName: string | null;
  readonly value: number;
  readonly matchesPlayed: number;
  readonly next: { readonly playerName: string; readonly value: number } | null;
}

export function coverLeadersFromRankings(
  rankings: readonly (GetPublicRankingResponse["ranking"] | null)[],
): readonly CoverLeaderItem[] {
  const items: CoverLeaderItem[] = [];
  for (const ranking of rankings) {
    const first = ranking?.rows[0];
    if (!ranking || !first) continue;
    const next = ranking.rows[1];
    items.push({
      kind: ranking.kind,
      playerName: first.playerName,
      teamName: first.teamName,
      value: first.value,
      matchesPlayed: first.matchesPlayed,
      next: next ? { playerName: next.playerName, value: next.value } : null,
    });
  }
  return items;
}

function CoverLeadersCard({
  leaders,
  portalRef,
}: {
  readonly leaders: readonly CoverLeaderItem[];
  readonly portalRef: PortalRef;
}) {
  const { locale, t } = useI18n();
  const headingId = useId();
  const number = getNumberFormat(locale, { maximumFractionDigits: 2 });

  return (
    <Card className={coverStyles.sectionCard}>
      <CardHeader className={coverStyles.sectionHeader}>
        <Heading as="h2" className={typography.title} id={headingId}>
          {t("portal.cover.leaders")}
        </Heading>
        <TextLink
          className={coverStyles.sectionAction}
          render={<Link params={portalRef} to="/$organizationSlug/$competitionKey/rankings" />}
          text="caption"
        >
          {t("portal.cover.rankingsLink")}
          <CaretRightIcon aria-hidden="true" size={16} />
        </TextLink>
      </CardHeader>
      <CardContent className={coverStyles.sectionBody}>
        {leaders.length === 0 ? (
          <Caption as="p" className={coverStyles.emptyBody}>
            {t("portal.cover.leadersEmpty")}
          </Caption>
        ) : (
          <ul aria-labelledby={headingId} {...applyStyles(coverStyles.leadersList)}>
            {leaders.map((item) => (
              <li key={item.kind} {...applyStyles(coverStyles.leaderRowItem)}>
                <Link
                  params={portalRef}
                  search={{ kind: item.kind }}
                  to="/$organizationSlug/$competitionKey/rankings"
                  {...applyStyles(coverStyles.leaderRowLink)}
                >
                  <div {...applyStyles(coverStyles.leaderLine)}>
                    <Eyebrow>{t(`competition.rankings.kind.${item.kind}`)}</Eyebrow>
                    <CaretRightIcon
                      aria-hidden="true"
                      size={16}
                      {...applyStyles(coverStyles.caretMuted)}
                    />
                  </div>
                  <div {...applyStyles(coverStyles.leaderLine)}>
                    <Text weight="semibold" className={coverStyles.leaderName}>
                      {item.playerName}
                    </Text>
                    <Score as="span" className={coverStyles.leaderValue} size="table">
                      {number.format(item.value)}
                    </Score>
                  </div>
                  <Caption as="span" className={coverStyles.leaderDetails}>
                    <span>
                      {[
                        item.teamName,
                        t("portal.cover.matchesPlayed", { count: item.matchesPlayed }),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                    {item.next ? (
                      <span>{rankingComparisonLabel(item.value, item.next, number, t)}</span>
                    ) : null}
                  </Caption>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function CoverCalendarSection({
  entries,
  portalRef,
  timeZone,
  title,
}: {
  readonly entries: readonly PublicCalendarEntryDto[];
  readonly portalRef: PortalRef;
  readonly timeZone: string;
  readonly title: string;
}) {
  const headingId = useId();
  const { t } = useI18n();
  if (!entries.length) return null;
  const rounds = [...new Set(entries.map((entry) => entry.roundNumber))];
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
        {rounds.map((round, index) => (
          <Fragment key={round}>
            {index > 0 ? (
              <span aria-hidden="true" {...applyStyles(coverStyles.roundDivider)} />
            ) : null}
            <Link
              params={portalRef}
              to="/$organizationSlug/$competitionKey/calendar"
              hash={calendarRoundId(round)}
              {...applyStyles(typography.label, coverStyles.roundLink)}
            >
              {rounds.length === 1
                ? t("portal.cover.viewRound", { round })
                : t("portal.calendar.round", { round })}
              <CaretRightIcon aria-hidden="true" size={16} />
            </Link>
          </Fragment>
        ))}
      </CardFooter>
    </Card>
  );
}

export function PortalCoverView({
  calendar,
  competition,
  leaders = [],
  onCalendarRetry,
  portalRef,
  standings = null,
}: {
  readonly calendar: PortalCalendar | null;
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
  const results = latestResults(entries, COVER_LIMIT);
  const upcoming = finished ? [] : upcomingEntries(entries, COVER_LIMIT);
  const featured = results[0] ?? upcoming[0] ?? (finished ? null : featuredCoverEncounter(entries));
  const next = featured?.status === "official" ? upcoming[0] : null;
  const tables = standings ? publicStandingsTables(standings) : [];
  const comparison = featured ? featuredStandings(featured, competition.format, tables) : null;
  const table = comparison?.table ?? tables.find((item) => item.rows.length > 0);
  const groupAnchor =
    table?.groupLabel && tables.filter((item) => item.groupLabel).length > 1
      ? standingsGroupId(tables.indexOf(table))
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
  const standingsCard = table ? (
    <CoverStandingsCard
      comparison={comparison}
      groupAnchor={groupAnchor}
      portalRef={portalRef}
      table={table}
      podium={podium}
    />
  ) : null;
  const leadersCard = <CoverLeadersCard leaders={leaders} portalRef={portalRef} />;
  const moreFixtures =
    calendar && !onCalendarRetry && upcoming.length > 1 ? (
      <CoverCalendarSection
        portalRef={portalRef}
        entries={upcoming.slice(1)}
        timeZone={calendar.timeZone}
        title={t("portal.cover.upcoming")}
      />
    ) : null;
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
        <div {...applyStyles(coverStyles.stack, podium && coverStyles.finishedMatches)}>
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
      ) : null}
      {podium ? (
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
