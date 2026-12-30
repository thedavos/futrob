import { describe, expect, it } from "vite-plus/test";
import { GAME_PLATFORM } from "@futrob/shared-kernel";
import { playerAccountFromDraft, type OnboardingDraft } from "./onboarding-draft.ts";
import {
  validCompleteAccount,
  validOptionalAccount,
  validOrganizationName,
} from "./onboarding-draft-validators.ts";

function draft(patch: Partial<OnboardingDraft> = {}): OnboardingDraft {
  return {
    organizationName: "",
    organizationTimeZone: "UTC",
    organizationAccountStep: false,
    invitationToken: "",
    invitationPreview: null,
    gameAccountIdentifier: "",
    platform: null,
    selectedExternalClub: null,
    joiningCompetitionId: null,
    playerPlus: false,
    pendingOrganizationInvitationToken: null,
    ...patch,
  };
}

describe("validOrganizationName", () => {
  it("accepts trimmed names within 120 characters", () => {
    expect(validOrganizationName("Liga Norte")).toBe(true);
    expect(validOrganizationName("  Liga Norte  ")).toBe(true);
  });

  it("rejects empty and overlong names", () => {
    expect(validOrganizationName("")).toBe(false);
    expect(validOrganizationName("   ")).toBe(false);
    expect(validOrganizationName("x".repeat(121))).toBe(false);
  });
});

describe("validCompleteAccount / validOptionalAccount", () => {
  const complete = draft({
    gameAccountIdentifier: "gamer23",
    platform: GAME_PLATFORM.PLAYSTATION,
  });

  it("requires identifier and platform for a complete account", () => {
    expect(validCompleteAccount(complete)).toBe(true);
    expect(validCompleteAccount(draft({ gameAccountIdentifier: "gamer23" }))).toBe(false);
    expect(validCompleteAccount(draft({ platform: GAME_PLATFORM.PC }))).toBe(false);
    expect(playerAccountFromDraft(complete)).toEqual({
      identifier: "gamer23",
      platform: "playstation",
      gameEdition: "fc27",
    });
  });

  it("treats a fully empty account as optional-valid", () => {
    expect(validOptionalAccount(draft())).toBe(true);
    expect(playerAccountFromDraft(draft())).toBeNull();
  });

  it("rejects a partial account for optional validation", () => {
    expect(validOptionalAccount(draft({ gameAccountIdentifier: "gamer23" }))).toBe(false);
  });

  it("accepts a complete account as optional-valid", () => {
    expect(validOptionalAccount(complete)).toBe(true);
  });
});
