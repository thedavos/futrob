import type { Permission } from "@futrob/shared-kernel";

/** Pure check against a server-resolved allowed set. Fail-closed when absent. */
export function can(allowed: ReadonlySet<string>, permission: Permission): boolean {
  return allowed.has(permission);
}
