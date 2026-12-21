"use client";

import { useId } from "react";
import { Link } from "@tanstack/react-router";
import type {
  CompetitionEncounterDto,
  ListCompetitionEncountersResponse,
} from "@futrob/api-contracts";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Caption, Text, TextLink } from "@futrob/ui";
import { WorkspaceClubCrest } from "@/shared/presentation/club-crest-avatar.tsx";
import { overviewLayout as styles } from "./competition-overview.styles.ts";
import {
  EncounterScorePill,
  formatEncounterScore,
} from "@/modules/results/presentation/encounter-score.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { OverviewCard, OverviewEmpty, ViewAllChevron } from "./competition-overview-card.tsx";
import {
  recentOfficialEncounters,
  upcomingEncounters,
  type OverviewSlice,
} from "./competition-overview-model.ts";
import {
  OverviewEncounterRowsSkeleton,
  OverviewViewAllSkeleton,
} from "./competition-overview-skeleton.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";

const matchup = stylex.create({
  team: { display: "flex", minWidth: 0, gap: "0.5rem", alignItems: "center" },
  crest: { width: "1.5rem", height: "1.5rem" },
  round: { display: { default: "block", "@media (min-width: 26rem)": "inline" } },
  separator: { display: { default: "none", "@media (min-width: 26rem)": "inline" } },
});
export function UpcomingSection({
  competitionId,
  encounters,
  organizationId,
}: {
  readonly competitionId: string;
  readonly encounters: OverviewSlice<ListCompetitionEncountersResponse>;
  readonly organizationId: string;
}) {
  const { locale, t } = useI18n();
  const titleId = useId();
  const upcoming =
    encounters.status === "ready" ? upcomingEncounters(encounters.data.encounters) : [];
  const recentOfficial =
    encounters.status === "ready" && upcoming.length === 0
      ? recentOfficialEncounters(encounters.data.encounters)
      : [];
  const showingOfficial = upcoming.length === 0 && recentOfficial.length > 0;

  return (
    <OverviewCard
      action={
        encounters.status === "loading" ? (
          <OverviewViewAllSkeleton />
        ) : encounters.status === "ready" && encounters.data.encounters.length > 0 ? (
          <TextLink
            className={styles.action}
            render={
              <Link
                params={{ orgId: organizationId, competitionId }}
                to="/orgs/$orgId/competitions/$competitionId/encounters"
              />
            }
            text="caption"
          >
            {t("competition.overview.upcoming.viewAll")}
            <ViewAllChevron />
          </TextLink>
        ) : null
      }
      title={t(
        showingOfficial
          ? "competition.overview.official.title"
          : "competition.overview.upcoming.title",
      )}
      titleId={titleId}
    >
      {encounters.status === "loading" ? (
        <div aria-busy="true" aria-label={t("encounters.list.loading")} role="status">
          <OverviewEncounterRowsSkeleton />
        </div>
      ) : null}
      {encounters.status === "error" ? (
        <RetryAlert
          message={t("competition.overview.upcoming.error")}
          retry={encounters.retry}
          t={t}
        />
      ) : null}
      {encounters.status === "ready" && upcoming.length === 0 && recentOfficial.length === 0 ? (
        <OverviewEmpty
          description={t("competition.overview.upcoming.empty.description")}
          title={t("competition.overview.upcoming.empty.title")}
        />
      ) : null}
      {encounters.status === "ready" && (showingOfficial || upcoming.length > 0) ? (
        <>
          <ol aria-labelledby={titleId} {...applyStyles(styles.list)}>
            {(showingOfficial ? recentOfficial : upcoming).map((encounter) => (
              <li key={encounter.encounterId} {...applyStyles(styles.rowItem)}>
                <EncounterRow
                  competitionId={competitionId}
                  encounter={encounter}
                  official={showingOfficial}
                  locale={locale}
                  organizationId={organizationId}
                  timeZone={encounters.data.competition.timeZone}
                />
              </li>
            ))}
          </ol>
          {!showingOfficial ? (
            <Caption as="p">
              {t("encounters.list.timeZone", { zone: encounters.data.competition.timeZone })}
            </Caption>
          ) : null}
        </>
      ) : null}
    </OverviewCard>
  );
}

function EncounterRow({
  competitionId,
  encounter,
  locale,
  organizationId,
  timeZone,
  official,
}: {
  readonly competitionId: string;
  readonly encounter: CompetitionEncounterDto;
  readonly locale: string;
  readonly organizationId: string;
  readonly timeZone: string;
  readonly official: boolean;
}) {
  const { t } = useI18n();
  const detailsId = useId();
  const date = new Date(encounter.scheduledStartAt);
  const dateLabel = getDateTimeFormat(locale, { timeZone, day: "numeric", month: "short" }).format(
    date,
  );
  const time = getDateTimeFormat(locale, { timeZone, hour: "2-digit", minute: "2-digit" }).format(
    date,
  );
  const round = encounter.round.total
    ? t("encounter.roundOf", { number: encounter.round.number, total: encounter.round.total })
    : t("encounter.round", { number: encounter.round.number });
  const score = official ? encounter.score : null;
  return (
    <Link
      aria-label={t("encounters.list.open", {
        home: encounter.home.name,
        away: encounter.away.name,
      })}
      aria-describedby={score ? `${detailsId}-meta ${detailsId}-score` : `${detailsId}-meta`}
      params={{ orgId: organizationId, competitionId, encounterId: encounter.encounterId }}
      to="/orgs/$orgId/competitions/$competitionId/encounters/$encounterId"
      {...applyStyles(styles.row)}
    >
      <span {...applyStyles(styles.copy)}>
        {[encounter.home, encounter.away].map((team) => (
          <span key={team.teamId} {...applyStyles(matchup.team)}>
            <WorkspaceClubCrest className={matchup.crest} name={team.name} imageUrl={null} />
            <Text className={styles.truncate} tone="default" weight="semibold">
              {team.name}
            </Text>
          </span>
        ))}
      </span>
      <span {...applyStyles(styles.end)}>
        {score ? (
          <EncounterScorePill
            id={`${detailsId}-score`}
            label={t("portal.encounter.score", { score: formatEncounterScore(score) })}
            score={score}
          />
        ) : null}
        <span id={`${detailsId}-meta`} {...applyStyles(styles.end)}>
          {official ? (
            !score ? (
              <Caption as="span" tone="default">
                {t("competition.overview.official.badge")}
              </Caption>
            ) : null
          ) : (
            <time dateTime={encounter.scheduledStartAt}>{time}</time>
          )}
          <Caption as="span">
            <span {...applyStyles(matchup.round)}>{round}</span>
            <span {...applyStyles(matchup.separator)}> · </span>
            {dateLabel}
          </Caption>
        </span>
      </span>
      <ViewAllChevron />
    </Link>
  );
}
