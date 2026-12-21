import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRightIcon, CaretRightIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Button, Heading, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import stadium from "@/assets/landing-stadium.webp";
import trophy from "@/assets/trophy-league.webp";
import tickets from "@/assets/illustration-invitations.webp";
import shirt from "@/assets/illustration-my-stats.webp";
import { AddClubDialog } from "@/modules/teams/presentation/add-club-dialog.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { PlayerHomeEa } from "./player-home-model.ts";

const styles = stylex.create({
  frame: {
    borderStyle: "solid",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: "var(--corner-2xl)",
    overflowWrap: "anywhere",
  },
  hero: {
    position: "relative",
    isolation: "isolate",
    overflow: "hidden",
    backgroundColor: colors.sidebar,
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    justifyContent: "center",
    padding: "clamp(1.25rem, 3cqw, 3rem)",
    minHeight: { default: "18rem", "@container (min-width: 40rem)": "clamp(16rem, 21cqw, 21rem)" },
  },
  photo: {
    position: "absolute",
    top: 0,
    right: 0,
    zIndex: -1,
    height: "100%",
    width: { default: "100%", "@container (min-width: 40rem)": "72%" },
    objectFit: "cover",
    objectPosition: { default: "22% 40%", "@container (min-width: 40rem)": "right 37%" },
    maskImage: {
      default: "linear-gradient(90deg, transparent, rgba(0,0,0,0.3) 60%, rgba(0,0,0,0.85))",
      "@container (min-width: 40rem)":
        "linear-gradient(90deg, transparent, rgba(0,0,0,0.2) 20%, black 52%)",
    },
  },
  copy: { width: { default: "81%", "@container (min-width: 40rem)": "46%" }, maxWidth: "32rem" },
  greeting: { marginBottom: "0.375rem", color: colors.mutedForeground },
  subtitle: {
    marginTop: "0.5rem",
    maxWidth: { default: "21ch", "@container (min-width: 40rem)": "38ch" },
    color: colors.mutedForeground,
  },
  button: {
    marginTop: "1.25rem",
    maxWidth: "100%",
    whiteSpace: "normal",
  },
  shortcut: {
    display: "flex",
    alignItems: "center",
    height: "100%",
    gap: "clamp(0.75rem,1.5cqw,1.25rem)",
    paddingInline: "clamp(0.875rem,2cqw,1.5rem)",
    paddingBlock: "1rem",
    borderRadius: "var(--corner-xl)",
    backgroundColor: colors.card,
    color: colors.foreground,
    textDecorationLine: "none",
    borderColor: { default: colors.border, ":hover": colors.primary },
  },
  illustration: { width: "clamp(2.75rem,5cqw,4.5rem)", aspectRatio: "1", objectFit: "contain" },
  details: { minWidth: 0, flexGrow: 1, display: "grid", gap: "0.25rem" },
  hint: { color: colors.mutedForeground },
  arrow: { color: colors.mutedForeground, flexShrink: 0 },
});

export function StadiumHero({
  name,
  linked,
  urgent,
  onDismissClubFailure,
}: {
  readonly name?: string;
  readonly linked: boolean;
  readonly urgent: boolean;
  readonly onDismissClubFailure?: () => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const firstName = name?.trim().split(/\s+/)[0];
  const content = !linked
    ? {
        title: t("player.home.hero.onboarding.title"),
        subtitle: t("player.home.hero.onboarding.subtitle"),
        action: t("player.home.cta.linkEa"),
      }
    : onDismissClubFailure
      ? {
          title: t("player.home.hero.retry.title"),
          subtitle: t("player.home.hero.retry.subtitle"),
          action: t("player.home.hero.retry.action"),
        }
      : {
          title: t("player.home.hero.selectClub.title"),
          subtitle: t("player.home.hero.selectClub.subtitle"),
          action: t("player.home.cta.selectClub"),
        };
  return (
    <section {...applyStyles(styles.frame, styles.hero)}>
      <img data-outline="none" alt="" src={stadium} {...applyStyles(styles.photo)} />
      <div {...applyStyles(styles.copy)}>
        {firstName ? (
          <p {...applyStyles(typography.body, styles.greeting)}>
            {t("player.home.greeting", { name: firstName })}
          </p>
        ) : null}
        <Heading>{content.title}</Heading>
        <p {...applyStyles(typography.subtitle, styles.subtitle)}>{content.subtitle}</p>
      </div>
      <Button
        className={styles.button}
        variant={urgent ? "outline" : "default"}
        {...(linked
          ? {
              type: "button" as const,
              onClick: () => setOpen(true),
              "aria-haspopup": "dialog" as const,
            }
          : { role: "link", render: <Link to="/player/game-accounts" /> })}
      >
        {content.action}
        <ArrowRightIcon aria-hidden size={16} />
      </Button>
      {linked ? (
        <AddClubDialog open={open} onOpenChange={setOpen} onAssociated={onDismissClubFailure} />
      ) : null}
    </section>
  );
}

function Shortcut({
  to,
  image,
  title,
  description,
}: {
  readonly to:
    | "/player/competitions"
    | "/player/competitions/explore"
    | "/invitations"
    | "/player/game-accounts";
  readonly image: string;
  readonly title: string;
  readonly description: string;
}) {
  return (
    <Link to={to} {...applyStyles(styles.frame, styles.shortcut)}>
      <img data-outline="none" src={image} alt="" {...applyStyles(styles.illustration)} />
      <span {...applyStyles(styles.details)}>
        <span {...applyStyles(typography.title)}>{title}</span>
        <span {...applyStyles(typography.subtitle, styles.hint)}>{description}</span>
      </span>
      <CaretRightIcon aria-hidden size={16} {...applyStyles(styles.arrow)} />
    </Link>
  );
}

export function CompetitionShortcut({ hasCompetitions }: { readonly hasCompetitions: boolean }) {
  const { t } = useI18n();
  return (
    <Shortcut
      image={trophy}
      to={hasCompetitions ? "/player/competitions" : "/player/competitions/explore"}
      title={t(
        hasCompetitions ? "player.home.competitions.title" : "player.home.cta.exploreCompetitions",
      )}
      description={t(
        hasCompetitions ? "player.home.shortcuts.competitions" : "player.home.shortcuts.explore",
      )}
    />
  );
}

export function PlayerShortcut({
  ea,
  invitationShown,
  count,
}: {
  readonly ea: PlayerHomeEa;
  readonly invitationShown: boolean;
  readonly count: number;
}) {
  const { t } = useI18n();
  if (invitationShown && ea.kind === "linked")
    return (
      <Shortcut
        image={shirt}
        to="/player/game-accounts"
        title={t("player.nav.gameData")}
        description={t("player.home.shortcuts.gameData", { id: ea.gamertag })}
      />
    );
  return (
    <Shortcut
      image={tickets}
      to="/invitations"
      title={t("player.invitations.title")}
      description={
        count && !invitationShown
          ? t("player.home.invitations.pendingCount", { count })
          : t("player.home.shortcuts.invitations")
      }
    />
  );
}
