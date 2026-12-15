import { describe, expect, it } from "vite-plus/test";

import { onboardingStepSchema, saveOnboardingProgressRequestSchema } from "./schemas.ts";

describe("identity onboarding step contract", () => {
  it("rejects the retired game and team steps", () => {
    expect(onboardingStepSchema.safeParse("game").success).toBe(false);
    expect(onboardingStepSchema.safeParse("team").success).toBe(false);
    expect(
      saveOnboardingProgressRequestSchema.safeParse({ path: "player", currentStep: "team" })
        .success,
    ).toBe(false);
  });

  it("accepts progress only for steps of the chosen path", () => {
    expect(
      saveOnboardingProgressRequestSchema.safeParse({ path: null, currentStep: "intention" })
        .success,
    ).toBe(true);
    expect(
      saveOnboardingProgressRequestSchema.safeParse({ path: null, currentStep: "review" }).success,
    ).toBe(false);
    expect(
      saveOnboardingProgressRequestSchema.safeParse({ path: "invitation", currentStep: "club" })
        .success,
    ).toBe(false);
  });
});
