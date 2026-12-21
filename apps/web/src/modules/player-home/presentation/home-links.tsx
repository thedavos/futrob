import { Link } from "@tanstack/react-router";
import { CaretRightIcon, SoccerBallIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { SectionHeading } from "@/shared/presentation/section-heading.tsx";
import { applyStyles } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { SlotFrame } from "./home-block-error.tsx";
import { homeStyles } from "./home-card.tsx";
import { HomeCompetitionsCard } from "./home-competitions-card.tsx";
import { HomeEaCard } from "./home-ea-card.tsx";
import { HomeInvitationsCard } from "./home-invitations-card.tsx";
import type { PlayerHomeView } from "./use-player-home.ts";

const styles = stylex.create({
  links: {
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: colors.border,
    paddingTop: "0.25rem",
  },

  container: { minWidth: 0, flexGrow: 1, flexBasis: 0, containerType: "inline-size" },
  desktopLinks: {
    display: "grid",
    gridTemplateColumns: {
      default: "minmax(0,1fr)",
      "@container (min-width: 42rem)": "repeat(auto-fit,minmax(min(100%,13rem),1fr))",
    },
    columnGap: "1.25rem",
    paddingTop: 0,
  },
});

type ReadyHome = Extract<PlayerHomeView, { phase: "ready" }>;

export function HomeAccount({ home }: { readonly home: ReadyHome }) {
  const { layout, slots } = home;
  return (
    <SlotFrame kind="row" status={slots.eaCard}>
      <HomeEaCard slot={layout.eaCard} />
    </SlotFrame>
  );
}

export function HomeLinks({
  home,
  paired = false,
  showMatches,
}: {
  readonly home: ReadyHome;
  readonly paired?: boolean;
  readonly showMatches: boolean;
}) {
  const { t } = useI18n();
  const { layout, slots } = home;
  return (
    <div {...applyStyles(paired && styles.container)}>
      {paired && <SectionHeading title={t("player.home.shortcuts.title")} />}
      <div {...applyStyles(styles.links, paired && styles.desktopLinks)}>
        {showMatches ? (
          <Link to="/player/matches" {...applyStyles(homeStyles.row)}>
            <SoccerBallIcon size={22} aria-hidden {...applyStyles(homeStyles.icon)} />
            <span {...applyStyles(homeStyles.label)}>{t("player.matches.title")}</span>
            <CaretRightIcon size={16} aria-hidden {...applyStyles(homeStyles.icon)} />
          </Link>
        ) : null}
        {layout.competitions.kind !== "list" && (
          <SlotFrame kind="row" status={slots.competitions}>
            <HomeCompetitionsCard slot={layout.competitions} />
          </SlotFrame>
        )}
        <SlotFrame kind="row" status={slots.invitations}>
          <HomeInvitationsCard slot={layout.invitations} />
        </SlotFrame>
        {layout.eaCard.kind === "linked" ? <HomeAccount home={home} /> : null}
      </div>
    </div>
  );
}
