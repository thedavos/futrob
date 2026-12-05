import {
  accessGrantSchema,
  deleteAccessGrantQuerySchema,
  listAccessGrantsQuerySchema,
  listAccessGrantsResponseSchema,
  upsertAccessGrantRequestSchema,
  type AccessGrantDto,
  type ListAccessGrantsQuery,
  type ListAccessGrantsResponse,
  type UpsertAccessGrantRequest,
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
import type { z } from "zod";

type DeleteAccessGrantQuery = ReturnType<typeof deleteAccessGrantQuerySchema.parse>;

function validationError(issues: readonly z.core.$ZodIssue[]): Response {
  return apiErrorResponse(400, {
    code: "api.validation_error",
    messageKey: "errors.api.validation_error",
    details: { issues },
  });
}

function failure(error: Error | null): Response {
  if (!error) return productApiBffErrorResponse({ kind: "unexpected" });
  return productApiBffErrorResponseForError(error);
}

export async function handleListAccessGrantsRequest(
  request: Request,
  deps: { readonly load: (query: ListAccessGrantsQuery) => Promise<ListAccessGrantsResponse> },
): Promise<Response> {
  try {
    const query = listAccessGrantsQuerySchema.safeParse(queryRecord(new URL(request.url)));
    if (!query.success) return validationError(query.error.issues);
    return jsonResponse(listAccessGrantsResponseSchema.parse(await deps.load(query.data)));
  } catch (error) {
    return failure(error instanceof Error ? error : null);
  }
}

export async function handleUpsertAccessGrantRequest(
  request: Request,
  deps: { readonly upsert: (input: UpsertAccessGrantRequest) => Promise<AccessGrantDto> },
): Promise<Response> {
  try {
    const body = upsertAccessGrantRequestSchema.safeParse(await request.json().catch(() => null));
    if (!body.success) return validationError(body.error.issues);
    return jsonResponse(accessGrantSchema.parse(await deps.upsert(body.data)));
  } catch (error) {
    return failure(error instanceof Error ? error : null);
  }
}

export async function handleDeleteAccessGrantRequest(
  request: Request,
  deps: { readonly remove: (query: DeleteAccessGrantQuery) => Promise<void> },
): Promise<Response> {
  try {
    const query = deleteAccessGrantQuerySchema.safeParse(queryRecord(new URL(request.url)));
    if (!query.success) return validationError(query.error.issues);
    await deps.remove(query.data);
    return new Response(null, { status: 204 });
  } catch (error) {
    return failure(error instanceof Error ? error : null);
  }
}
