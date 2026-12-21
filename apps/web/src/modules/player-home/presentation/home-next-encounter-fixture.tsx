import { MatchMarker } from "@/shared/presentation/match-score.tsx";
import { SectionHeading, SectionLink } from "@/shared/presentation/section-heading.tsx";
import { Link } from "@tanstack/react-router";
import {
  ArrowRightIcon,
  CalendarBlankIcon,
  CaretRightIcon,
  TrophyIcon,
} from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import type { NextEncounterDto } from "@futrob/api-contracts";
import { applyStyles, Button, Caption, Card, TextLink, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import { ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";
import { MatchPitchSurface } from "@/shared/presentation/match-pitch-surface.tsx";
import { encounterLink } from "@/modules/results/presentation/encounter-list-return.ts";
import { fixtureLabel } from "./player-home-model.ts";
import { homeStyles } from "./home-card.tsx";

const styles = stylex.create({
  card: { overflow: "hidden", containerType: "inline-size" },
  stack: {
    backgroundColor: "color-mix(in oklab, var(--surface) 32%, transparent)",
    position: "relative",
    zIndex: 1,
    display: "grid",
    gap: "1rem",
    padding: { default: "0.875rem", "@container (min-width: 28rem)": "1.5rem" },
  },
  desktopStack: {
    position: "relative",
    zIndex: 1,
    backgroundColor: "color-mix(in oklab, var(--surface) 28%, transparent)",
  },
  smallPanel: {
    paddingInline: "1rem",
    paddingBlock: "0.5rem",
    justifyContent: "space-between",
    position: "relative",
    zIndex: 1,
    backgroundColor: "color-mix(in oklab, var(--surface) 52%, transparent)",
  },
  smallMatchup: {
    paddingBlock: "0.25rem",
    gridTemplateColumns: "minmax(0,1fr) auto minmax(0,1fr)",
  },
  smallCrest: { width: "2rem", height: "2rem", flexShrink: 0 },
  smallHome: {
    flexDirection: { default: "column", "@container (min-width: 25rem)": "row" },
    justifyContent: "center",
  },
  smallAway: {
    flexDirection: { default: "column", "@container (min-width: 25rem)": "row-reverse" },
    justifyContent: "center",
  },
  calendar: { color: colors.mutedForeground, overflowWrap: "anywhere", maxWidth: "100%" },

  desktopMatchup: {
    paddingBlock: "0.75rem",
    minHeight: "8.5rem",
    flexGrow: 1,
    gridTemplateColumns: "minmax(0,1fr) auto minmax(0,1fr)",
  },
  competition: { minWidth: 0, flexBasis: "10rem", flexGrow: 1, overflowWrap: "anywhere" },
  trophy: { flexShrink: 0, color: colors.mutedForeground },
  matchup: {
    display: "grid",
    gridTemplateColumns: "1fr auto 1fr",
    gap: "0.625rem",
    alignItems: "center",
    textAlign: "center",
    paddingBlock: { default: "0.5rem", "@container (min-width: 28rem)": "1.5rem" },
  },
  club: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "0.375rem",
    minWidth: 0,
    overflowWrap: "anywhere",
    fontWeight: 600,
  },
  crest: {
    width: { default: "3.5rem", "@container (min-width: 28rem)": "4.5rem" },
    height: { default: "3.5rem", "@container (min-width: 28rem)": "4.5rem" },
  },
  date: {
    display: "grid",
    justifyItems: "center",
    minWidth: 0,
    fontVariantNumeric: "tabular-nums",
    gap: "0.125rem",
  },
  button: { minHeight: "var(--control-height-touch)" },
  summary: {
    display: "grid",
    gridTemplateColumns: "auto minmax(0,1fr) auto auto",
    gap: "0.625rem",
    alignItems: "center",
    paddingTop: "0.375rem",
  },
  day: {
    paddingInlineEnd: "0.75rem",
    borderInlineEndWidth: 1,
    borderInlineEndStyle: "solid",
    borderInlineEndColor: colors.border,
  },
  month: { textTransform: "uppercase" },
  copy: { display: "grid", gap: "0.25rem", minWidth: 0, overflowWrap: "anywhere" },
});

function Team({
  team,
  desktop,
  side,
}: {
  readonly team: NextEncounterDto["home"];
  readonly side?: "home" | "away";
  readonly desktop: boolean;
}) {
  return (
    <div
      {...applyStyles(
        desktop ? typography.body : typography.caption,
        styles.club,
        side === "home" && styles.smallHome,
        side === "away" && styles.smallAway,
      )}
    >
      <ClubCrestAvatar
        name={team.name}
        imageUrl={team.externalClub?.imageUrl ?? null}
        className={side ? styles.smallCrest : styles.crest}
      />
      {team.name}
    </div>
  );
}

export function NextEncounterFixture({
  encounter,
  compact,
  desktop = false,
  clubId,
}: {
  readonly encounter: NextEncounterDto;
  readonly desktop?: boolean;
  readonly compact: boolean;
  readonly clubId?: string;
}) {
  const { locale, t } = useI18n();
  const { home, away, competition, scheduledStartAt, round } = encounter;
  const destination = encounterLink(
    {
      orgId: competition.organizationId,
      competitionId: competition.id,
      encounterId: encounter.encounterId,
    },
    { from: "player-matches" },
  );
  const roundLabel = round
    ? t("player.home.hero.next.round", { competition: competition.name, matchday: round.number })
    : competition.name;
  const date = new Date(scheduledStartAt);
  const format = (options: Intl.DateTimeFormatOptions) =>
    getDateTimeFormat(locale, { timeZone: competition.timeZone, ...options }).format(date);
  const hour = format({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const zone = getDateTimeFormat(locale, { timeZone: competition.timeZone, timeZoneName: "short" })
    .formatToParts(date)
    .find((part) => part.type === "timeZoneName")?.value;
  const short = compact && desktop;
  const calendar = (
    <TextLink
      className={[homeStyles.link, short && styles.calendar]}
      aria-label={short ? `${t("player.home.calendar")} · ${roundLabel}` : undefined}
      text="caption"
      render={
        <Link
          to="/player/competitions/$competitionId/matches"
          params={{ competitionId: competition.id }}
        />
      }
    >
      {short ? roundLabel : t("player.home.calendar")}
      <CaretRightIcon size={16} aria-hidden />
    </TextLink>
  );
  const action = (
    <Button
      role="link"
      variant="default"
      className={desktop ? homeStyles.panelButton : styles.button}
      render={<Link {...destination} />}
    >
      {t("player.home.cta.viewEncounter")}
      <ArrowRightIcon aria-hidden size={16} />
    </Button>
  );
  const teams = {
    home: { name: home.name, imageUrl: home.externalClub?.imageUrl ?? null },
    away: { name: away.name, imageUrl: away.externalClub?.imageUrl ?? null },
  };
  if (short)
    return (
      <Card className={homeStyles.panel}>
        <MatchPitchSurface {...teams}>
          <div {...applyStyles(homeStyles.panelContent, styles.smallPanel)}>
            <SectionHeading
              title={t("player.home.next")}
              icon={CalendarBlankIcon}
              end={
                <SectionLink render={<Link {...destination} />}>
                  {t("player.home.cta.viewEncounter")}
                </SectionLink>
              }
            />
            <div {...applyStyles(styles.matchup, styles.smallMatchup)}>
              <Team team={home} desktop side="home" />
              <MatchMarker size="compact">
                <time dateTime={scheduledStartAt}>{hour}</time>
              </MatchMarker>
              <Team team={away} desktop side="away" />
            </div>
            <div {...applyStyles(homeStyles.sectionHeader)}>
              {calendar}
              <Caption>
                {format({ weekday: "short", day: "numeric", month: "short" })} · {zone}
              </Caption>
            </div>
          </div>
        </MatchPitchSurface>
      </Card>
    );
  if (compact)
    return (
      <Card className={homeStyles.compactCard}>
        <SectionHeading title={t("player.home.next")} icon={CalendarBlankIcon} end={calendar} />
        <Link {...destination} {...applyStyles(homeStyles.linkPanel, styles.summary)}>
          <time dateTime={scheduledStartAt} {...applyStyles(styles.date, styles.day)}>
            <Caption as="span" className={styles.month}>
              {format({ month: "short" })}
            </Caption>
            <span {...applyStyles(typography.title)}>{format({ day: "2-digit" })}</span>
          </time>
          <span {...applyStyles(styles.copy)}>
            <strong>{fixtureLabel(encounter, clubId)}</strong>
            <Caption as="span">{roundLabel}</Caption>
          </span>
          <span {...applyStyles(styles.date)}>
            <MatchMarker size="inline">{hour}</MatchMarker>
            <Caption as="span">{zone}</Caption>
          </span>
          <CaretRightIcon size={16} aria-hidden {...applyStyles(homeStyles.icon)} />
        </Link>
      </Card>
    );
  return (
    <Card className={desktop ? homeStyles.panel : styles.card}>
      <MatchPitchSurface {...teams}>
        <div
          {...applyStyles(desktop ? [homeStyles.panelContent, styles.desktopStack] : styles.stack)}
        >
          <SectionHeading
            title={t("player.home.next")}
            icon={CalendarBlankIcon}
            end={
              desktop ? calendar : <span {...applyStyles(typography.caption)}>{roundLabel}</span>
            }
          />
          <div {...applyStyles(styles.matchup, desktop && styles.desktopMatchup)}>
            <Team team={home} desktop={desktop} />
            <time dateTime={scheduledStartAt} {...applyStyles(styles.date)}>
              <MatchMarker size="detail">{hour}</MatchMarker>
              <Caption as="span">
                {format({ weekday: "short", day: "numeric", month: "short" })} · {zone}
              </Caption>
            </time>
            <Team team={away} desktop={desktop} />
          </div>
          {desktop ? (
            <div {...applyStyles(homeStyles.panelFooter)}>
              <span {...applyStyles(typography.body, homeStyles.inline, styles.competition)}>
                <TrophyIcon size={20} aria-hidden {...applyStyles(styles.trophy)} />
                {roundLabel}
              </span>
              {action}
            </div>
          ) : (
            action
          )}
        </div>
      </MatchPitchSurface>
    </Card>
  );
}
