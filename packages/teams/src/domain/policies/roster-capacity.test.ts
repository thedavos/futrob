import { describe, expect, it } from "vite-plus/test";
import { resolveMaxRosterSize } from "./roster-capacity.ts";

describe("resolveMaxRosterSize", () => {
  it("uses the competition override when present", () => {
    expect(resolveMaxRosterSize(16)).toBe(16);
  });

  it("treats zero as an explicit (degenerate) override", () => {
    expect(resolveMaxRosterSize(0)).toBe(0);
  });
});
