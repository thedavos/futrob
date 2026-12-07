import { useId } from "react";
import { Link } from "@tanstack/react-router";
import { CaretLeftIcon, UserIcon } from "@phosphor-icons/react";
import type { PublicTeamProfileDto, PublicTeamStandingDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Badge,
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
} from "@futrob/ui";
import notFoundUrl from "@/assets/illustration-sports-venue.webp";
import { ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";
import type { PortalRef } from "./public-portal-model.ts";
import { PortalEncounterList, PortalPointsDeducted } from "./public-portal-shared.tsx";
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
  const { t } = useI18n();
  const standingsId = useId();
  const rosterId = useId();
  const resultsId = useId();
  const crest = applyStyles(teamStyles.crest);

  return (
    <div {...applyStyles(teamStyles.stack)}>
      <TextLink
        className={teamStyles.back}
        render={<Link params={portalRef} to="/$organizationSlug/$competitionKey/teams" />}
        text="caption"
      >
        <CaretLeftIcon aria-hidden="true" size={14} />
        {t("portal.team.back")}
      </TextLink>

      <div {...applyStyles(teamStyles.identity)}>
        <ClubCrestAvatar
          className={crest.className}
          imageUrl={team.crestUrl}
          name={team.name}
          style={crest.style}
        />
        <Heading as="h2" className={teamStyles.name}>
          {team.name}
        </Heading>
      </div>

      <div {...applyStyles(teamStyles.columns)}>
        <section aria-labelledby={standingsId} {...applyStyles(teamStyles.section)}>
          <h3 id={standingsId} {...applyStyles(typography.title)}>
            {t("portal.team.standings")}
          </h3>
          {team.standings.length === 0 ? (
            <Caption as="p">{t("portal.team.standings.empty")}</Caption>
          ) : (
            <ul {...applyStyles(teamStyles.list)}>
              {team.standings.map((standing, index) => (
                // The public contract carries no stage ids: position plus label is the identity.
                <TeamStanding key={`${index}:${standing.groupLabel ?? ""}`} standing={standing} />
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby={rosterId} {...applyStyles(teamStyles.section)}>
          <h3 id={rosterId} {...applyStyles(typography.title)}>
            {t("portal.team.roster")}
          </h3>
          {team.roster.length === 0 ? (
            <Caption as="p">{t("portal.team.roster.empty")}</Caption>
          ) : (
            <ul {...applyStyles(teamStyles.list)}>
              {team.roster.map((player) => (
                <li key={player.playerName} {...applyStyles(teamStyles.player)}>
                  <UserIcon aria-hidden="true" size={16} {...applyStyles(teamStyles.playerIcon)} />
                  <Text weight="semibold">{player.playerName}</Text>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section aria-labelledby={resultsId} {...applyStyles(teamStyles.section)}>
        <h3 id={resultsId} {...applyStyles(typography.title)}>
          {t("portal.team.results")}
        </h3>
        {team.results.length === 0 ? (
          <Caption as="p">{t("portal.team.results.empty")}</Caption>
        ) : (
          <PortalEncounterList entries={team.results} timeZone={timeZone} />
        )}
      </section>
    </div>
  );
}

function TeamStanding({ standing }: { readonly standing: PublicTeamStandingDto }) {
  const { locale, t } = useI18n();
  const { row } = standing;
  const integer = getNumberFormat(locale);
  return (
    <li {...applyStyles(teamStyles.standing)}>
      <div {...applyStyles(teamStyles.standingLabel)}>
        <Text weight="semibold">
          {standing.groupLabel
            ? t("standings.group.title", { label: standing.groupLabel })
            : t("portal.team.standings.overall")}
        </Text>
        <Caption as="span">
          {t("portal.cover.podium.record", {
            wins: row.wins,
            draws: row.draws,
            losses: row.losses,
          })}
        </Caption>
      </div>
      <div {...applyStyles(teamStyles.standingFigures)}>
        <Badge variant={row.position === 1 ? "primary" : "neutral"}>
          {t("portal.teams.position", { position: row.position })}
        </Badge>
        <span {...applyStyles(teamStyles.points)}>
          {t("standings.summary.points", { points: integer.format(row.points) })}
          <PortalPointsDeducted points={row.pointsDeducted} />
        </span>
      </div>
    </li>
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
