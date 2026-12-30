import { signOutRemote, type RemoteSignOutResult } from "./auth-api.ts";
import { clearSession, clearSessionIfCurrent, getSession } from "./session-store.ts";
import {
  clearOnboardingDraft,
  clearPendingInvitation,
  clearPendingRosterInvitation,
} from "./onboarding-draft.ts";
import { bindSentryActor } from "@/observability/sentry";

async function clearSessionData() {
  await Promise.all([
    clearOnboardingDraft(),
    clearPendingInvitation(),
    clearPendingRosterInvitation(),
  ]);
  bindSentryActor(null);
}

/** The HTTP boundary knows which session sent the rejected request. */
export async function onProductUnauthorizedFor(rejectedToken: string): Promise<void> {
  if (await clearSessionIfCurrent(rejectedToken)) await clearSessionData();
}

/** A delayed remote sign-out must not end a session opened in the meantime. */
export async function logout(showLogin: () => void): Promise<RemoteSignOutResult> {
  const session = await getSession();
  if (!session) {
    await clearSession();
    await clearSessionData();
    showLogin();
    return { ok: true };
  }
  const remote = await signOutRemote(session.token);
  if (await clearSessionIfCurrent(session.token)) {
    await clearSessionData();
    showLogin();
  }
  return remote;
}
