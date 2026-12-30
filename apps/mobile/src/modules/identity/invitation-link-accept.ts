import { FutrobApiError } from "@futrob/sdk";
import { getFutrobClient } from "@/modules/api/futrob-client";
import { invitationDestinationRoute } from "./invitation-routes";
import { clearPendingInvitation, savePendingInvitation } from "./onboarding-draft";
import { resolveSessionGate } from "./session-gate";
import { getSessionGeneration } from "./session-store";

export type InvitationLinkAcceptState =
  | { readonly status: "idle" }
  | { readonly status: "pending" }
  | { readonly status: "ready"; readonly route: string; readonly redeemed: boolean }
  | { readonly status: "error"; readonly reason?: "invalid" };

export type InvitationLinkAcceptOutcome = {
  readonly route: string;
  readonly redeemed: boolean;
};

const TERMINAL_INVITATION_CODES = new Set([
  "organizations.invitation_expired",
  "organizations.invitation_revoked",
  "organizations.invitation_not_found",
  "organizations.invitation_exhausted",
  "organizations.staff_limit_reached",
]);

/** Codes that cannot recover by verifying email or retrying; safe to clear from persistent storage. */
export function isTerminalInvitationCode(code: string): boolean {
  return TERMINAL_INVITATION_CODES.has(code);
}

const IDLE: InvitationLinkAcceptState = { status: "idle" };
/**
 * Keyed by session generation and token: one account's outcome never answers another's link.
 * A kept snapshot also stops a remount, refocus or StrictMode from sending the request again.
 */
const snapshots = new Map<string, InvitationLinkAcceptState>();
const listeners = new Map<string, Set<() => void>>();

function sessionKey(token: string): string {
  return `${getSessionGeneration()}:${token}`;
}

function emit(token: string): void {
  const tokenListeners = listeners.get(token);
  if (!tokenListeners) return;
  for (const listener of tokenListeners) listener();
}

/**
 * POST accept for a native deep-link, at most once per token until retry.
 * The product API is idempotent for the same actor (re-accept returns the membership).
 * Intermediate redirects (login / onboarding) are marked `redeemed: false` so returning after
 * finishing login or onboarding runs redemption fresh instead of replaying the old redirect.
 * Terminal invitation errors clear the saved pending token so app restarts never loop.
 */
export async function acceptInvitationLink(token: string): Promise<InvitationLinkAcceptOutcome> {
  await savePendingInvitation(token);
  const gate = await resolveSessionGate();
  if (gate.kind === "error") {
    throw new Error("gate");
  }
  if (gate.kind === "ready") {
    try {
      const accepted = await getFutrobClient().organizations.redeemInvitation({ token });
      await clearPendingInvitation();
      return { redeemed: true, route: invitationDestinationRoute(accepted.destination) };
    } catch (error) {
      if (error instanceof FutrobApiError && isTerminalInvitationCode(error.code)) {
        await clearPendingInvitation();
      }
      throw error;
    }
  }
  return { route: gate.route, redeemed: false };
}

export function getInvitationLinkAccept(token: string): InvitationLinkAcceptState {
  return snapshots.get(sessionKey(token)) ?? IDLE;
}

export function startInvitationLinkAccept(
  token: string,
  onReady?: (outcome: InvitationLinkAcceptOutcome) => void,
): void {
  const key = sessionKey(token);
  if (token.length === 0) {
    snapshots.set(key, { status: "error" });
    emit(token);
    return;
  }
  if (snapshots.has(key)) return;
  snapshots.set(key, { status: "pending" });
  emit(token);
  void acceptInvitationLink(token).then(
    (result) => {
      onReady?.(result);
      snapshots.set(key, { status: "ready", route: result.route, redeemed: result.redeemed });
      emit(token);
    },
    (error: Error) => {
      snapshots.set(
        key,
        error instanceof FutrobApiError && error.code === "organizations.invitation_invalid"
          ? { status: "error", reason: "invalid" }
          : { status: "error" },
      );
      emit(token);
    },
  );
}

export function retryInvitationLinkAccept(
  token: string,
  onReady?: (outcome: InvitationLinkAcceptOutcome) => void,
): void {
  snapshots.delete(sessionKey(token));
  startInvitationLinkAccept(token, onReady);
}

export async function dismissInvitationLinkAccept(token: string): Promise<void> {
  snapshots.delete(sessionKey(token));
  await clearPendingInvitation();
  emit(token);
}

export function subscribeInvitationLinkAccept(
  token: string,
  onChange: () => void,
  onReady?: (outcome: InvitationLinkAcceptOutcome) => void,
): () => void {
  const tokenListeners = listeners.get(token) ?? new Set<() => void>();
  tokenListeners.add(onChange);
  listeners.set(token, tokenListeners);
  startInvitationLinkAccept(token, onReady);
  return () => {
    tokenListeners.delete(onChange);
    if (tokenListeners.size === 0) {
      listeners.delete(token);
      const key = sessionKey(token);
      const snapshot = snapshots.get(key);
      // Never retain an intermediate login/onboarding redirect across future returns.
      if (snapshot?.status === "ready" && !snapshot.redeemed) snapshots.delete(key);
    }
  };
}

export function resetInvitationLinkAcceptForTests(): void {
  snapshots.clear();
  listeners.clear();
}
