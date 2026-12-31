import type {
  CompleteInvitationOnboardingRequest,
  CompleteInvitationOnboardingResponse,
  CompleteOrganizationOnboardingRequest,
  CompleteOrganizationOnboardingResponse,
  CompletePlayerOnboardingRequest,
  CompletePlayerOnboardingResponse,
  ExternalClubDto,
  InspectCompetitionInvitationRequest,
  InspectCompetitionInvitationResponse,
  SearchClubsQueryInput,
} from "@futrob/api-contracts";
import { identityBrowserClient } from "@/modules/identity/presentation/identity-browser-client.ts";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { gameDataBrowserClient } from "@/modules/game-data/presentation/game-data-browser-client.ts";

export interface OnboardingGateway {
  checkOrganizationName(input: { readonly name: string }): Promise<{ readonly available: boolean }>;
  saveProgress: typeof identityBrowserClient.saveOnboardingProgress;
  createOrganization(
    input: CompleteOrganizationOnboardingRequest,
  ): Promise<CompleteOrganizationOnboardingResponse>;
  acceptInvitation(
    input: CompleteInvitationOnboardingRequest,
  ): Promise<CompleteInvitationOnboardingResponse>;
  inspectCompetitionInvitation(
    input: InspectCompetitionInvitationRequest,
  ): Promise<InspectCompetitionInvitationResponse>;
  completePlayer(
    input: CompletePlayerOnboardingRequest,
  ): Promise<Pick<CompletePlayerOnboardingResponse, "externalClubAssociation">>;
  searchExternalClubs(
    input: SearchClubsQueryInput,
    options?: { readonly signal?: AbortSignal },
  ): Promise<readonly ExternalClubDto[]>;
  /** Email goes out in the language the person reads the app in, kept with their account. */
  saveEmailLanguage(locale: Locale): Promise<void>;
}

export const browserOnboardingGateway: OnboardingGateway = {
  checkOrganizationName: (input) => identityBrowserClient.checkOrganizationName(input),
  saveProgress: (input) => identityBrowserClient.saveOnboardingProgress(input),
  createOrganization: (input) => identityBrowserClient.completeOrganizationOnboarding(input),
  acceptInvitation: (input) => identityBrowserClient.completeInvitationOnboarding(input),
  inspectCompetitionInvitation: (input) =>
    identityBrowserClient.inspectCompetitionInvitation(input),
  completePlayer: (input) => identityBrowserClient.completePlayerOnboarding(input),
  async searchExternalClubs(input, options) {
    const result = await gameDataBrowserClient.searchClubs(input, options);
    if (!result.isOk()) {
      throw result.error;
    }
    return result.value.clubs;
  },
  async saveEmailLanguage(locale) {
    const { email } = browserSdkClient();
    const current = await email.getPreferences();
    if (current.locale === locale) return;
    await email.savePreferences({ locale, nonCriticalEmail: current.nonCriticalEmail });
  },
};
