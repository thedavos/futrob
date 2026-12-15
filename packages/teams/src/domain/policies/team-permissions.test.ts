import { describe, expect, it } from "vite-plus/test";
import { TEAM_PERMISSIONS } from "./team-permissions.ts";

describe("team permissions", () => {
  it("exposes unique permission strings", () => {
    expect(new Set(TEAM_PERMISSIONS).size).toBe(TEAM_PERMISSIONS.length);
  });
});
