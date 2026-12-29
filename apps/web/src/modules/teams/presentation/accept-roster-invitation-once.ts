import type { AcceptRosterInvitationResponse } from "@futrob/api-contracts";
import { isRedirect, redirect } from "@tanstack/react-router";
import { FutrobApiError } from "@futrob/sdk";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { createRunOnceByKey } from "@/shared/presentation/run-once-by-key.ts";
import type { SupportError } from "@/shared/presentation/support-error-alert.tsx";
import { teamsBrowserClient } from "./teams-browser-client.ts";

const once = createRunOnceByKey<AcceptRosterInvitationResponse>();

/**
 * POST roster accept for a deep-link token, at most once per token until forget.
 * The product API is idempotent for the same actor (already on the roster returns that membership).
 */
export function acceptRosterInvitationOnce(token: string): Promise<AcceptRosterInvitationResponse> {
  return once.run(token, () => teamsBrowserClient.acceptRosterInvitation({ token }));
}

export function forgetRosterInvitationAccept(token: string): void {
  once.forget(token);
}

export function resetRosterInvitationAcceptOnceForTests(): void {
  once.clear();
}

export function rosterInvitationErrorKey(code: string): ParameterlessMessageKey {
  switch (code) {
    case "teams.roster_invitation_not_found":
      return "rosterInvitations.accept.error.notFound";
    case "teams.roster_invitation_forbidden":
      return "rosterInvitations.accept.error.forbidden";
    case "teams.roster_invitation_expired":
      return "rosterInvitations.accept.error.expired";
    case "teams.roster_invitation_revoked":
      return "rosterInvitations.accept.error.revoked";
    case "teams.roster_full":
      return "rosterInvitations.accept.error.rosterFull";
    case "teams.roster_competition_conflict":
      return "rosterInvitations.accept.error.conflict";
    case "teams.roster_locked":
      return "rosterInvitations.accept.error.rosterLocked";
    case "teams.roster_invitation_invalid":
      return "rosterInvitations.accept.error.invalid";
    default:
      return "rosterInvitations.accept.error.generic";
  }
}

export function rosterInvitationErrorMessage(code: string, t: Translator): string {
  return t(rosterInvitationErrorKey(code));
}

export type RosterInvitationAcceptFailure = Omit<SupportError, "message"> & {
  readonly kind: "catalog";
  readonly messageKey: ParameterlessMessageKey;
};

export function rosterInvitationAcceptFailure(error: Error | null): RosterInvitationAcceptFailure {
  if (error instanceof FutrobApiError) {
    return {
      kind: "catalog",
      messageKey: error.retryAfterSeconds
        ? "invitations.accept.rateLimited"
        : rosterInvitationErrorKey(error.code),
      requestId: error.requestId,
      retryAfterSeconds: error.retryAfterSeconds,
    };
  }
  return { kind: "catalog", messageKey: rosterInvitationErrorKey("unknown") };
}

export function localizeRosterInvitationAcceptFailure(
  failure: RosterInvitationAcceptFailure,
  t: Translator,
): SupportError {
  return {
    message: t(failure.messageKey),
    requestId: failure.requestId,
    retryAfterSeconds: failure.retryAfterSeconds,
  };
}

export type RosterInvitationAcceptLoaderResult =
  | { readonly kind: "preload" }
  | { readonly kind: "error"; readonly error: RosterInvitationAcceptFailure };

export async function loadRosterInvitationAccept(
  token: string,
  preload: boolean,
): Promise<RosterInvitationAcceptLoaderResult> {
  if (preload) return { kind: "preload" };
  try {
    await acceptRosterInvitationOnce(token);
    throw redirect({ to: "/player", replace: true });
  } catch (caught) {
    if (isRedirect(caught)) throw caught;
    return {
      kind: "error",
      error: rosterInvitationAcceptFailure(caught instanceof Error ? caught : null),
    };
  }
}
