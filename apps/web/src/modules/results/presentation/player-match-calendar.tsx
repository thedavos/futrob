"use client";

import { PageHeading } from "@/shared/presentation/page-heading.tsx";
import { useId, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRightIcon,
  CalendarStarIcon,
  ChartBarIcon,
  CaretRightIcon,
  GlobeHemisphereWestIcon,
} from "@phosphor-icons/react";
import type {
  CompetitionCoverDto,
  CompetitionEncounterDto,
  ListCompetitionEncountersResponse,
} from "@futrob/api-contracts";
import { applyStyles, Badge, buttonVariants, Heading, Skeleton, typography, vis } from "@futrob/ui";
import trophy from "@/assets/trophy.webp";
import { competitionCoverSrc } from "@/modules/competitions/presentation/competition-cover-assets.ts";
import { TeamShield, TeamWatermark } from "@/shared/presentation/competition-team-shield.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { MatchPitchSurface } from "@/shared/presentation/match-pitch-surface.tsx";
import { StatusBadge } from "@/shared/presentation/status/status-badge.tsx";
import { useExpiryRefresh } from "@/shared/presentation/use-expiry-refresh.ts";
import { encounterRoundLabel } from "./competition-encounters-labels.ts";
import {
  encounterRoundKey,
  encounterScoreView,
  nextScheduledEncounter,
  roundOption,
} from "./competition-encounters-model.ts";
import { ScoreCenter, scoreAccessibleLabel } from "./competition-encounters-rows.tsx";
import { encounterLink, type EncounterDetailSearch } from "./encounter-list-return.ts";
import { calendarStyles as styles } from "./player-match-calendar.styles.ts";

export function PlayerMatchesFrame({
  children,
  competition,
  cover,
}: {
  readonly children: ReactNode;
  readonly competition?: ListCompetitionEncountersResponse["competition"];
  readonly cover?: CompetitionCoverDto;
}) {
  const { t } = useI18n();
  const title = t("pages.competitionPlayer.matches.title");
  return (
    <main {...applyStyles(styles.page)}>
      <div {...applyStyles(styles.header)}>
        <PageHeading
          title={title}
          breadcrumb={[
            {
              label: t("player.competitions.explore.breadcrumb.competitions"),
              link: <Link to="/player/competitions" />,
            },
            ...(competition
              ? [
                  {
                    label: competition.name,
                    link: (
                      <Link
                        to="/player/competitions/$competitionId"
                        params={{ competitionId: competition.id }}
                      />
                    ),
                  },
                ]
              : []),
            { label: title },
          ]}
          identity={
            <img
              src={cover ? competitionCoverSrc(cover) : trophy}
              alt=""
              data-outline="none"
              {...applyStyles(styles.trophy)}
            />
          }
          actions={
            competition && (
              <div {...applyStyles(styles.links)}>
                <span {...applyStyles(typography.caption, styles.line, styles.muted)}>
                  <GlobeHemisphereWestIcon aria-hidden size={16} />
                  {competition.timeZone}
                </span>
                <Link
                  to="/player/competitions/$competitionId/stats"
                  params={{ competitionId: competition.id }}
                  {...applyStyles(typography.label, styles.line, styles.statsLink)}
                >
                  <ChartBarIcon aria-hidden size={16} />
                  {t("pages.competitionPlayer.stats.title")}
                </Link>
              </div>
            )
          }
        />
      </div>
      {children}
    </main>
  );
}

export function PlayerCalendarSkeleton() {
  const { t } = useI18n();
  return (
    <section
      aria-busy="true"
      aria-label={t("encounters.list.loading")}
      {...applyStyles(styles.list)}
    >
      <Skeleton className={styles.loadingFilters} />
      <Skeleton className={styles.loadingFeature} />
      <Skeleton className={styles.loadingRow} />
      <Skeleton className={styles.loadingRow} />
    </section>
  );
}

type CalendarContext = {
  readonly organizationId: string;
  readonly competitionId: string;
  readonly returnSearch: EncounterDetailSearch;
  readonly shortDateFormat: Intl.DateTimeFormat;
  readonly timeFormat: Intl.DateTimeFormat;
  readonly withStage: boolean;
};

export function PlayerCalendar({
  encounters,
  ...context
}: CalendarContext & {
  readonly encounters: readonly CompetitionEncounterDto[];
}) {
  const { t } = useI18n();
  const now = new Date();
  const next = nextScheduledEncounter(encounters, now);
  useExpiryRefresh(now, next ? [{ expiresAt: next.scheduledStartAt }] : undefined);
  const remaining = encounters.filter((item) => item.encounterId !== next?.encounterId);
  return (
    <>
      {next && <CalendarMatch {...context} encounter={next} featured />}
      {remaining.length > 0 && (
        <div>
          <div {...applyStyles(styles.summary)}>
            <Heading as="h2" className={typography.title}>
              {t("player.home.calendar")}
            </Heading>
            <span {...applyStyles(typography.caption, styles.muted)}>
              {remaining.some((item) => item.officialMatchCount > 1)
                ? t("encounters.list.summary", {
                    count: remaining.length,
                    rounds: new Set(remaining.map((item) => encounterRoundKey(item.round))).size,
                  })
                : t("player.matches.results.count", { count: remaining.length })}
            </span>
          </div>
          <ol {...applyStyles(styles.list)}>
            {remaining.map((item) => (
              <li key={item.encounterId}>
                <CalendarMatch {...context} encounter={item} />
              </li>
            ))}
          </ol>
        </div>
      )}
    </>
  );
}

function CalendarMatch({
  encounter,
  featured = false,
  organizationId,
  competitionId,
  returnSearch,
  shortDateFormat,
  timeFormat,
  withStage,
}: CalendarContext & {
  readonly encounter: CompetitionEncounterDto;
  readonly featured?: boolean;
}) {
  const { t } = useI18n();
  const id = useId();
  const { home, away, scheduledStartAt, status, officialMatchCount, administrativeKind } =
    encounter;
  const round = encounterRoundLabel(roundOption(encounter.round), withStage, t);
  const date = new Date(scheduledStartAt);
  const day = shortDateFormat.format(date);
  const time = timeFormat.format(date);
  const slots = t("encounters.list.slots", { count: officialMatchCount });
  const score = encounterScoreView(encounter);
  const showTime = status === "scheduled";
  const slotNote =
    officialMatchCount > 1 ? (
      <span {...applyStyles(typography.caption, styles.muted)}>{slots}</span>
    ) : null;
  return (
    <Link
      {...encounterLink(
        { orgId: organizationId, competitionId, encounterId: encounter.encounterId },
        returnSearch,
      )}
      aria-label={t("encounters.list.open", { home: home.name, away: away.name })}
      aria-describedby={id}
      {...applyStyles(styles.link)}
    >
      <span id={id} {...applyStyles(vis.srOnly)}>
        {featured && t("player.home.next")} {round} · {day} · {time} · {slots} ·{" "}
        {t(`encounters.list.status.${status}`)}
        {score && ` · ${scoreAccessibleLabel(score, t)}`}
        {administrativeKind && ` · ${t(`encounter.administrative.kind.${administrativeKind}`)}`}
      </span>
      <MatchPitchSurface
        watermarks={
          <>
            <TeamWatermark side="home" name={home.name} />
            <TeamWatermark side="away" name={away.name} />
          </>
        }
      >
        <div
          aria-hidden="true"
          {...applyStyles(styles.content, featured ? styles.featured : styles.row)}
        >
          {featured ? (
            <div {...applyStyles(styles.top)}>
              <span {...applyStyles(typography.label, styles.line, styles.next)}>
                <CalendarStarIcon size={18} />
                {t("player.home.next")}
              </span>
              <span {...applyStyles(typography.caption, styles.muted, styles.when)}>
                {round} · {day}
              </span>
            </div>
          ) : (
            <div {...applyStyles(styles.meta)}>
              <span {...applyStyles(typography.label)}>{round}</span>
              <span {...applyStyles(typography.caption, styles.muted)}>
                {day}
                {!showTime && ` · ${time}`}
              </span>
              {slotNote}
            </div>
          )}
          <div {...applyStyles(styles.pair, featured && styles.bigPair)}>
            <div {...applyStyles(styles.club, featured && styles.bigClub)}>
              <span {...applyStyles(styles.clubName, featured && styles.bigName)}>{home.name}</span>
              <TeamShield name={home.name} />
            </div>
            {showTime ? (
              <time
                dateTime={scheduledStartAt}
                {...applyStyles(
                  featured ? typography.score : typography.title,
                  styles.kickoff,
                  featured && styles.featuredTime,
                )}
              >
                {time}
              </time>
            ) : (
              <ScoreCenter encounterStatus={status} score={score} t={t} onPitch />
            )}
            <div {...applyStyles(styles.club, styles.away, featured && styles.bigClub)}>
              <span {...applyStyles(styles.clubName, featured && styles.bigName)}>{away.name}</span>
              <TeamShield name={away.name} />
            </div>
          </div>
          {featured ? (
            <>
              {slotNote}
              <span
                {...applyStyles(typography.label, buttonVariants.default, styles.line, styles.cta)}
              >
                {t("player.competitions.match")}
                <ArrowRightIcon size={16} />
              </span>
            </>
          ) : (
            <>
              <div {...applyStyles(styles.status)}>
                <StatusBadge
                  domain="encounter"
                  status={status}
                  appearance="inline"
                  className={styles.badge}
                />
                {administrativeKind && (
                  <Badge variant="outline">
                    {t(`encounter.administrative.kind.${administrativeKind}`)}
                  </Badge>
                )}
              </div>
              <CaretRightIcon size={16} {...applyStyles(styles.arrow)} />
            </>
          )}
        </div>
      </MatchPitchSurface>
    </Link>
  );
}
