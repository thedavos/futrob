import { Link } from "@tanstack/react-router";
import { CaretRightIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Caption } from "@futrob/ui";
import trophy from "@/assets/trophy-league.webp";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { homeStyles } from "./home-card.tsx";
import type { PlayerHomeCompetitionsSlot } from "./player-home-model.ts";

const styles = stylex.create({
  trophy: { width: "1.375rem", height: "1.625rem", objectFit: "contain", flexShrink: 0 },
});
export function HomeCompetitionsCard({ slot }: { readonly slot: PlayerHomeCompetitionsSlot }) {
  const { t } = useI18n();
  return (
    <Link to="/player/competitions" {...applyStyles(homeStyles.row)}>
      <img alt="" data-outline="none" src={trophy} {...applyStyles(styles.trophy)} />
      <span {...applyStyles(homeStyles.label)}>{t("player.home.competitions.title")}</span>
      {slot.kind === "list" ? <Caption as="span">{slot.competitions.length}</Caption> : null}
      <CaretRightIcon size={16} aria-hidden {...applyStyles(homeStyles.icon)} />
    </Link>
  );
}
