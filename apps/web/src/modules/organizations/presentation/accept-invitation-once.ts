import type { RedeemInvitationResponse } from "@futrob/api-contracts";
import { isRedirect, redirect } from "@tanstack/react-router";
import { FutrobApiError } from "@futrob/sdk";
import { onAnyIdentityPurge } from "@/shared/presentation/query/identity-change.ts";
import { createRunOnceByKey } from "@/shared/presentation/run-once-by-key.ts";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import type { SupportError } from "@/shared/presentation/support-error-alert.tsx";
import { invitationAcceptErrorKey } from "./invitation-accept-errors.ts";
import { organizationsBrowserClient } from "./organizations-browser-client.ts";

const once = createRunOnceByKey<RedeemInvitationResponse>();
// Never carry one actor's invitation outcome across sign-out or account switches.
onAnyIdentityPurge(() => once.clear());

/**
 * POST accept for a deep-link token, at most once per token until `forgetInvitationAccept`.
 * The product API is idempotent for the same actor (re-accept returns the membership, not an error).
 */
export function acceptInvitationOnce(token: string): Promise<RedeemInvitationResponse> {
  return once.run(token, () => organizationsBrowserClient.acceptInvitation({ token }));
}

export function forgetInvitationAccept(token: string): void {
  once.forget(token);
}

export function resetInvitationAcceptOnceForTests(): void {
  once.clear();
}

export function invitationRedirect(accepted: RedeemInvitationResponse) {
  if (accepted.destination.kind === "organization") {
    return {
      to: "/orgs/$orgId",
      params: { orgId: accepted.destination.organizationId },
      replace: true,
    } as const;
  }
  return {
    to: "/orgs/$orgId/competitions/$competitionId",
    params: {
      orgId: accepted.destination.organizationId,
      competitionId: accepted.destination.competitionId,
    },
    replace: true,
  } as const;
}

/**
 * A failed accept as loader data. Loaders have no translator, so catalog copy travels as a
 * key and `localizeInvitationAcceptFailure` resolves it while rendering.
 */
export type InvitationAcceptFailure = Omit<SupportError, "message"> &
  (
    | { readonly kind: "text"; readonly message: string }
    | { readonly kind: "catalog"; readonly messageKey: ParameterlessMessageKey }
  );

export function invitationAcceptFailure(error: Error | null): InvitationAcceptFailure {
  if (error instanceof FutrobApiError) {
    const support = { requestId: error.requestId, retryAfterSeconds: error.retryAfterSeconds };
    return {
      kind: "catalog",
      messageKey: error.retryAfterSeconds
        ? "invitations.accept.rateLimited"
        : invitationAcceptErrorKey(error),
      ...support,
    };
  }
  return { kind: "catalog", messageKey: invitationAcceptErrorKey(null) };
}

export function localizeInvitationAcceptFailure(
  failure: InvitationAcceptFailure,
  t: Translator,
): SupportError {
  return {
    message: failure.kind === "catalog" ? t(failure.messageKey) : failure.message,
    requestId: failure.requestId,
    retryAfterSeconds: failure.retryAfterSeconds,
  };
}

export type InvitationAcceptLoaderResult =
  | { readonly kind: "preload" }
  | { readonly kind: "error"; readonly error: InvitationAcceptFailure };

/**
 * `beforeAccept` runs first and may redirect elsewhere; if it fails, the link is not redeemed
 * and the page offers a retry. `onAccepted` refreshes client caches before redirecting.
 */
export async function loadInvitationAccept(
  token: string,
  preload: boolean,
  beforeAccept?: () => Promise<void>,
  onAccepted?: (accepted: RedeemInvitationResponse) => Promise<void>,
): Promise<InvitationAcceptLoaderResult> {
  if (preload) return { kind: "preload" };
  try {
    await beforeAccept?.();
    const accepted = await acceptInvitationOnce(token);
    await onAccepted?.(accepted).catch(() => undefined);
    throw redirect(invitationRedirect(accepted));
  } catch (caught) {
    if (isRedirect(caught)) throw caught;
    if (caught instanceof FutrobApiError && caught.status === 401) {
      forgetInvitationAccept(token);
    }
    return {
      kind: "error",
      error: invitationAcceptFailure(caught instanceof Error ? caught : null),
    };
  }
}
