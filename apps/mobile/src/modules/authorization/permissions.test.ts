import { describe, expect, it } from "vite-plus/test";
import type { EffectiveAccessDto } from "@futrob/api-contracts";
import { MOBILE_PERMISSION, allowedPermissionSet, scopeForDestination } from "./permissions.ts";

const withHome = {
  actorId: "actor-1",
  scope: { organizationId: "org-1" },
  roles: [],
  permissions: [
    {
      permission: MOBILE_PERMISSION.organizationsRead,
      allowed: true,
      decidedAt: "organization",
    },
  ],
} satisfies EffectiveAccessDto;

const withoutHome = {
  ...withHome,
  permissions: [
    {
      permission: MOBILE_PERMISSION.organizationsRead,
      allowed: false,
      decidedAt: "organization",
    },
  ],
} satisfies EffectiveAccessDto;

describe("mobile EffectiveAccess helpers", () => {
  it("requests the exact destination scope", () => {
    expect(scopeForDestination({ kind: "player" })).toEqual({});
    expect(scopeForDestination({ kind: "organization", organizationId: "org-1" })).toEqual({
      organizationId: "org-1",
    });
    expect(
      scopeForDestination({
        kind: "competition",
        organizationId: "org-1",
        competitionId: "comp-2",
      }),
    ).toEqual({ organizationId: "org-1", competitionId: "comp-2" });
  });
  it("only grants explicitly allowed permissions", () => {
    expect([...allowedPermissionSet(withHome)]).toEqual([MOBILE_PERMISSION.organizationsRead]);
    expect(allowedPermissionSet(withoutHome).size).toBe(0);
    expect(allowedPermissionSet(undefined).size).toBe(0);
  });
});
