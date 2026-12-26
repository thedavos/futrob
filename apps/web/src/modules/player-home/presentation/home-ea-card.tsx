import { Link } from "@tanstack/react-router";
import { CaretRightIcon, CheckCircleIcon, IdentificationCardIcon } from "@phosphor-icons/react";
import { applyStyles, Caption } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { homeStyles } from "./home-card.tsx";
import type { PlayerHomeEaSlot } from "./player-home-model.ts";

export function HomeEaCard({ slot }: { readonly slot: PlayerHomeEaSlot }) {
  const { t } = useI18n();
  if (slot.kind === "not-needed") return null;
  const Mark = slot.kind === "linked" ? CheckCircleIcon : IdentificationCardIcon;
  return (
    <Link to="/player/game-accounts" {...applyStyles(homeStyles.row)}>
      <Mark size={22} aria-hidden {...applyStyles(homeStyles.icon)} />
      <span {...applyStyles(homeStyles.label)}>
        {slot.kind === "linked" ? slot.gamertag : t("player.home.cta.linkEa")}
      </span>
      <Caption as="span" className={homeStyles.meta}>
        {slot.kind === "linked" ? t("player.home.linked") : t("player.home.ea.unlinkedTitle")}
      </Caption>
      <CaretRightIcon size={16} aria-hidden {...applyStyles(homeStyles.icon)} />
    </Link>
  );
}
