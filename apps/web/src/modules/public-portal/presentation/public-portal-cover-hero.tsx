import { useId } from "react";
import { Link } from "@tanstack/react-router";
import {
  BookOpenIcon,
  CalendarBlankIcon,
  CaretRightIcon,
  ClockIcon,
  SealCheckIcon,
  TableIcon,
  TreeStructureIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";
import type {
  PublicCalendarEntryDto,
  PublicCompetitionDto,
  PublicStandingRowDto,
} from "@futrob/api-contracts";
import { applyStyles, Badge, Caption, Card, typography, vis } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { MatchPitchSurface } from "@/shared/presentation/match-pitch-surface.tsx";
import { hasBracket, type FeaturedStandings, type PortalRef } from "./public-portal-model.ts";
import { PortalMatchScore, PortalMatchTeam } from "./public-portal-matchup.tsx";
import {
  PortalKickoff,
  PortalKickoffComparison,
  PortalPointsDeducted,
} from "./public-portal-shared.tsx";
import { heroStyles } from "./public-portal-cover-hero.styles.ts";

function MatchSide({
  name,
  portalRef,
  row,
}: {
  readonly name: string;
  readonly portalRef: PortalRef;
  readonly row?: PublicStandingRowDto;
}) {
  const { t } = useI18n();
  const standingId = useId();
  return (
    <div {...applyStyles(heroStyles.pitchSide)}>
      <PortalMatchTeam
        name={name}
        layout="pitch"
        portalRef={portalRef}
        describedBy={row ? standingId : undefined}
      />
      {row ? (
        <Caption as="span" id={standingId} className={heroStyles.matchStanding}>
          <span {...applyStyles(vis.srOnly)}>
            {t("standings.col.position.full")} {row.position} · {t("standings.col.points.full")}{" "}
            {row.points}
          </span>
          <span aria-hidden="true" {...applyStyles(heroStyles.position)}>
            {t("portal.teams.position", { position: row.position })}
          </span>
          <span aria-hidden="true">
            {row.points} {t("portal.cover.podium.points")}
          </span>
          {row.pointsDeducted ? (
            <span {...applyStyles(heroStyles.deduction)}>
              <span aria-hidden="true">{t("portal.teams.deduction")}</span>
              <PortalPointsDeducted points={row.pointsDeducted} />
            </span>
          ) : null}
        </Caption>
      ) : null}
    </div>
  );
}

export function CoverGuideLinks({
  portalRef,
  competition,
}: {
  readonly portalRef: PortalRef;
  readonly competition?: Pick<PublicCompetitionDto, "approvedTeamCount" | "format">;
}) {
  const { t } = useI18n();
  const links = [
    {
      to: "/$organizationSlug/$competitionKey/teams",
      icon: UsersThreeIcon,
      label: t("portal.section.teams"),
      detail: competition && t("portal.confirmedTeams", { count: competition.approvedTeamCount }),
    },
    {
      to: "/$organizationSlug/$competitionKey/rules",
      icon: BookOpenIcon,
      label: t("portal.section.rules"),
      detail: competition && t(`competitionRules.format.${competition.format}`),
    },
  ] as const;
  return (
    <div {...applyStyles(heroStyles.context, competition && heroStyles.quickLinks)}>
      {links.map(({ to, icon: Icon, label, detail }) => (
        <Link
          key={to}
          params={portalRef}
          to={to}
          {...applyStyles(
            typography.body,
            heroStyles.contextLink,
            competition && heroStyles.guideLink,
          )}
        >
          <Icon aria-hidden="true" size={18} {...applyStyles(heroStyles.contextIcon)} />
          {detail ? (
            <span {...applyStyles(heroStyles.guideCopy)}>
              {label} <Caption as="span">{detail}</Caption>
            </span>
          ) : (
            label
          )}
        </Link>
      ))}
    </div>
  );
}

export function CoverFeaturedMatchCard({
  entry,
  next,
  timeZone,
  competition,
  portalRef,
  comparison,
  groupAnchor,
}: {
  readonly entry: PublicCalendarEntryDto;
  readonly next: PublicCalendarEntryDto | null;
  readonly timeZone: string;
  readonly competition: PublicCompetitionDto;
  readonly portalRef: PortalRef;
  readonly comparison: FeaturedStandings | null;
  readonly groupAnchor?: string;
}) {
  const { t } = useI18n();
  const score = entry.status === "official" ? entry.score : null;
  const doubleDigits = score?.some(
    ({ homeGoals, awayGoals }) => homeGoals >= 10 || awayGoals >= 10,
  );
  // The centered pitch leaves about 16 characters per club on a phone.
  const allowRows =
    score !== null &&
    (score.length > 1 ||
      doubleDigits ||
      Math.max(entry.homeTeamName.length, entry.awayTeamName.length) > 16);
  const round = t("portal.calendar.round", { round: entry.roundNumber });
  const scheduled = entry.status === "scheduled";
  const showPath = hasBracket(competition.format);
  const scheduledLabel =
    competition.status === "paused"
      ? t("portal.encounter.status.scheduled")
      : t("portal.cover.featured.upcoming");
  const status = score
    ? t("portal.cover.featured.official")
    : scheduled
      ? scheduledLabel
      : t("portal.cover.featured.awaiting");
  const StatusIcon = score ? SealCheckIcon : scheduled ? CalendarBlankIcon : ClockIcon;
  return (
    <Card className={[heroStyles.pitchCard, allowRows && heroStyles.adaptiveResult]}>
      <article
        aria-label={t("portal.cover.featured.label")}
        {...applyStyles(heroStyles.pitchArticle)}
      >
        <MatchPitchSurface
          away={{ imageUrl: null, name: entry.awayTeamName }}
          home={{ imageUrl: null, name: entry.homeTeamName }}
        >
          <div aria-hidden="true" {...applyStyles(heroStyles.pitchWash)} />
          <div {...applyStyles(heroStyles.pitchBody)}>
            <div {...applyStyles(heroStyles.pitchTop)}>
              <Badge variant={score ? "approved" : scheduled ? "neutral" : "warning"}>
                <StatusIcon aria-hidden="true" {...applyStyles(heroStyles.statusIcon)} />
                {status}
              </Badge>
              <Caption>
                <span {...applyStyles(heroStyles.wideOnly)}>{round}</span>
                {allowRows ? (
                  <abbr title={round} {...applyStyles(heroStyles.shortRound)}>
                    {t("portal.calendar.roundShort", { round: entry.roundNumber })}
                  </abbr>
                ) : null}
              </Caption>
            </div>
            <div {...applyStyles(heroStyles.pitchMatchup)}>
              <MatchSide portalRef={portalRef} name={entry.homeTeamName} row={comparison?.home} />
              <div {...applyStyles(heroStyles.pitchScore)}>
                <PortalMatchScore score={score} compact={doubleDigits} featured={allowRows} />
              </div>
              <MatchSide portalRef={portalRef} name={entry.awayTeamName} row={comparison?.away} />
            </div>
            {!scheduled ? (
              <div {...applyStyles(heroStyles.pitchFooter)}>
                {score && entry.resultOrigin ? (
                  <Badge variant="outline">
                    {t(`portal.encounter.origin.${entry.resultOrigin}`)}
                  </Badge>
                ) : null}
                <PortalKickoff
                  iso={entry.scheduledStartAt}
                  timeZone={timeZone}
                  compactZone={allowRows}
                />
              </div>
            ) : null}
          </div>
        </MatchPitchSurface>
        {scheduled ? (
          <PortalKickoffComparison iso={entry.scheduledStartAt} timeZone={timeZone} />
        ) : null}
      </article>
      {score || competition.format === "knockout" ? (
        <div {...applyStyles(heroStyles.context)}>
          {competition.format !== "knockout" ? (
            <Link
              params={portalRef}
              hash={groupAnchor}
              to="/$organizationSlug/$competitionKey/standings"
              {...applyStyles(typography.body, heroStyles.contextLink)}
            >
              <TableIcon aria-hidden="true" size={18} {...applyStyles(heroStyles.contextIcon)} />
              {comparison?.table.groupLabel
                ? `${t("portal.section.standings")} · ${t("standings.group.title", { label: comparison.table.groupLabel })}`
                : t("portal.cover.standings")}
            </Link>
          ) : null}
          {showPath ? (
            <Link
              params={portalRef}
              to="/$organizationSlug/$competitionKey/bracket"
              {...applyStyles(typography.body, heroStyles.contextLink)}
            >
              <TreeStructureIcon
                aria-hidden="true"
                size={18}
                {...applyStyles(heroStyles.contextIcon)}
              />
              {t("portal.section.bracket")}
            </Link>
          ) : null}
        </div>
      ) : null}
      {entry.status !== "official" && competition.status !== "finished" ? (
        <CoverGuideLinks portalRef={portalRef} />
      ) : null}
      {next ? (
        <article aria-label={scheduledLabel} {...applyStyles(heroStyles.next)}>
          <div>
            <div {...applyStyles(heroStyles.pitchTop)}>
              <span {...applyStyles(typography.label, heroStyles.nextLabel)}>
                <CalendarBlankIcon aria-hidden="true" size={18} />
                {scheduledLabel}
              </span>
              <Caption>{t("portal.calendar.round", { round: next.roundNumber })}</Caption>
            </div>
            <div {...applyStyles(typography.title, heroStyles.nextPairing)}>
              <PortalMatchTeam layout="inline" name={next.homeTeamName} portalRef={portalRef} />
              <span {...applyStyles(heroStyles.versus)}>{t("portal.encounter.versus")}</span>
              <PortalMatchTeam layout="inline" name={next.awayTeamName} portalRef={portalRef} />
            </div>
          </div>
          <PortalKickoffComparison compact iso={next.scheduledStartAt} timeZone={timeZone} />
        </article>
      ) : score && competition.status === "published" ? (
        <Caption as="p" className={heroStyles.next}>
          {t("portal.cover.upcoming.empty")}
        </Caption>
      ) : null}
      <Link
        params={portalRef}
        to="/$organizationSlug/$competitionKey/calendar"
        {...applyStyles(typography.label, heroStyles.calendarLink)}
      >
        {t("portal.cover.calendarLink")}
        <CaretRightIcon aria-hidden="true" size={16} />
      </Link>
    </Card>
  );
}
