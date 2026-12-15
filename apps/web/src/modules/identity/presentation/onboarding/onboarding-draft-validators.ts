import type { OnboardingDraft } from "./onboarding-draft.ts";

export function validOrganizationName(value: string): boolean {
  const length = value.trim().length;
  return length > 0 && length <= 120;
}

export function validCompleteAccount(draft: OnboardingDraft): boolean {
  return Boolean(draft.gameAccountIdentifier.trim() && draft.platform);
}

export function validOptionalAccount(draft: OnboardingDraft): boolean {
  const empty = !draft.gameAccountIdentifier.trim() && !draft.platform;
  return empty || validCompleteAccount(draft);
}
