"use client";

import * as stylex from "@stylexjs/stylex";
import { Link } from "@tanstack/react-router";
import type { MyEntryInvitationDto } from "@futrob/api-contracts";
import { applyStyles } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { TrophyIcon } from "@phosphor-icons/react";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  InvitationExpiry,
  InvitationSection,
  InvitationRowContent,
  invitationRow,
} from "@/shared/presentation/invitation-section.tsx";
import { competitionPlatformLabel } from "../competition-draft-meta.ts";

const styles = stylex.create({
  trophy: {
    display: "grid",
    placeItems: "center",
    height: "2.5rem",
    width: "2.5rem",
    borderRadius: "var(--corner-lg)",
    color: colors.primary,
    backgroundColor: colors.accent,
  },
  message: { display: "block", marginTop: "0.25rem" },
});
export function pendingEntryInvitations(invitations: readonly MyEntryInvitationDto[], now: Date) {
  return invitations.filter(
    (invitation) =>
      invitation.status === "pending" &&
      (invitation.expiresAt === null || new Date(invitation.expiresAt) > now),
  );
}

export function MyEntryInvitationsList({
  invitations,
  now,
}: {
  readonly invitations: readonly MyEntryInvitationDto[];
  readonly now: Date;
}) {
  const { t } = useI18n();
  if (!invitations.length) return null;
  return (
    <InvitationSection
      title={t("player.invitations.competitions.title")}
      count={invitations.length}
    >
      {invitations.map(({ id, competition, expiresAt, message }) => (
        <Link
          key={id}
          params={{ invitationId: id }}
          to="/entry-invitations/$invitationId"
          {...invitationRow}
          aria-label={t("player.invitations.competitions.open") + " · " + competition.name}
          aria-description={t("player.invitations.competitions.description")}
        >
          <InvitationRowContent
            icon={
              <span {...applyStyles(styles.trophy)}>
                <TrophyIcon size={26} aria-hidden />
              </span>
            }
            name={competition.name}
            meta={expiresAt ? <InvitationExpiry now={now} expiresAt={new Date(expiresAt)} /> : null}
            action={t("player.invitations.competitions.open")}
          >
            {competitionPlatformLabel(competition.platform)}
            {message ? <span {...applyStyles(styles.message)}>«{message}»</span> : null}
          </InvitationRowContent>
        </Link>
      ))}
    </InvitationSection>
  );
}
