import {
  acceptInvitationRequestSchema,
  type RedeemInvitationResponse,
} from "@futrob/api-contracts";
import {
  createAuthenticatedProductApiClient,
  productApiBffErrorResponse,
  productApiBffErrorResponseForError,
} from "@/context/create-authenticated-product-api-client.ts";
import { apiErrorResponse, jsonResponse } from "@/shared/infrastructure/http/api-response.ts";
import { runRateLimitedBffRequest } from "@/shared/infrastructure/rate-limit/bff-rate-limit-guard.ts";
import { BFF_RATE_LIMIT_POLICY } from "@/shared/infrastructure/rate-limit/bff-rate-limiter.ts";
import { enforceBffRateLimit } from "@/shared/infrastructure/rate-limit/enforce-bff-rate-limit.ts";

export interface AcceptInvitationBffDeps {
  readonly authenticate: typeof createAuthenticatedProductApiClient;
  readonly enforce: typeof enforceBffRateLimit;
}

const defaultDeps: AcceptInvitationBffDeps = {
  authenticate: createAuthenticatedProductApiClient,
  enforce: enforceBffRateLimit,
};

export async function handleAcceptInvitationBff(
  request: Request,
  deps: AcceptInvitationBffDeps = defaultDeps,
): Promise<Response> {
  try {
    return await runRateLimitedBffRequest({
      request,
      policy: BFF_RATE_LIMIT_POLICY.invitationAccept,
      authenticate: () => deps.authenticate(request),
      enforce: deps.enforce,
      next: async ({ client }) => {
        const parsed = acceptInvitationRequestSchema.safeParse(
          await request.json().catch(() => null),
        );
        if (!parsed.success) {
          return apiErrorResponse(400, {
            code: "api.validation_error",
            messageKey: "errors.api.validation_error",
            details: { issues: parsed.error.issues },
          });
        }
        const redeemed: RedeemInvitationResponse = await client.organizations.redeemInvitation(
          parsed.data,
        );
        return jsonResponse(redeemed);
      },
    });
  } catch (error) {
    if (!(error instanceof Error)) {
      return productApiBffErrorResponse({ kind: "unexpected" });
    }
    return productApiBffErrorResponseForError(error);
  }
}
