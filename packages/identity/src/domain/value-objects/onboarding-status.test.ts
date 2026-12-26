import { describe, expect, it } from "vite-plus/test";
import { isOnboardingStepAllowed } from "./onboarding-status.ts";

describe("isOnboardingStepAllowed", () => {
  it("only allows intention before a path is chosen", () => {
    expect(isOnboardingStepAllowed(null, "intention")).toBe(true);
    for (const step of ["organization", "invitation", "game-account", "club", "review"] as const) {
      expect(isOnboardingStepAllowed(null, step)).toBe(false);
    }
  });

  it.each([
    ["organization", ["intention", "organization", "game-account", "review"]],
    ["invitation", ["intention", "invitation", "game-account", "review"]],
    ["player", ["intention", "game-account", "club", "review"]],
  ] as const)("allows exactly the declared steps for the %s path", (path, allowedSteps) => {
    const allSteps = [
      "intention",
      "organization",
      "invitation",
      "game-account",
      "club",
      "review",
    ] as const;
    for (const step of allSteps) {
      expect(isOnboardingStepAllowed(path, step)).toBe(
        allowedSteps.some((allowed) => allowed === step),
      );
    }
  });
});
