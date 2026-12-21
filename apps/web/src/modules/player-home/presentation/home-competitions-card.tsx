import { Link } from "@tanstack/react-router";
import { CaretRightIcon, TrophyIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Caption, Card } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import trophy from "@/assets/trophy-league.webp";
import { competitionCoverSrc } from "@/modules/competitions/presentation/competition-cover-assets.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { SectionHeading, SectionLink } from "@/shared/presentation/section-heading.tsx";
import { StatusBadge } from "@/shared/presentation/status/status-badge.tsx";
import { homeStyles } from "./home-card.tsx";
import type { PlayerHomeCompetitionsSlot } from "./player-home-model.ts";

const styles = stylex.create({
  trophy: { width: "1.375rem", height: "1.625rem", objectFit: "contain", flexShrink: 0 },
  cover: { width: "2.125rem", height: "2.25rem", objectFit: "contain" },
  entries: {
    display: "grid",
    gridTemplateColumns: {
      default: "minmax(0,1fr)",
      "@container (min-width: 46rem)": "repeat(auto-fit,minmax(22rem,1fr))",
    },
    columnGap: "1.5rem",
  },
  row: {
    display: "grid",
    gridTemplateColumns: "auto minmax(0,1fr) auto",
    alignItems: "center",
    columnGap: "0.625rem",
    rowGap: "0.125rem",
    paddingBlock: "0.5rem",
    minHeight: "3.5rem",
    color: { default: colors.foreground, ":hover": colors.primary },
    textDecorationLine: "none",
    outlineColor: colors.primary,
    outlineOffset: 2,
    borderTopStyle: "solid",
    borderTopColor: colors.border,
    borderTopWidth: { default: 1, ":first-child": 0, "@container (min-width: 46rem)": 0 },
  },
  copy: { display: "grid", minWidth: 0, overflowWrap: "anywhere", gap: "0.125rem" },
  status: {
    maxWidth: "8rem",
    gridColumn: { default: 3, "@container (max-width: 18rem)": 2 },
    justifySelf: "start",
  },
});

export function HomeCompetitionsCard({ slot }: { readonly slot: PlayerHomeCompetitionsSlot }) {
  const { t } = useI18n();
  const title = t("player.home.competitions.title");
  if (slot.kind !== "list")
    return (
      <Link to="/player/competitions" {...applyStyles(homeStyles.row)}>
        <img alt="" data-outline="none" src={trophy} {...applyStyles(styles.trophy)} />
        <span {...applyStyles(homeStyles.label)}>{title}</span>
        <CaretRightIcon size={16} aria-hidden {...applyStyles(homeStyles.icon)} />
      </Link>
    );
  return (
    <Card className={homeStyles.compactCard}>
      <SectionHeading
        title={title}
        icon={TrophyIcon}
        end={
          <SectionLink
            label={`${t("player.home.competitions.viewAll")} · ${title}`}
            render={<Link to="/player/competitions" />}
          >
            {t("player.home.competitions.viewAll")}
          </SectionLink>
        }
      />
      <div {...applyStyles(styles.entries)}>
        {slot.competitions.slice(0, 2).map(({ competition }) => (
          <Link
            key={competition.id}
            to="/player/competitions/$competitionId/matches"
            params={{ competitionId: competition.id }}
            {...applyStyles(styles.row)}
          >
            <img
              alt=""
              data-outline="none"
              src={competitionCoverSrc(competition.cover)}
              onError={(event) => {
                if (event.currentTarget.getAttribute("src") !== trophy)
                  event.currentTarget.src = trophy;
              }}
              {...applyStyles(styles.cover)}
            />
            <span {...applyStyles(styles.copy)}>
              <strong {...applyStyles(homeStyles.label)}>{competition.name}</strong>
              <Caption as="span">{t(`competitionRules.format.${competition.format}`)}</Caption>
            </span>
            <StatusBadge
              appearance="inline"
              className={styles.status}
              domain="competition"
              status={competition.status}
              label={t(`player.home.competitions.status.${competition.status}`)}
            />
          </Link>
        ))}
      </div>
    </Card>
  );
}
