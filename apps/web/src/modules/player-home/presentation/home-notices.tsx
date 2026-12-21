import { Link } from "@tanstack/react-router";
import { TicketIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles } from "@futrob/ui";
import { ActionNotice } from "@/shared/presentation/action-notice.tsx";
import {
  PlayerPendingAction,
  type usePlayerPendingAction,
} from "@/modules/notifications/presentation/player-pending-action.tsx";
import { ClubAssociationNotice } from "./club-association-notice.tsx";
import {
  VerificationBanner,
  type Verification,
} from "@/modules/identity/presentation/email-verification.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";

const styles = stylex.create({
  notices: {
    display: { default: "grid", ":empty": "none" },
    gap: "1rem",
    marginBottom: "1rem",
    gridTemplateColumns: "minmax(0,1fr)",
  },
  pair: {
    gridTemplateColumns: {
      default: "minmax(0,1fr)",
      "@container (min-width: 60rem)": "repeat(2,minmax(0,1fr))",
    },
  },
});

function InvitationBanner({ team, count }: { readonly team?: string; readonly count: number }) {
  const { t } = useI18n();
  return (
    <ActionNotice
      tone="primary"
      icon={TicketIcon}
      title={team ? t("player.home.invitation.title", { team }) : t("player.invitations.title")}
      description={
        team
          ? t("player.home.invitation.body")
          : t("player.home.invitations.pendingCount", { count })
      }
      action={t(
        count === 1 ? "player.home.invitation.action" : "player.home.cta.reviewInvitations",
      )}
      button={{ role: "link", render: <Link to="/invitations" /> }}
    />
  );
}

export function HomeNotices({
  pending,
  failure,
  verification,
  invitation,
}: {
  readonly pending: ReturnType<typeof usePlayerPendingAction>;
  readonly failure?: () => void;
  readonly verification?: Verification;
  readonly invitation?: { readonly team?: string; readonly count: number };
}) {
  const showEmail = verification && !(pending && failure);
  return (
    <div {...applyStyles(styles.notices, showEmail && invitation && styles.pair)}>
      {pending ? <PlayerPendingAction pending={pending} /> : null}
      {failure ? <ClubAssociationNotice onDismiss={failure} embedded /> : null}
      {showEmail ? <VerificationBanner verification={verification} /> : null}
      {invitation ? <InvitationBanner {...invitation} /> : null}
    </div>
  );
}
