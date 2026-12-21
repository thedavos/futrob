import { createServerFn } from "@tanstack/react-start";
import {
  getClubResponseSchema,
  playerExternalClubSelectionInputSchema,
  type AccountDeletionStatusDto,
  type ExternalClubDto,
  type OnboardingStatusDto,
  type PostAuthDestinationDto,
} from "@futrob/api-contracts";
import { recordOnboardingEntry } from "./record-onboarding-entry.ts";
import { withAuthenticatedProductApi } from "@/context/with-authenticated-product-api.server.ts";

export interface OnboardingAccount {
  readonly actorId: string;
  readonly checkedAt: number;
  readonly status: AccountDeletionStatusDto;
}

export interface OnboardingBootstrap {
  readonly status: OnboardingStatusDto;
  readonly destination: PostAuthDestinationDto | null;
  readonly account: OnboardingAccount | null;
}

export const getOnboardingBootstrap = createServerFn({ method: "GET" }).handler(
  async (): Promise<OnboardingBootstrap> =>
    withAuthenticatedProductApi(async ({ client, actorId }) => {
      // Both reads share the authenticated request. A failed preload leaves the gate
      // closed until its regular browser query succeeds or offers a retry.
      const checkedAt = Date.now();
      const account = client.identity
        .getAccountDeletion()
        .then((status) => ({ actorId, checkedAt, status }))
        .catch(() => null);
      const status = await client.identity.getOnboardingStatus();
      if (!status.completed) {
        await recordOnboardingEntry(status, (input) =>
          client.identity.saveOnboardingProgress(input),
        );
        return { status, destination: null, account: await account };
      }

      const { destination } = await client.organizations.resolvePostAuthDestination();
      return { status, destination, account: null };
    }),
);

/** The club a landing link hands to onboarding, read for the signed-in actor. */
export const getOnboardingHandoffClub = createServerFn({ method: "GET" })
  .validator(playerExternalClubSelectionInputSchema)
  .handler(async ({ data }): Promise<ExternalClubDto> =>
    withAuthenticatedProductApi(async ({ client }) =>
      getClubResponseSchema.parse(
        await client.gameData.clubs.retrieve(data.externalClubId, {
          providerKey: data.providerKey,
          platform: data.platform,
          gameEdition: data.gameEdition,
        }),
      ),
    ),
  );
