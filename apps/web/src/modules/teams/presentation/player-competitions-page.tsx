"use client";

import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRightIcon, CalendarBlankIcon, CompassIcon, ShieldIcon } from "@phosphor-icons/react";
import {
  applyStyles,
  LoadingIndicator,
  Button,
  EmptyState,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateTitle,
  Heading,
  PageHeader,
  PageHeaderTitle,
  Skeleton,
  typography,
} from "@futrob/ui";
import type { NextEncounterDto } from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import pitch from "@/assets/background-match.webp";
import trophy from "@/assets/trophy-cup.webp";
import { useMyAccessibleCompetitionsQuery } from "@/modules/competitions/presentation/competition-queries.ts";
import { competitionCoverSrc } from "@/modules/competitions/presentation/competition-cover-assets.ts";
import { encounterLink } from "@/modules/results/presentation/encounter-list-return.ts";
import { AccessDeniedState } from "@/shared/presentation/access-denied-state.tsx";
import { ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import { useLiveStatus } from "@/shared/presentation/live-status-region.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { StatusBadge } from "@/shared/presentation/status/status-badge.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { PlayerCompetitionsEmptySection } from "./player-competitions-empty-section.tsx";
import { PlayerCompetitionFilters } from "./player-competitions-filters.tsx";
import {
  filterPlayerCompetitions,
  playerCompetitions,
  type PlayerCompetition,
  type PlayerCompetitionsSearch,
} from "./player-competitions-model.ts";
import { styles } from "./player-competitions-page.styles.ts";
import { useMyTeamsQuery, useMyNextEncounterQuery } from "./player-queries.ts";

type Props = {
  readonly search: PlayerCompetitionsSearch;
  readonly onSearchChange: (search: PlayerCompetitionsSearch) => void;
};

function denied(error: Error | null) {
  return error instanceof FutrobApiError && (error.status === 401 || error.status === 403);
}

export function PlayerCompetitionsPage({ search, onSearchChange }: Props) {
  const { t } = useI18n();
  const teams = useMyTeamsQuery();
  const forbidden = denied(teams.error);
  const memberships = forbidden ? [] : (teams.data?.teams ?? []);
  const hasTeams = memberships.length > 0;
  const catalog = useMyAccessibleCompetitionsQuery(hasTeams);
  const next = useMyNextEncounterQuery(hasTeams);
  const rows = playerCompetitions(
    memberships,
    denied(catalog.error) ? [] : (catalog.data?.competitions ?? []),
    t("player.competitions.unnamed"),
  );
  const empty = teams.isSuccess && !hasTeams;
  const loading = teams.isPending || (hasTeams && catalog.isPending);
  useLiveStatus(loading ? t("player.competitions.loading") : "");
  const model = filterPlayerCompetitions(rows, search);
  const single = rows.length === 1;
  const encounter = denied(next.error) ? null : next.data?.encounter;
  const showEncounter =
    encounter &&
    model.visible.some(
      (row) =>
        row.id === encounter.competition.id &&
        row.team.organizationId === encounter.competition.organizationId,
    );
  return (
    <main {...applyStyles(styles.page)}>
      <PageHeader className={styles.header}>
        <PageHeaderTitle>{t("pages.player.competitions.title")}</PageHeaderTitle>
        {!empty && !forbidden ? (
          <Button
            type="button"
            variant="outline"
            className={styles.explore}
            aria-label={t("player.home.cta.exploreCompetitions")}
            render={<Link to="/player/competitions/explore" />}
          >
            <CompassIcon aria-hidden size={16} {...applyStyles(styles.compass)} />
            <span {...applyStyles(styles.desktop)}>{t("player.home.cta.exploreCompetitions")}</span>
            <span {...applyStyles(styles.mobile)}>
              {t("player.competitions.explore.breadcrumb.explore")}
            </span>
          </Button>
        ) : null}
      </PageHeader>
      {loading && !forbidden ? (
        <LoadingIndicator decorative label={t("player.competitions.loading")} />
      ) : null}
      {forbidden ? (
        <AccessDeniedState
          exit={{ label: t("notFound.visitor.action"), link: <Link to="/player" /> }}
        />
      ) : (
        <>
          {teams.isError ? (
            <RetryAlert
              t={t}
              message={t("player.competitions.error")}
              retry={() => void teams.refetch()}
            />
          ) : null}
          {loading ? (
            <PlayerCompetitionsSkeleton />
          ) : empty ? (
            <PlayerCompetitionsEmptySection />
          ) : hasTeams ? (
            <>
              {catalog.isError || next.isError ? (
                <RetryAlert
                  t={t}
                  variant="warning"
                  message={t("player.competitions.partial")}
                  retry={() => {
                    if (catalog.isError) void catalog.refetch();
                    if (next.isError) void next.refetch();
                  }}
                />
              ) : null}
              {!single ? (
                <PlayerCompetitionFilters model={model} onChange={onSearchChange} />
              ) : null}
              {showEncounter && !single ? <NextFixture encounter={encounter} /> : null}
              {model.visible.length ? (
                <ul {...applyStyles(styles.grid, single && styles.singleGrid)}>
                  {model.visible.map((row) => (
                    <li key={row.id} {...applyStyles(styles.cell)}>
                      <CompetitionCard row={row} single={single} />
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState visual="filtered">
                  <EmptyStateCopy>
                    <EmptyStateTitle>
                      {t("org.competitions.filteredEmpty.searchTitle")}
                    </EmptyStateTitle>
                    <EmptyStateDescription>
                      {t("org.competitions.filteredEmpty.searchDescription")}
                    </EmptyStateDescription>
                  </EmptyStateCopy>
                </EmptyState>
              )}
              {showEncounter && single ? <NextFixture encounter={encounter} /> : null}
            </>
          ) : null}
        </>
      )}
    </main>
  );
}

function CompetitionCard({
  row,
  single,
}: {
  readonly row: PlayerCompetition;
  readonly single: boolean;
}) {
  const { t } = useI18n();
  const { competition, team, role, id, name } = row;
  const cover = competition ? competitionCoverSrc(competition.cover) : trophy;
  const [failed, setFailed] = useState<string>();
  const format = competition ? t(`competitionRules.format.${competition.format}`) : null;
  const destination = competition
    ? { to: "/player/competitions/$competitionId/matches" as const, params: { competitionId: id } }
    : {
        to: "/orgs/$orgId/competitions/$competitionId/matches" as const,
        params: { competitionId: id, orgId: team.organizationId },
      };
  return (
    <Link
      {...destination}
      {...applyStyles(styles.panel, styles.interactive, styles.card, single && styles.single)}
    >
      <img data-outline="none" alt="" src={pitch} {...applyStyles(styles.texture)} />
      <img
        data-outline="none"
        alt=""
        src={failed === cover ? trophy : cover}
        onError={() => setFailed(cover)}
        {...applyStyles(styles.prize, single && styles.singlePrize)}
      />
      {competition ? (
        <StatusBadge
          domain="competition"
          status={competition.status}
          label={t(`player.home.competitions.status.${competition.status}`)}
          className={styles.badge}
        />
      ) : null}
      <div {...applyStyles(styles.copy)}>
        <Heading as="h2" className={single ? typography.heading : typography.title}>
          {name}
        </Heading>
        <span {...applyStyles(typography.body, styles.meta)}>
          <ShieldIcon aria-hidden size={16} {...applyStyles(styles.desktop)} />
          <span aria-label={t("player.competitions.teamLabel", { name: team.name })}>
            {team.name}
          </span>
          <span>· {t(`roster.role.${role}`)}</span>
          {single && format ? <span>· {format}</span> : null}
        </span>
      </div>
      <div {...applyStyles(styles.footer, single && styles.singleFooter)}>
        {!single ? (
          <span {...applyStyles(typography.caption, styles.secondary)}>{format}</span>
        ) : null}
        <span {...applyStyles(typography.caption, styles.action, single && styles.primary)}>
          <span {...applyStyles(!single && styles.actionLabel)}>
            {t("player.competitions.matches")}
          </span>
          <ArrowRightIcon aria-hidden size={16} />
        </span>
      </div>
    </Link>
  );
}

function NextFixture({ encounter }: { readonly encounter: NextEncounterDto }) {
  const { locale, t } = useI18n();
  const { competition, home, away, scheduledStartAt, encounterId } = encounter;
  const date = getDateTimeFormat(locale, {
    timeZone: competition.timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZoneName: "short",
  }).format(new Date(scheduledStartAt));
  const destination = encounterLink(
    { orgId: competition.organizationId, competitionId: competition.id, encounterId },
    { from: "player-matches" },
  );
  return (
    <Link {...destination} {...applyStyles(styles.panel, styles.interactive, styles.next)}>
      <CalendarBlankIcon aria-hidden size={23} {...applyStyles(styles.calendar)} />
      <div {...applyStyles(styles.date)}>
        <span {...applyStyles(typography.caption, styles.secondary)}>
          {t("player.competitions.next")} · {competition.name}
        </span>
        <time dateTime={scheduledStartAt} {...applyStyles(typography.body, styles.kickoff)}>
          {date}
        </time>
      </div>
      <div {...applyStyles(typography.body, styles.duel)}>
        <span>{home.name}</span>
        <ClubCrestAvatar
          className={styles.crest}
          name={home.name}
          imageUrl={home.externalClub?.imageUrl ?? null}
        />
        <span {...applyStyles(typography.caption, styles.secondary)}>
          {t("player.home.hero.next.vs")}
        </span>
        <ClubCrestAvatar
          className={styles.crest}
          name={away.name}
          imageUrl={away.externalClub?.imageUrl ?? null}
        />
        <span>{away.name}</span>
      </div>
      <span {...applyStyles(typography.caption, styles.action, styles.openFixture)}>
        <span {...applyStyles(styles.actionLabel)}>{t("player.competitions.match")}</span>
        <ArrowRightIcon aria-hidden size={16} />
      </span>
    </Link>
  );
}

function PlayerCompetitionsSkeleton() {
  return (
    <div aria-busy="true">
      <ul aria-hidden="true" {...applyStyles(styles.grid)}>
        {[0, 1, 2].map((i) => (
          <li key={i}>
            <div {...applyStyles(styles.panel, styles.card)}>
              <Skeleton {...applyStyles(styles.nameBone)} />
              <Skeleton {...applyStyles(styles.metaBone)} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
