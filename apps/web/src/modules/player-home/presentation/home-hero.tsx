import { Link } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Button, Heading, Subtitle, typography } from "@futrob/ui";
import gamepadUrl from "@/assets/gamepad.svg";
import clubFinderUrl from "@/assets/club-finder.svg";
import calendarClockUrl from "@/assets/calendar-clock.svg";
import trophyUrl from "@/assets/trophy.webp";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { HomeCard } from "./home-card.tsx";
import { NextEncounterFixture } from "./home-next-encounter-fixture.tsx";
import type { PlayerHomeHeroSlot } from "./player-home-model.ts";

const styles = stylex.create({
  body: {
    display: "grid",
    gridTemplateColumns: "minmax(0,1fr) 22%",
    gap: "0.625rem",
    alignItems: "center",
    overflowWrap: "anywhere",
  },
  stack: { display: "grid", gap: "0.5rem" },
  image: { width: "100%", maxHeight: "8rem", objectFit: "contain" },
  button: {
    marginTop: "0.875rem",
    minHeight: "var(--control-height-touch)",
    maxWidth: "100%",
    whiteSpace: "normal",
    height: "auto",
    paddingBlock: "0.625rem",
  },
});

export function HomeHero({
  slot,
  compact,
  desktop,
  clubId,
}: {
  readonly slot: PlayerHomeHeroSlot;
  readonly desktop?: boolean;
  readonly compact: boolean;
  readonly clubId?: string;
}) {
  const { t } = useI18n();
  if (slot.kind === "next-encounter")
    return (
      <NextEncounterFixture
        encounter={slot.encounter}
        desktop={desktop}
        compact={compact}
        clubId={clubId}
      />
    );
  const options = {
    onboarding: {
      image: gamepadUrl,
      title: t("player.home.hero.onboarding.title"),
      copy: t("player.home.hero.onboarding.subtitle"),
      label: t("player.home.cta.linkEa"),
      link: <Link to="/player/game-accounts" />,
    },
    "select-club": {
      image: clubFinderUrl,
      title: t("player.home.hero.selectClub.title"),
      copy: t("player.home.hero.selectClub.subtitle"),
      label: t("player.home.cta.selectClub"),
      link: <Link to="/player/ea-clubs" />,
    },
    "no-competitions": {
      image: trophyUrl,
      title: t("player.home.hero.jump.title"),
      copy: t("player.home.hero.jump.subtitle"),
      label: t("player.home.cta.exploreCompetitions"),
      link: <Link to="/player/competitions/explore" />,
    },
    "no-upcoming": {
      image: calendarClockUrl,
      title: t("player.home.hero.next.emptyTitle"),
      copy: t("player.home.hero.next.emptySubtitle"),
      label:
        slot.kind === "no-upcoming" && slot.competitionId
          ? t("player.competitions.viewMatches")
          : t("player.home.cta.competitions"),
      link:
        slot.kind === "no-upcoming" && slot.competitionId ? (
          <Link
            to="/player/competitions/$competitionId/matches"
            params={{ competitionId: slot.competitionId }}
          />
        ) : (
          <Link to="/player/competitions" />
        ),
    },
  }[slot.kind];
  return (
    <HomeCard fill={desktop}>
      <div {...applyStyles(styles.body)}>
        <div {...applyStyles(styles.stack)}>
          <Heading className={typography.title}>{options.title}</Heading>
          <Subtitle>{options.copy}</Subtitle>
        </div>
        <img
          data-outline={desktop ? "none" : undefined}
          alt=""
          src={options.image}
          {...applyStyles(styles.image)}
        />
      </div>
      <Button
        role="link"
        className={styles.button}
        variant={compact ? "outline" : "default"}
        render={options.link}
      >
        {options.label}
      </Button>
    </HomeCard>
  );
}
