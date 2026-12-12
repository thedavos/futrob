import { Link } from "@tanstack/react-router";
import { ArrowRightIcon, CaretRightIcon, TrophyIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import type { NextEncounterDto } from "@futrob/api-contracts";
import { applyStyles, Button, Caption, Card, Heading, TextLink, typography } from "@futrob/ui";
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
    backgroundColor: "color-mix(in oklab, var(--surface) 63%, transparent)",
    position: "relative",
    zIndex: 1,
    display: "grid",
    gap: "1rem",
    padding: { default: "0.875rem", "@container (min-width: 28rem)": "1.5rem" },
  },
  desktopStack: {
    backgroundImage:
      "linear-gradient(90deg, color-mix(in oklab, var(--surface) 82%, transparent), var(--surface) 36%, var(--surface) 64%, color-mix(in oklab, var(--surface) 82%, transparent))",
    position: "relative",
    zIndex: 1,
  },
  priority: { borderColor: "color-mix(in oklab, var(--primary) 70%, var(--border))" },
  desktopMatchup: {
    paddingBlock: "0.75rem",
    minHeight: "10.75rem",
    flexGrow: 1,
    gridTemplateColumns: "minmax(0,1fr) auto minmax(0,1fr)",
  },
  desktopKickoff: {
    fontSize: { default: "1.875rem", "@container (min-width: 28rem)": "2.75rem" },
    lineHeight: 1.1,
  },
  competition: { minWidth: 0, flexBasis: "10rem", flexGrow: 1, overflowWrap: "anywhere" },
  trophy: { flexShrink: 0, color: colors.mutedForeground },
  heading: {
    display: "flex",
    flexWrap: "wrap",
    gap: "0.375rem",
    alignItems: "center",
    justifyContent: "space-between",
    overflowWrap: "anywhere",
  },
  matchup: {
    display: "grid",
    gridTemplateColumns: "1fr auto 1fr",
    gap: "0.625rem",
    alignItems: "center",
    textAlign: "center",
    paddingBlock: { default: "0.5rem", "@container (min-width: 28rem)": "1.5rem" },
  },
  fallback: { fontSize: "1.125rem" },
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
    width: { default: "3.5rem", "@container (min-width: 28rem)": "5.5rem" },
    height: { default: "3.5rem", "@container (min-width: 28rem)": "5.5rem" },
  },
  date: {
    display: "grid",
    justifyItems: "center",
    minWidth: 0,
    fontVariantNumeric: "tabular-nums",
    gap: "0.125rem",
  },
  kickoff: {
    color: colors.foreground,
    fontWeight: 700,
    letterSpacing: "-0.03em",
    fontVariantNumeric: "tabular-nums",
  },
  button: { minHeight: "var(--control-height-touch)" },
  summary: {
    display: "grid",
    gridTemplateColumns: "auto minmax(0,1fr) auto auto",
    gap: "0.625rem",
    alignItems: "center",
    padding: "0.875rem",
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
}: {
  readonly team: NextEncounterDto["home"];
  readonly desktop: boolean;
}) {
  return (
    <div {...applyStyles(desktop ? typography.body : typography.caption, styles.club)}>
      <ClubCrestAvatar
        name={team.name}
        imageUrl={team.externalClub?.imageUrl ?? null}
        className={styles.crest}
        fallbackClassName={[homeStyles.crestFallback, styles.fallback]}
        framed={false}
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
  const calendar = (
    <TextLink
      className={homeStyles.link}
      text="caption"
      render={
        <Link
          to="/player/competitions/$competitionId/matches"
          params={{ competitionId: competition.id }}
        />
      }
    >
      {t("player.home.calendar")}
      <CaretRightIcon size={14} aria-hidden />
    </TextLink>
  );
  const action = (
    <Button
      role="link"
      variant={compact ? "outline" : "default"}
      className={desktop ? homeStyles.panelButton : styles.button}
      render={<Link {...destination} />}
    >
      {t("player.home.cta.viewEncounter")}
      <ArrowRightIcon aria-hidden size={16} />
    </Button>
  );
  if (compact && !desktop)
    return (
      <section>
        <div {...applyStyles(homeStyles.sectionHeader)}>
          <Heading className={typography.title}>{t("player.home.next")}</Heading>
          {calendar}
        </div>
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
            <span {...applyStyles(typography.title, styles.kickoff)}>{hour}</span>
            <Caption as="span">{zone}</Caption>
          </span>
          <CaretRightIcon size={16} aria-hidden {...applyStyles(homeStyles.icon)} />
        </Link>
      </section>
    );
  return (
    <Card className={desktop ? [homeStyles.panel, !compact && styles.priority] : styles.card}>
      <MatchPitchSurface
        home={{ name: home.name, imageUrl: home.externalClub?.imageUrl ?? null }}
        away={{ name: away.name, imageUrl: away.externalClub?.imageUrl ?? null }}
      >
        <div
          {...applyStyles(desktop ? [homeStyles.panelContent, styles.desktopStack] : styles.stack)}
        >
          <div {...applyStyles(desktop ? homeStyles.sectionHeader : styles.heading)}>
            <Heading className={typography.title}>{t("player.home.next")}</Heading>
            {desktop ? calendar : <span {...applyStyles(typography.caption)}>{roundLabel}</span>}
          </div>
          <div {...applyStyles(styles.matchup, desktop && styles.desktopMatchup)}>
            <Team team={home} desktop={desktop} />
            <time dateTime={scheduledStartAt} {...applyStyles(styles.date)}>
              {desktop ? (
                <>
                  <span {...applyStyles(styles.kickoff, styles.desktopKickoff)}>{hour}</span>
                  <Caption as="span">
                    {format({ weekday: "short", day: "numeric", month: "short" })} · {zone}
                  </Caption>
                </>
              ) : (
                <>
                  <span {...applyStyles(typography.caption)}>
                    {format({ weekday: "short", day: "numeric", month: "short" })}
                  </span>
                  <span {...applyStyles(typography.score, styles.kickoff)}>{hour}</span>
                  <Caption as="span">{zone}</Caption>
                </>
              )}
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
