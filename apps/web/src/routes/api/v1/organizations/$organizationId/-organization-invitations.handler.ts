import {
  listOrganizationInvitationsQuerySchema,
  listOrganizationInvitationsResponseSchema,
  type ListOrganizationInvitationsQuery,
  type ListOrganizationInvitationsResponse,
} from "@futrob/api-contracts";
import {
  productApiBffErrorResponse,
  productApiBffErrorResponseForError,
} from "@/context/create-authenticated-product-api-client.ts";
import {
  apiErrorResponse,
  jsonResponse,
  queryRecord,
} from "@/shared/infrastructure/http/api-response.ts";

export async function handleListOrganizationInvitationsRequest(
  request: Request,
  deps: {
    readonly list: (
      query: ListOrganizationInvitationsQuery,
    ) => Promise<ListOrganizationInvitationsResponse>;
  },
): Promise<Response> {
  try {
    const query = listOrganizationInvitationsQuerySchema.safeParse(
      queryRecord(new URL(request.url)),
    );
    if (!query.success)
      return apiErrorResponse(400, {
        code: "api.validation_error",
        messageKey: "errors.api.validation_error",
        details: { issues: query.error.issues },
      });
    return jsonResponse(
      listOrganizationInvitationsResponseSchema.parse(await deps.list(query.data)),
    );
  } catch (error) {
    if (!(error instanceof Error)) return productApiBffErrorResponse({ kind: "unexpected" });
    return productApiBffErrorResponseForError(error);
  }
}

export async function handleRevokeOrganizationInvitationRequest(deps: {
  readonly revoke: () => Promise<void>;
}): Promise<Response> {
  try {
    await deps.revoke();
    return new Response(null, { status: 204 });
  } catch (error) {
    if (!(error instanceof Error)) return productApiBffErrorResponse({ kind: "unexpected" });
    return productApiBffErrorResponseForError(error);
  }
}
