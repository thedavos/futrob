import type {
  RosterInvitationInboxItemDto,
  RosterInvitationStatusDto,
  RosterMembershipRoleDto,
} from "@futrob/api-contracts";
import { calendarDaysBetween } from "@futrob/shared-kernel";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";

/**
 * Estado presentable de una invitación: una invitación `pending` cuya fecha de
 * vencimiento ya pasó se muestra como vencida sin mutar el dominio.
 */
export type InvitationDisplayStatus = "pending" | "accepted" | "declined" | "expired" | "revoked";

export type InvitationStatusBadge = {
  readonly label: string;
  readonly variant: "warning" | "primary" | "destructive" | "neutral";
};

export type InvitationInboxViewItem = {
  readonly invitationId: string;
  readonly clubName: string;
  readonly crestUrl: string | null;
  readonly offeredRoleLabel: string;
  readonly displayStatus: InvitationDisplayStatus;
  readonly invitedByName: string;
  readonly invitedByRoleLabel: string | null;
  readonly recipientLabel: string;
  readonly message: string | null;
  readonly receivedLabel: string;
  readonly expiresLabel: string;
};

export function toInvitationViewItem(
  dto: RosterInvitationInboxItemDto,
  now: Date,
  locale: Locale,
  t: Translator,
): InvitationInboxViewItem {
  const longDateFormatter = getDateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return {
    invitationId: dto.invitationId,
    clubName: dto.clubName,
    crestUrl: dto.crestUrl,
    offeredRoleLabel: rosterRoleLabel(dto.role, t),
    displayStatus: displayStatusFor(dto.status, dto.expiresAt, now),
    invitedByName: dto.invitedBy.displayName,
    invitedByRoleLabel: dto.invitedBy.role === null ? null : rosterRoleLabel(dto.invitedBy.role, t),
    recipientLabel: dto.recipientIdentifier ?? t("player.invitations.detail.recipientFallback"),
    message: dto.message,
    receivedLabel: receivedLabel(dto.createdAt, now, locale, t),
    expiresLabel: longDateFormatter.format(new Date(dto.expiresAt)),
  };
}

export function displayStatusFor(
  status: RosterInvitationStatusDto,
  expiresAtIso: string,
  now: Date,
): InvitationDisplayStatus {
  switch (status) {
    case "pending":
      return new Date(expiresAtIso).getTime() <= now.getTime() ? "expired" : "pending";
    case "accepted":
      return "accepted";
    case "declined":
      return "declined";
    case "expired":
      return "expired";
    case "revoked":
      return "revoked";
    default: {
      const _exhaustive: never = status;
      return _exhaustive;
    }
  }
}

export function statusBadgeFor(
  status: InvitationDisplayStatus,
  t: Translator,
): InvitationStatusBadge {
  switch (status) {
    case "pending":
      return { label: t("player.invitations.status.pending"), variant: "warning" };
    case "accepted":
      return { label: t("player.invitations.status.accepted"), variant: "primary" };
    case "declined":
      return { label: t("player.invitations.status.declined"), variant: "destructive" };
    case "expired":
      return { label: t("player.invitations.status.expired"), variant: "neutral" };
    case "revoked":
      return { label: t("player.invitations.status.revoked"), variant: "neutral" };
    default: {
      const _exhaustive: never = status;
      return _exhaustive;
    }
  }
}

export function rosterRoleLabel(role: RosterMembershipRoleDto, t: Translator): string {
  switch (role) {
    case "player":
      return t("player.invitations.role.player");
    case "captain":
      return t("player.invitations.role.captain");
    case "vice_captain":
      return t("player.invitations.role.viceCaptain");
    default: {
      const _exhaustive: never = role;
      return _exhaustive;
    }
  }
}

export function filterInvitations(
  items: readonly InvitationInboxViewItem[],
  search: string,
  locale: Locale,
): readonly InvitationInboxViewItem[] {
  const query = search.trim().toLocaleLowerCase(locale);
  if (query.length === 0) return items;
  return items.filter(
    (item) =>
      item.clubName.toLocaleLowerCase(locale).includes(query) ||
      item.invitedByName.toLocaleLowerCase(locale).includes(query),
  );
}

/** "Recibida hoy" / "ayer" / "hace N días" hasta 7; después fecha corta localizada. */
export function receivedLabel(
  createdAtIso: string,
  now: Date,
  locale: Locale,
  t: Translator,
): string {
  const created = new Date(createdAtIso);
  const days = calendarDaysBetween(created, now);
  if (days <= 0) return t("player.invitations.received.today");
  if (days === 1) return t("player.invitations.received.yesterday");
  if (days <= 7) return t("player.invitations.received.daysAgo", { days });
  const shortDateFormatter = getDateTimeFormat(locale, {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  });
  return t("player.invitations.received.onDate", { date: shortDateFormatter.format(created) });
}
