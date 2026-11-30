import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import type { CompetitionsClientError } from "../competitions-browser-client.ts";

const ERROR_KEYS = new Map<string, ParameterlessMessageKey>([
  [
    "competitions.entry_invitation_pending_conflict",
    "competitions.entryInvitation.error.pendingConflict",
  ],
  ["competitions.entry_invitee_not_found", "competitions.entryInvitation.error.inviteeNotFound"],
  ["competitions.not_editable", "competitions.entryInvitation.error.notEditable"],
  ["competitions.capacity_reached", "competitions.entryInvitation.error.capacityReached"],
  ["competitions.entry_invitation_not_found", "competitions.entryInvitation.error.notFound"],
  ["competitions.entry_invitation_revoked", "competitions.entryInvitation.error.revoked"],
  ["competitions.entry_invitation_expired", "competitions.entryInvitation.error.expired"],
  ["competitions.entry_invitation_forbidden", "competitions.entryInvitation.error.forbidden"],
  [
    "competitions.entry_invitation_already_decided",
    "competitions.entryInvitation.error.alreadyDecided",
  ],
  ["teams.roster_competition_conflict", "competitions.entryInvitation.error.rosterConflict"],
  ["teams.invalid_name", "competitions.entryInvitation.error.invalidTeamName"],
  ["authorization.forbidden", "competitions.entryInvitation.error.noPermission"],
  ["api.rate_limited", "competitions.entryInvitation.error.rateLimited"],
]);

/** Copy for a failed invitation request, by its stable wire code; `fallback` is already translated. */
export function entryInvitationErrorMessage(
  t: Translator,
  error: CompetitionsClientError | null,
  fallback: string,
): string {
  const key = error === null ? undefined : ERROR_KEYS.get(error.code);
  return key ? t(key) : fallback;
}

/** Text that precedes the link in a WhatsApp message. */
export function entryInvitationShareText(t: Translator, competitionName: string): string {
  return t("competitions.entryInvitation.shareText", { name: competitionName });
}

/**
 * An invitation error kept in state as data, not text, so a visible message follows a
 * locale change: either a local validation message or a failed request with its fallback.
 */
export type EntryInvitationErrorCopy =
  | { readonly kind: "message"; readonly key: ParameterlessMessageKey }
  | {
      readonly kind: "request";
      readonly error: CompetitionsClientError | null;
      readonly fallback: ParameterlessMessageKey;
    };

export function entryInvitationErrorText(t: Translator, copy: EntryInvitationErrorCopy): string {
  return copy.kind === "message"
    ? t(copy.key)
    : entryInvitationErrorMessage(t, copy.error, t(copy.fallback));
}
