import { getFutrobClient } from "@/modules/api/futrob-client";
import { FutrobApiError } from "@futrob/sdk";
import { getSession } from "./session-store";
import { LOGIN_ROUTE, resolveSessionGate } from "./session-gate";

import { savePendingRosterInvitation, clearPendingRosterInvitation } from "./onboarding-draft";

export async function acceptRosterInvitationLink(token: string): Promise<string> {
  if (!token.trim()) throw new Error("Missing invitation token");
  // Bootstrap may clear a revoked session and its drafts. Persist this new link afterwards.
  const gate = await resolveSessionGate();
  await savePendingRosterInvitation(token);
  if (gate.kind === "error") throw new Error("Session unavailable");
  if (gate.kind !== "ready") return gate.route;
  try {
    await getFutrobClient().teams.rosterInvitations.accept({ token });
  } catch (error) {
    if (!(error instanceof FutrobApiError) || error.status !== 401 || (await getSession()))
      throw error;
    await savePendingRosterInvitation(token);
    return LOGIN_ROUTE;
  }
  await clearPendingRosterInvitation();
  return "/player";
}
