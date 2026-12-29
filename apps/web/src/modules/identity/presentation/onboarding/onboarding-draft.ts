"use client";

import { DEFAULT_GAME_EDITION } from "@futrob/api-contracts";
import type {
  GamePlatformDto,
  InspectCompetitionInvitationResponse,
  PlayerExternalClubSelectionInputDto,
  PlayerGameAccountInputDto,
} from "@futrob/api-contracts";

export interface SelectedExternalClubDraft extends PlayerExternalClubSelectionInputDto {
  readonly name: string;
  readonly imageUrl: string | null;
}

export interface OnboardingDraft {
  readonly organizationName: string;
  readonly organizationTimeZone: string;
  readonly organizationAccountStep: boolean;
  readonly invitationToken: string;
  readonly invitationPreview: InspectCompetitionInvitationResponse | null;
  readonly gameAccountIdentifier: string;
  readonly platform: GamePlatformDto | null;
  readonly selectedExternalClub: SelectedExternalClubDraft | null;
  /** A competition the landing asked to join; finishing the player path opens its application. */
  readonly joiningCompetitionId: string | null;
  /** Open Player Plus billing after onboarding. Never grants access. */
  readonly playerPlus: boolean;
  /** An organization invitation link to redeem right after finishing personal onboarding. */
  readonly pendingOrganizationInvitationToken: string | null;
}

export function createEmptyDraft(): OnboardingDraft {
  return {
    organizationName: "",
    organizationTimeZone: browserTimeZone(),
    organizationAccountStep: false,
    invitationToken: "",
    invitationPreview: null,
    gameAccountIdentifier: "",
    platform: null,
    selectedExternalClub: null,
    joiningCompetitionId: null,
    playerPlus: false,
    pendingOrganizationInvitationToken: null,
  };
}

function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export function playerAccountFromDraft(draft: OnboardingDraft): PlayerGameAccountInputDto | null {
  const identifier = draft.gameAccountIdentifier.trim();
  if (!identifier || !draft.platform) return null;
  return { identifier, platform: draft.platform, gameEdition: DEFAULT_GAME_EDITION };
}

export function externalClubLocatorFromDraft(
  draft: OnboardingDraft,
): PlayerExternalClubSelectionInputDto | null {
  const selected = draft.selectedExternalClub;
  if (!selected) return null;
  return {
    providerKey: selected.providerKey,
    externalClubId: selected.externalClubId,
    platform: selected.platform,
    gameEdition: selected.gameEdition,
  };
}
