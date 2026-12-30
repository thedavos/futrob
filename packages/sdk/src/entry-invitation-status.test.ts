import { expect, it } from "vite-plus/test";
import { entryInvitationDisplayStatus } from "./entry-invitation-status.ts";

const expiresAt = "2026-10-15T12:00:00.000Z";
const before = new Date("2026-10-15T11:59:59.999Z");
const deadline = new Date(expiresAt);

it.each([
  ["pending", expiresAt, before, "pending"],
  ["pending", expiresAt, deadline, "expired"],
  ["pending", null, deadline, "pending"],
  ["accepted", expiresAt, deadline, "accepted"],
] as const)("shows a %s invitation expiring at %s", (status, expiry, now, shown) => {
  expect(entryInvitationDisplayStatus({ status, expiresAt: expiry }, now)).toBe(shown);
});
