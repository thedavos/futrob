"use client";

import { Link } from "@tanstack/react-router";
import { CaretRightIcon, CompassIcon, SwapIcon, TrophyIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  Button,
  EmptyState,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateTitle,
  EmptyStateActions,
  typography,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import invitation from "@/assets/illustration-invitations.webp";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { useMyPlayerProfileQuery } from "./player-queries.ts";
import { styles as shared } from "./player-competitions-page.styles.ts";

const wide = "@container (min-width: 44rem)";
const styles = stylex.create({
  links: {
    display: "grid",
    gap: "1rem",
    gridTemplateColumns: { default: "minmax(0,1fr)", [wide]: "repeat(auto-fit,minmax(20rem,1fr))" },
  },
  link: {
    padding: { default: "0.875rem", [wide]: "1.125rem" },
    display: "flex",
    alignItems: "center",
    gap: "0.875rem",
    minHeight: "5rem",
  },
  icon: {
    flexShrink: 0,
    width: "2.5rem",
    height: "2.5rem",
    color: colors.primary,
    objectFit: "contain",
  },
  linkTitle: { fontWeight: 600 },
  copy: { display: "grid", gap: "0.25rem", flexGrow: 1 },
});

export function PlayerCompetitionsEmptySection() {
  const { t } = useI18n();
  const profile = useMyPlayerProfileQuery();
  return (
    <>
      <EmptyState visual={TrophyIcon}>
        <EmptyStateCopy>
          <EmptyStateTitle>{t("player.competitions.empty.title")}</EmptyStateTitle>
          <EmptyStateDescription>{t("player.competitions.empty.subtitle")}</EmptyStateDescription>
        </EmptyStateCopy>
        <EmptyStateActions>
          <Button dense render={<Link to="/player/competitions/explore" />}>
            <CompassIcon aria-hidden size={16} />
            {t("player.home.cta.exploreCompetitions")}
          </Button>
        </EmptyStateActions>
      </EmptyState>
      <div {...applyStyles(styles.links)}>
        <Link to="/invitations" {...applyStyles(shared.panel, shared.interactive, styles.link)}>
          <img src={invitation} alt="" data-outline="none" {...applyStyles(styles.icon)} />
          <span {...applyStyles(styles.copy)}>
            <strong {...applyStyles(typography.body, styles.linkTitle)}>
              {t("player.invitations.title")}
            </strong>
            <span {...applyStyles(typography.caption, shared.secondary)}>
              {t("player.competitions.empty.invitations")}
            </span>
          </span>
          <CaretRightIcon aria-hidden size={16} />
        </Link>
        {profile.isSuccess && profile.data.externalClubs.length > 1 ? (
          <Link
            to="/player/game-accounts"
            {...applyStyles(shared.panel, shared.interactive, styles.link)}
            aria-label={t("player.gameData.clubs.change")}
          >
            <SwapIcon aria-hidden {...applyStyles(styles.icon)} />
            <span {...applyStyles(styles.copy)}>
              <strong {...applyStyles(typography.body, styles.linkTitle)}>
                {t("player.gameData.clubs.change")}
              </strong>
              <span {...applyStyles(typography.caption, shared.secondary)}>
                {t("player.competitions.empty.otherClub")}
              </span>
            </span>
            <CaretRightIcon aria-hidden size={16} />
          </Link>
        ) : null}
      </div>
    </>
  );
}
