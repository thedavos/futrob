import type { MyEntryInvitationDto } from "@futrob/api-contracts";

export type EntryInvitationDisplayStatus = MyEntryInvitationDto["status"] | "expired";

/**
 * What a competition invitation's status means at `now`. The API keeps an unanswered one as
 * `pending` after its deadline, when nobody can answer it any more.
 */
export function entryInvitationDisplayStatus(
  invitation: Pick<MyEntryInvitationDto, "status" | "expiresAt">,
  now: Date,
): EntryInvitationDisplayStatus {
  const { expiresAt, status } = invitation;
  return status === "pending" &&
    expiresAt !== null &&
    new Date(expiresAt).getTime() <= now.getTime()
    ? "expired"
    : status;
}
