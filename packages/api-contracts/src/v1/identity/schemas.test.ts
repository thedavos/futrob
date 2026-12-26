import { describe, expect, it } from "vite-plus/test";

import { saveOnboardingProgressRequestSchema } from "./schemas.ts";

describe("identity onboarding step contract", () => {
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
