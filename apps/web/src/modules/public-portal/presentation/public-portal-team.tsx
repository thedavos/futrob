import { useId } from "react";
import { Link, useHydrated, useLocation } from "@tanstack/react-router";
import { CalendarBlankIcon, CaretLeftIcon, UserIcon } from "@phosphor-icons/react";
import type { PublicTeamProfileDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Button,
  Caption,
  EmptyState,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateIcon,
  EmptyStateTitle,
  Heading,
  Text,
  TextLink,
  typography,
  vis,
} from "@futrob/ui";
import notFoundUrl from "@/assets/illustration-sports-venue.webp";
import { ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { LatestTeamResult } from "./public-portal-calendar-summary.tsx";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";
import { portalAction } from "./public-portal-action.styles.ts";
import {
  StandingLabel,
  StandingPoints,
  StandingRecord,
  TeamStanding,
} from "./public-portal-team-standing.tsx";
import type { PortalRef } from "./public-portal-model.ts";
import { PortalEncounterList } from "./public-portal-shared.tsx";
import { teamStyles } from "./public-portal-team.styles.ts";

/**
 * A team's public page (#368): crest, its official table rows, the game accounts its roster
 * declared and its approved results. Each part says when it is empty instead of disappearing.
 */
export function PortalTeamView({
  portalRef,
  team,
  timeZone,
}: {
  readonly portalRef: PortalRef;
  readonly team: PublicTeamProfileDto;
  readonly timeZone: string;
}) {
  const { t, locale } = useI18n();
  const hydrated = useHydrated();
  const {
    portalTeamFrom: from,
    portalStanding,
    portalDirectory,
  } = useLocation({
    select: (location) => location.state,
  });
  const directory = hydrated && portalDirectory?.teamRef === team.ref ? portalDirectory : undefined;
  const returnTo =
    hydrated && from === "standings" && portalStanding?.teamRef === team.ref
      ? portalStanding
      : undefined;
  const back =
    hydrated && from === "standings"
      ? ({
          to: "/$organizationSlug/$competitionKey/standings",
          label: "portal.team.backStandings",
        } as const)
      : hydrated && from === "cover"
        ? ({ to: "/$organizationSlug/$competitionKey", label: "portal.team.backCover" } as const)
        : ({
            to: "/$organizationSlug/$competitionKey/teams",
            label: directory ? "portal.team.backList" : "portal.team.back",
          } as const);
  const single = team.standings.length === 1 ? team.standings[0] : undefined;
  const rosterId = useId();
  const resultsId = useId();
  // The public profile publishes approved encounters in chronological order.
  const results = [...team.results].reverse();
  const latest = results[0];
  const featured = latest?.status === "official" && latest.score?.length ? latest : null;
  const previous = featured ? results.slice(1) : results;
  const crest = applyStyles(teamStyles.crest);

  return (
    <div {...applyStyles(teamStyles.stack)}>
      <div {...applyStyles(teamStyles.actions)}>
        <TextLink
          className={teamStyles.back}
          render={
            <Link
              params={portalRef}
              to={back.to}
              state={{ portalStanding: returnTo, portalDirectory: directory }}
              resetScroll={!returnTo && !directory}
            />
          }
          text="caption"
        >
          <CaretLeftIcon aria-hidden="true" size={14} />
          {t(back.label)}
        </TextLink>
        <TextLink
          className={[portalAction.action, teamStyles.calendar]}
          render={
            <Link
              params={portalRef}
              to="/$organizationSlug/$competitionKey/calendar"
              search={{ team: team.name }}
            />
          }
          text="caption"
        >
          <span {...applyStyles(typography.label, portalAction.label)}>
            <CalendarBlankIcon aria-hidden="true" size={15} />
            {t("portal.teams.viewCalendar")}
          </span>
        </TextLink>
      </div>

      <div {...applyStyles(teamStyles.columns)}>
        <div {...applyStyles(teamStyles.main)}>
          <section aria-label={t("portal.team.standings")} {...applyStyles(teamStyles.section)}>
            <div {...applyStyles(teamStyles.identity)}>
              <ClubCrestAvatar
                className={crest.className}
                imageUrl={team.crestUrl}
                name={team.name}
                style={crest.style}
              />
              <div {...applyStyles(teamStyles.heading)}>
                <Heading as="h2" className={teamStyles.name}>
                  {team.name}
                </Heading>
                {single ? <StandingLabel standing={single} inHeader /> : null}
              </div>
              {single ? <StandingPoints standing={single} size="header" /> : null}
            </div>
            {single ? (
              <StandingRecord standing={single} inHeader />
            ) : (
              <>
                <h3 {...applyStyles(typography.title)}>{t("portal.team.standings")}</h3>
                {team.standings.length === 0 ? (
                  <Caption as="p">{t("portal.team.standings.empty")}</Caption>
                ) : (
                  <ul {...applyStyles(teamStyles.standings)}>
                    {team.standings.map((standing, index) => (
                      <TeamStanding
                        key={`${index}:${standing.groupLabel ?? ""}`}
                        standing={standing}
                      />
                    ))}
                  </ul>
                )}
              </>
            )}
          </section>

          <section aria-labelledby={resultsId} {...applyStyles(teamStyles.section)}>
            <h3 id={resultsId} {...applyStyles(featured ? vis.srOnly : typography.title)}>
              {t("portal.team.results")}
            </h3>
            {team.results.length === 0 ? (
              <Caption as="p">{t("portal.team.results.empty")}</Caption>
            ) : (
              <>
                {featured ? <LatestTeamResult entry={featured} timeZone={timeZone} /> : null}
                {previous.length ? (
                  <PortalEncounterList entries={previous} timeZone={timeZone} />
                ) : null}
              </>
            )}
          </section>
        </div>
        <section aria-labelledby={rosterId} {...applyStyles(teamStyles.section)}>
          <h3 id={rosterId} {...applyStyles(typography.title, teamStyles.rosterTitle)}>
            {t("portal.team.roster")}
            {team.roster.length ? (
              <Caption as="span" aria-hidden="true">
                {getNumberFormat(locale).format(team.roster.length)}
              </Caption>
            ) : null}
          </h3>
          {team.roster.length === 0 ? (
            <Caption as="p">{t("portal.team.roster.empty")}</Caption>
          ) : (
            <ul {...applyStyles(teamStyles.list)}>
              {team.roster.map((player) => (
                <li key={player.playerName} {...applyStyles(teamStyles.player)}>
                  <UserIcon aria-hidden="true" size={16} {...applyStyles(teamStyles.playerIcon)} />
                  <Text className={teamStyles.playerName} weight="semibold">
                    {player.playerName}
                  </Text>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

/**
 * An unknown team reference reads like a team that left: the page never says whether it existed.
 * It renders inside the portal frame, so the visitor keeps the competition's tabs.
 */
export function PortalTeamNotFound({ portalRef }: { readonly portalRef: PortalRef }) {
  const { t } = useI18n();
  return (
    <EmptyState>
      <EmptyStateIcon>
        <img alt="" data-outline="none" decoding="async" loading="lazy" src={notFoundUrl} />
      </EmptyStateIcon>
      <EmptyStateCopy>
        <EmptyStateTitle>{t("portal.team.notFound.title")}</EmptyStateTitle>
        <EmptyStateDescription>{t("portal.team.notFound.description")}</EmptyStateDescription>
      </EmptyStateCopy>
      <EmptyStateActions>
        <Button
          render={<Link params={portalRef} to="/$organizationSlug/$competitionKey/teams" />}
          role="link"
          variant="outline"
        >
          {t("portal.team.notFound.action")}
        </Button>
      </EmptyStateActions>
    </EmptyState>
  );
}
