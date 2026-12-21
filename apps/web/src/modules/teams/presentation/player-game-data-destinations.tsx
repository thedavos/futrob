"use client";

import { Link } from "@tanstack/react-router";
import {
  CaretRightIcon,
  ChartBarIcon,
  EnvelopeSimpleIcon,
  SoccerBallIcon,
} from "@phosphor-icons/react";
import { applyStyles, Button, Heading, typography } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { styles } from "./player-game-accounts-page.styles.ts";

export function ClubDestinations() {
  const { t } = useI18n();
  return (
    <div {...applyStyles(styles.actions)}>
      <Button role="link" render={<Link to="/player/matches" />} className={styles.destination}>
        <SoccerBallIcon aria-hidden size={16} />
        {t("player.nav.matches")}
      </Button>
      <Button
        role="link"
        variant="outline"
        render={<Link to="/player/statistics" />}
        className={[styles.destination, styles.stats]}
      >
        <ChartBarIcon aria-hidden size={16} />
        {t("player.nav.statistics")}
      </Button>
    </div>
  );
}

export function PlayerInvitationsLink({ standalone }: { readonly standalone: boolean }) {
  const { t } = useI18n();
  return (
    <section {...applyStyles(standalone && styles.standalone)}>
      {!standalone ? (
        <div {...applyStyles(styles.sectionHeader, styles.longLabel)}>
          <Heading as="h2" className={typography.title}>
            {t("player.gameData.invitations.title")}
          </Heading>
        </div>
      ) : null}
      <Link to="/invitations" {...applyStyles(styles.panel, styles.row, styles.inbox)}>
        <span {...applyStyles(styles.circle)}>
          <EnvelopeSimpleIcon aria-hidden size={20} />
        </span>
        <span {...applyStyles(styles.copy)}>
          <strong>{t("player.invitations.title")}</strong>
          <span {...applyStyles(typography.caption, styles.meta)}>
            {t("player.gameData.invitations.subtitle")}
          </span>
        </span>
        <CaretRightIcon aria-hidden size={16} />
      </Link>
    </section>
  );
}
