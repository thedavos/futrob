"use client";

import { useId } from "react";
import { Link } from "@tanstack/react-router";
import type { CompetitionTeamManagementSummaryDto } from "@futrob/api-contracts";
import { applyStyles, Button, Caption, Score, Text, TextLink } from "@futrob/ui";
import { WorkspaceClubCrest } from "@/shared/presentation/club-crest-avatar.tsx";
import { overviewLayout as styles } from "./competition-overview.styles.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { OverviewCard, OverviewEmpty, ViewAllChevron } from "./competition-overview-card.tsx";
import { overviewTeams, type OverviewSlice } from "./competition-overview-model.ts";
import {
  OverviewTeamsBodySkeleton,
  OverviewViewAllSkeleton,
} from "./competition-overview-skeleton.tsx";

export function TeamsSection({
  competitionId,
  organizationId,
  teams,
  compact,
  manualResults,
}: {
  readonly competitionId: string;
  readonly organizationId: string;
  readonly compact: boolean;
  /** Results are typed in by hand, so a linked EA club means nothing here. */
  readonly manualResults: boolean;
  readonly teams: OverviewSlice<readonly CompetitionTeamManagementSummaryDto[]>;
}) {
  const { t } = useI18n();
  const titleId = useId();
  const params = { orgId: organizationId, competitionId };
  const listed = teams.status === "ready" ? overviewTeams(teams.data, compact ? 3 : undefined) : [];

  return (
    <OverviewCard
      action={
        teams.status === "loading" ? (
          <OverviewViewAllSkeleton />
        ) : listed.length > 0 ? (
          <TextLink
            className={styles.action}
            render={<Link params={params} to="/orgs/$orgId/competitions/$competitionId/teams" />}
            text="caption"
          >
            {t("competition.overview.teams.viewAll")}
            <ViewAllChevron />
          </TextLink>
        ) : null
      }
      title={t("competition.overview.teams.title")}
      titleId={titleId}
    >
      {teams.status === "loading" ? (
        <div aria-busy="true" aria-label={t("competition.overview.loading")} role="status">
          <OverviewTeamsBodySkeleton compact={compact} />
        </div>
      ) : null}
      {teams.status === "error" ? (
        <RetryAlert message={t("competition.overview.teams.error")} retry={teams.retry} t={t} />
      ) : null}
      {teams.status === "ready" && listed.length === 0 ? (
        <OverviewEmpty
          action={
            <Button
              render={<Link params={params} to="/orgs/$orgId/competitions/$competitionId/teams" />}
              dense
              variant="outline"
            >
              {t("competition.overview.teams.empty.action")}
            </Button>
          }
          description={t("competition.overview.teams.empty.description")}
          title={t("competition.overview.teams.empty.title")}
        />
      ) : null}
      {listed.length > 0 ? (
        <ul aria-labelledby={titleId} {...applyStyles(styles.list)}>
          {listed.map(({ team, externalClub, entry, roster }) => (
            <li key={team.id} {...applyStyles(styles.rowItem)}>
              <Link
                params={params}
                search={{ teamId: team.id }}
                to="/orgs/$orgId/competitions/$competitionId/teams"
                {...applyStyles(styles.row)}
              >
                <WorkspaceClubCrest name={team.name} imageUrl={null} />
                <span {...applyStyles(styles.copy)}>
                  <Text className={styles.truncate} tone="default" weight="semibold">
                    {team.name}
                  </Text>
                  {manualResults ? null : (
                    <Caption as="span" className={styles.truncate}>
                      {externalClub
                        ? externalClub.externalClubName === team.name
                          ? t("competition.overview.teams.ea.linked")
                          : externalClub.externalClubName
                        : t("competition.overview.teams.ea.unlinked")}
                    </Caption>
                  )}
                </span>
                <span {...applyStyles(styles.end)}>
                  <Score
                    as="span"
                    size="table"
                    aria-label={t("competition.overview.teams.roster", {
                      count: roster.memberCount,
                      max: roster.maxSize,
                    })}
                  >{`${roster.memberCount} / ${roster.maxSize}`}</Score>
                  <Caption
                    as="span"
                    className={entry.status === "approved" ? undefined : styles.pending}
                  >
                    {entry.status === "approved"
                      ? t("competition.overview.teams.entry.approved")
                      : t("competition.overview.teams.entry.pending")}
                  </Caption>
                </span>
                <ViewAllChevron />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </OverviewCard>
  );
}
