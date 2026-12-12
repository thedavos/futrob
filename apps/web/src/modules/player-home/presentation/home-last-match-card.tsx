import { Link } from "@tanstack/react-router";
import { ArrowRightIcon, CaretRightIcon } from "@phosphor-icons/react";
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
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";
import { HomeAppearance } from "./home-appearance.tsx";
import { lastMatchWhen } from "./player-home-copy.ts";
import { homeStyles } from "./home-card.tsx";
import type { PlayerHomeLastMatchSlot } from "./player-home-model.ts";

const styles = stylex.create({
  card: { containerType: "inline-size", overflow: "hidden", minWidth: 0 },
  body: {
    display: "flex",
    flexDirection: "column",
    gap: "0.75rem",
    padding: { default: "1rem", "@container (min-width: 28rem)": "1.5rem" },
  },
  mobileLabel: { color: colors.mutedForeground },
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
    flexGrow: 1,
    flexBasis: "15rem",
    width: "auto",
    columnGap: "0.375rem",
    gridTemplateColumns: {
      default: "minmax(0,1fr) auto minmax(0,1fr)",
      "@container (min-width: 28rem)": "minmax(0,auto) auto minmax(0,auto)",
    },
    justifyContent: { default: "center", "@container (min-width: 28rem)": "start" },
  },
  scoreStrip: {
    paddingBlock: "0.875rem",
    paddingInline: "0.75rem",
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: colors.border,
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
  goals: { fontVariantNumeric: "tabular-nums", fontWeight: 700, whiteSpace: "nowrap" },
  win: { color: colors.primary },
  footer: { paddingInline: "0.875rem", paddingBottom: "0.875rem" },
  button: { width: "100%", minHeight: "var(--control-height-touch)" },
  compact: { display: "grid", gap: "0.5rem", padding: "0.875rem" },
  compactMeta: {
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    justifyContent: "space-between",
    flexWrap: "wrap",
  },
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
  readonly variant?: "compact" | "strip" | "footer" | "prominent";
}) {
  const { home, away } = match;
  const prominent = variant === "prominent";
  const crest = prominent ? styles.prominentCrest : styles.crest;
  const teamText = prominent ? typography.body : typography.caption;
  return (
    <span
      {...applyStyles(
        styles.score,
        variant === "strip" && styles.scoreStrip,
        variant === "footer" && styles.desktopScore,
      )}
    >
      <span {...applyStyles(teamText, styles.team, styles.home, prominent && styles.prominentTeam)}>
        <ClubCrestAvatar
          name={home.name}
          imageUrl={home.imageUrl}
          className={crest}
          fallbackClassName={homeStyles.crestFallback}
          framed={false}
        />
        {home.name}
      </span>
      <span {...applyStyles(prominent ? typography.score : typography.title, styles.goals)}>
        <span {...applyStyles(home.goals > away.goals && styles.win)}>{home.goals}</span> –{" "}
        <span {...applyStyles(away.goals > home.goals && styles.win)}>{away.goals}</span>
      </span>
      <span {...applyStyles(teamText, styles.team, prominent && styles.prominentTeam)}>
        {away.name}
        <ClubCrestAvatar
          name={away.name}
          imageUrl={away.imageUrl}
          className={crest}
          fallbackClassName={homeStyles.crestFallback}
          framed={false}
        />
      </span>
    </span>
  );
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
  if (desktop) {
    return (
      <Card className={homeStyles.panel}>
        <div {...applyStyles(homeStyles.panelContent)}>
          <div {...applyStyles(homeStyles.sectionHeader)}>
            <Heading className={typography.title}>
              {t(last.kind === "played" ? "player.home.appearance" : "player.home.clubResult")}
            </Heading>
            <Caption>{when}</Caption>
          </div>
          <div {...applyStyles(homeStyles.panelBody)}>
            {last.kind === "played" ? (
              <HomeAppearance appearance={last.appearance} />
            ) : (
              <Score match={match} variant="prominent" />
            )}
          </div>
          <div {...applyStyles(homeStyles.panelFooter)}>
            {last.kind === "played" ? (
              <Score match={match} variant="footer" />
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
  if (!featured || last.kind !== "played") {
    return (
      <section>
        <div {...applyStyles(homeStyles.sectionHeader)}>
          <Heading className={typography.title}>{t("player.home.clubResult")}</Heading>
          <TextLink
            text="caption"
            render={<Link to="/player/matches" />}
            className={homeStyles.link}
          >
            {t("player.matches.title")}
            <CaretRightIcon aria-hidden size={14} />
          </TextLink>
        </div>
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
      </section>
    );
  }
  return (
    <Card className={styles.card}>
      <div {...applyStyles(styles.body)}>
        <div {...applyStyles(styles.compactMeta)}>
          <Heading className={[typography.caption, styles.mobileLabel]}>
            {t("player.home.appearance")}
          </Heading>
          <Caption>{when}</Caption>
        </div>
        <HomeAppearance appearance={last.appearance} />
      </div>
      <Score match={match} variant="strip" />
      <div {...applyStyles(styles.footer)}>
        <Button role="link" className={styles.button} render={<Link {...destination} />}>
          {t("player.home.viewMyMatch")}
          <ArrowRightIcon aria-hidden size={16} />
        </Button>
      </div>
    </Card>
  );
}

export function HomeLastMatchCard({
  slot,
  featured,
  desktop,
  onRefreshMatches,
  refreshing,
}: {
  readonly slot: PlayerHomeLastMatchSlot;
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
        <Card className={[styles.empty, desktop && homeStyles.fill]}>
          <Heading className={typography.title}>{t("player.home.lastMatch.emptyTitle")}</Heading>
          <Caption>{t("player.home.stats.empty")}</Caption>
          <Button variant="outline" onClick={onRefreshMatches} disabled={refreshing}>
            {refreshing ? t("player.home.updating") : t("player.home.cta.refreshMatches")}
          </Button>
          <TextLink render={<Link to="/player/game-accounts" />} className={homeStyles.link}>
            {t("player.home.cta.reviewLink")}
          </TextLink>
        </Card>
      );
    case "locked":
    case "onboarding":
      return null;
  }
}
