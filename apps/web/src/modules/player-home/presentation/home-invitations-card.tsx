import { Link } from "@tanstack/react-router";
import { CaretRightIcon, EnvelopeSimpleIcon } from "@phosphor-icons/react";
import { applyStyles, Caption } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { homeStyles } from "./home-card.tsx";
import type { PlayerHomeInvitationsSlot } from "./player-home-model.ts";

export function HomeInvitationsCard({ slot }: { readonly slot: PlayerHomeInvitationsSlot }) {
  const { t } = useI18n();
  return (
    <Link to="/invitations" {...applyStyles(homeStyles.row)}>
      <EnvelopeSimpleIcon size={22} aria-hidden {...applyStyles(homeStyles.icon)} />
      <span {...applyStyles(homeStyles.label)}>{t("player.invitations.title")}</span>
      <Caption as="span" className={homeStyles.meta}>
        {slot.kind === "pending"
          ? t("player.home.invitations.pendingCount", { count: slot.count })
          : t("player.home.cta.viewHistory")}
      </Caption>
      <CaretRightIcon size={16} aria-hidden {...applyStyles(homeStyles.icon)} />
    </Link>
  );
}
