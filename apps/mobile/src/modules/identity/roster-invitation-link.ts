import { getFutrobClient } from "@/modules/api/futrob-client";
import { resolveSessionGate } from "./session-gate";

import { savePendingRosterInvitation, clearPendingRosterInvitation } from "./onboarding-draft";

export async function acceptRosterInvitationLink(token: string): Promise<string> {
  if (!token.trim()) throw new Error("Missing invitation token");
  await savePendingRosterInvitation(token);
  const gate = await resolveSessionGate();
  if (gate.kind === "error") throw new Error("Session unavailable");
  if (gate.kind !== "ready") return gate.route;
  await getFutrobClient().teams.rosterInvitations.accept({ token });
  await clearPendingRosterInvitation();
  return "/player";
}
