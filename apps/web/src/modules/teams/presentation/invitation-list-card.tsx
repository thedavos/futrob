"use client";
import * as stylex from "@stylexjs/stylex";
import { ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  InvitationExpiry,
  InvitationSection,
  InvitationRowContent,
  invitationRow,
} from "@/shared/presentation/invitation-section.tsx";
import { StatusBadge } from "@/shared/presentation/status/status-badge.tsx";
import type { InvitationInboxViewItem } from "./invitation-inbox-model.ts";
import type { InvitationSelection } from "./invitation-detail-card.tsx";

const styles = stylex.create({ crest: { width: "2.5rem", height: "2.5rem" } });
export function InvitationListCard({
  items,
  now,
  onOpen,
}: {
  readonly items: readonly InvitationInboxViewItem[];
  readonly now: Date;
  readonly onOpen: (selection: InvitationSelection) => void;
}) {
  const { t } = useI18n();
  const first = items[0];
  if (!first) return null;
  return (
    <InvitationSection
      title={
        first.displayStatus === "pending"
          ? t("player.invitations.otherTeams")
          : t("player.invitations.teamHistory")
      }
      count={items.length}
    >
      {items.map((item) => {
        return (
          <button
            key={item.invitationId}
            type="button"
            aria-haspopup="dialog"
            onClick={() => onOpen({ id: item.invitationId, view: "details" })}
            {...invitationRow}
          >
            <InvitationRowContent
              icon={
                <ClubCrestAvatar
                  name={item.clubName}
                  imageUrl={item.crestUrl}
                  className={styles.crest}
                />
              }
              name={item.clubName}
              meta={
                item.displayStatus === "pending" ? (
                  <InvitationExpiry expiresAt={item.expiresAt} now={now} />
                ) : (
                  <StatusBadge
                    appearance="inline"
                    domain="invitation"
                    status={item.displayStatus}
                  />
                )
              }
            >
              {item.offeredRoleLabel} · {item.invitedByName}
            </InvitationRowContent>
          </button>
        );
      })}
    </InvitationSection>
  );
}
