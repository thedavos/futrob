import type { OrganizationInvitationStatusDto } from "@futrob/api-contracts";
import type { InvitationListPosition } from "@futrob/organizations";
import { z } from "zod";

const cursorSchema = z.object({
  status: z.string(),
  createdAt: z.string().datetime(),
  id: z.string().min(1),
});

/** Bound to its status, so a cursor from one tab cannot skip rows in another. */
export function encodeInvitationCursor(
  position: InvitationListPosition,
  status: OrganizationInvitationStatusDto,
): string {
  return Buffer.from(
    JSON.stringify({ status, createdAt: position.createdAt.toISOString(), id: position.id }),
  ).toString("base64url");
}

/** `null` when the cursor is malformed or was issued for another status. */
export function decodeInvitationCursor(
  cursor: string,
  status: OrganizationInvitationStatusDto,
): InvitationListPosition | null {
  let decoded: unknown;
  try {
    decoded = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  const parsed = cursorSchema.safeParse(decoded);
  if (!parsed.success || parsed.data.status !== status) return null;
  return { createdAt: new Date(parsed.data.createdAt), id: parsed.data.id };
}
