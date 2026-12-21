import { MatchScore } from "@/shared/presentation/match-score.tsx";
import { SectionHeading, SectionLink } from "@/shared/presentation/section-heading.tsx";
import { Link } from "@tanstack/react-router";
import { ArrowRightIcon, CaretRightIcon, SoccerBallIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import type { PlayerRecentProviderMatchDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Badge,
  Button,
  Caption,
  Card,
  Heading,
  TextLink,
  typography,
  vis,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import stadium from "@/assets/landing-stadium.webp";
import { ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";
import { HomeAppearance } from "./home-appearance.tsx";
import { lastMatchWhen } from "./player-home-copy.ts";
import { homeStyles } from "./home-card.tsx";
import type { PlayerHomeLastMatchSlot } from "./player-home-model.ts";

const styles = stylex.create({
  featured: { position: "relative", isolation: "isolate", backgroundColor: colors.background },
  photo: {
    position: "absolute",
    top: 0,
    right: 0,
    zIndex: -1,
    height: "100%",
    objectFit: "cover",
    pointerEvents: "none",
    width: { default: "100%", "@container (min-width: 32rem)": "85%" },
    objectPosition: {
      default: "22% 40%",
      "@container (min-width: 32rem)": "right 37%",
      "@container (min-width: 55rem)": "right 31%",
    },
    maskImage: {
      default: "linear-gradient(90deg, transparent, rgba(0,0,0,0.16) 76%, rgba(0,0,0,0.24))",
      "@container (min-width: 32rem)":
        "linear-gradient(90deg, transparent, rgba(0,0,0,0.18) 42%, black 64%)",
      "@container (min-width: 38rem)":
        "linear-gradient(90deg, transparent, rgba(0,0,0,0.24) 28%, black 58%)",
    },
  },
  personal: { maxWidth: "19rem", containerType: "inline-size" },
  featuredFooter: { justifyContent: "flex-start", borderTopWidth: 0, gap: "1rem" },
  regular: { order: 0 },
  result: {
    order: { default: 0, "@container (min-width: 22rem)": 1 },
    marginInline: { default: "auto", "@container (min-width: 22rem)": 0 },
  },
  numbers: {
    display: "flex",
    columnGap: "0.625rem",
    rowGap: "0.25rem",
    flexWrap: "wrap",
    alignItems: "baseline",
    fontVariantNumeric: "tabular-nums",
    color: colors.mutedForeground,
  },
  strong: { color: colors.foreground, fontWeight: 700 },
  score: {
    display: "grid",
    gridTemplateColumns: "minmax(0,1fr) auto minmax(0,1fr)",
    alignItems: "center",
    columnGap: "0.5rem",
    minWidth: 0,
    width: "100%",
  },
  prominentTeam: { flexDirection: "column", textAlign: "center", fontWeight: 600 },
  prominentCrest: {
    width: { default: "3.5rem", "@container (min-width:28rem)": "5.5rem" },
    height: { default: "3.5rem", "@container (min-width:28rem)": "5.5rem" },
    order: -1,
  },
  desktopScore: {
    width: "auto",
    columnGap: "0.5rem",
    gridTemplateColumns: "auto auto auto",
  },
  team: {
    display: "flex",
    gap: "0.375rem",
    alignItems: "center",
    minWidth: 0,
    overflowWrap: "anywhere",
    fontWeight: 600,
  },
  home: { justifyContent: "flex-end", textAlign: "end" },
  crest: { width: "1.5rem", height: "1.5rem" },

  compact: { display: "grid", gap: "0.5rem", paddingTop: "0.375rem" },
  compactMeta: {
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    justifyContent: "space-between",
    flexWrap: "wrap",
  },
  firstMatch: {
    maxWidth: "20rem",
    minHeight: "17.75rem",
    justifyContent: "center",
    overflowWrap: "anywhere",
    paddingInline: "1.375rem",
  },
  actions: { display: "flex", alignItems: "center", gap: "0.875rem", flexWrap: "wrap" },
  empty: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: "0.75rem",
    padding: "1rem",
  },
});

type Played = Extract<PlayerRecentProviderMatchDto, { kind: "played" }>;

function Contributions({ appearance }: { readonly appearance: Played["appearance"] }) {
  const { t, locale } = useI18n();
  const { goals, assists, rating } = appearance;
  return (
    <span {...applyStyles(typography.caption, styles.numbers)}>
      {rating !== null ? (
        <span>
          {t("player.metric.rating")}{" "}
          <b {...applyStyles(styles.strong)}>
            {getNumberFormat(locale, { maximumFractionDigits: 1 }).format(rating)}
          </b>
        </span>
      ) : null}
      {goals !== null ? (
        <span>
          <b {...applyStyles(styles.strong)}>{goals}</b>{" "}
          {t("player.matches.appearance.goalsUnit", { count: goals })}
        </span>
      ) : null}
      {assists !== null ? (
        <span>
          <b {...applyStyles(styles.strong)}>{assists}</b>{" "}
          {t("player.matches.appearance.assistsUnit", { count: assists })}
        </span>
      ) : null}
      {appearance.isMvp === true ? (
        <Badge variant="warning">{t("player.matches.mvp")}</Badge>
      ) : null}
    </span>
  );
}

function Score({
  match,
  variant = "compact",
}: {
  readonly match: PlayerRecentProviderMatchDto["match"];
  readonly variant?: "compact" | "footer" | "prominent";
}) {
  const { home, away } = match;
  const prominent = variant === "prominent";
  const crest = prominent ? styles.prominentCrest : styles.crest;
  const teamText = prominent ? typography.body : typography.caption;
  return (
    <span
      {...applyStyles(
        styles.score,

        variant === "footer" && styles.desktopScore,
      )}
    >
      <span {...applyStyles(teamText, styles.team, styles.home, prominent && styles.prominentTeam)}>
        <ClubCrestAvatar name={home.name} imageUrl={home.imageUrl} className={crest} />
        <span {...applyStyles(variant === "footer" && vis.srOnly)}>{home.name}</span>
      </span>
      <MatchScore home={home.goals} away={away.goals} size={prominent ? "detail" : "inline"} />
      <span {...applyStyles(teamText, styles.team, prominent && styles.prominentTeam)}>
        <span {...applyStyles(variant === "footer" && vis.srOnly)}>{away.name}</span>
        <ClubCrestAvatar name={away.name} imageUrl={away.imageUrl} className={crest} />
      </span>
    </span>
  );
}

function StadiumPhoto() {
  return <img alt="" src={stadium} data-outline="none" {...applyStyles(styles.photo)} />;
}

function MatchRecap({
  last,
  featured,
  desktop,
}: {
  readonly last: PlayerRecentProviderMatchDto;
  readonly featured: boolean;
  readonly desktop?: boolean;
}) {
  const { t, locale } = useI18n();
  const { match } = last;
  const destination = {
    to: "/player/matches/$providerKey/$externalMatchId",
    params: { providerKey: match.provider.key, externalMatchId: match.provider.externalMatchId },
  } as const;
  const when = (
    <time dateTime={match.occurredAt}>{lastMatchWhen(match.occurredAt, locale, t)}</time>
  );
  if (desktop || featured) {
    return (
      <Card className={[homeStyles.panel, featured && styles.featured]}>
        {featured ? <StadiumPhoto /> : null}
        <div {...applyStyles(homeStyles.panelContent)}>
          <SectionHeading
            title={t(last.kind === "played" ? "player.home.appearance" : "player.home.clubResult")}
            icon={SoccerBallIcon}
            end={featured ? undefined : <Caption>{when}</Caption>}
          >
            {featured && <Caption>{when}</Caption>}
          </SectionHeading>
          <div {...applyStyles(homeStyles.panelBody, featured && styles.personal)}>
            {last.kind === "played" ? (
              <HomeAppearance appearance={last.appearance} />
            ) : (
              <Score match={match} variant="prominent" />
            )}
          </div>
          <div {...applyStyles(homeStyles.panelFooter, featured && styles.featuredFooter)}>
            {last.kind === "played" ? (
              <span {...applyStyles(styles.result, !featured && styles.regular)}>
                <Score match={match} variant="footer" />
              </span>
            ) : (
              <Caption>{t("player.home.lastMatch.didNotPlay")}</Caption>
            )}
            <Button
              role="link"
              variant={featured ? "default" : "outline"}
              className={homeStyles.panelButton}
              render={<Link {...destination} />}
            >
              {t(last.kind === "played" ? "player.home.viewMyMatch" : "player.matches.openMatch")}
              <ArrowRightIcon aria-hidden size={16} />
            </Button>
          </div>
        </div>
      </Card>
    );
  }
  return (
    <Card className={homeStyles.compactCard}>
      <SectionHeading
        title={t("player.home.clubResult")}
        icon={SoccerBallIcon}
        end={
          <SectionLink render={<Link to="/player/matches" />}>
            {t("player.matches.title")}
          </SectionLink>
        }
      />
      <Link {...destination} {...applyStyles(homeStyles.linkPanel, styles.compact)}>
        <Score match={match} />
        <span {...applyStyles(styles.compactMeta)}>
          {last.kind === "played" ? (
            <Contributions appearance={last.appearance} />
          ) : (
            <Caption as="span">{t("player.home.lastMatch.didNotPlay")}</Caption>
          )}
          <span {...applyStyles(typography.caption, homeStyles.inline)}>
            {when}
            <CaretRightIcon aria-hidden size={16} />
          </span>
        </span>
      </Link>
    </Card>
  );
}

export function HomeLastMatchCard({
  slot,
  clubName,
  gamertag,
  featured,
  desktop,
  onRefreshMatches,
  refreshing,
}: {
  readonly slot: PlayerHomeLastMatchSlot;
  readonly clubName?: string;
  readonly gamertag: string;
  readonly featured: boolean;
  readonly desktop?: boolean;
  readonly onRefreshMatches: () => void;
  readonly refreshing: boolean;
}) {
  const { t } = useI18n();
  switch (slot.kind) {
    case "last-match":
      return <MatchRecap last={slot.last} desktop={desktop} featured={featured} />;
    case "empty-matches":
      return (
        <Card className={[homeStyles.panel, featured && styles.featured]}>
          {featured ? <StadiumPhoto /> : null}
          <div
            {...applyStyles(
              styles.empty,
              desktop && homeStyles.fill,
              featured && styles.firstMatch,
            )}
          >
            <Heading className={featured ? typography.heading : typography.title}>
              {featured && clubName
                ? t("player.home.firstMatch.title", { club: clubName })
                : t("player.home.lastMatch.emptyTitle")}
            </Heading>
            <Caption>
              {featured
                ? t("player.home.firstMatch.copy", { id: gamertag })
                : t("player.home.stats.empty")}
            </Caption>
            <div {...applyStyles(styles.actions)}>
              <Button
                variant={featured ? "default" : "outline"}
                onClick={onRefreshMatches}
                disabled={refreshing}
              >
                {refreshing ? t("player.home.updating") : t("player.home.cta.refreshMatches")}
              </Button>
              <TextLink render={<Link to="/player/game-accounts" />} className={homeStyles.link}>
                {t("player.home.cta.reviewLink")}
              </TextLink>
            </div>
          </div>
        </Card>
      );
    case "locked":
    case "onboarding":
      return null;
  }
}
