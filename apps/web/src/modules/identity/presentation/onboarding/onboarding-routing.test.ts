import { describe, expect, it } from "vite-plus/test";
import { isOnboardingPathname } from "./onboarding-routing.ts";

describe("onboarding routing", () => {
  it("recognizes onboarding pathnames only", () => {
    expect(isOnboardingPathname("/onboarding")).toBe(true);
    expect(isOnboardingPathname("/onboarding/")).toBe(true);
    expect(isOnboardingPathname("/onboarding/intention")).toBe(true);
    expect(isOnboardingPathname("/player")).toBe(false);
    expect(isOnboardingPathname("/orgs/abc")).toBe(false);
  });
});
