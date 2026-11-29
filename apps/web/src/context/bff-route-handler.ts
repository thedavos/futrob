import type { z } from "zod";
import {
  createAuthenticatedProductApiClient,
  productApiBffErrorResponse,
  productApiBffErrorResponseForError,
} from "@/context/create-authenticated-product-api-client.ts";
import {
  apiErrorResponse,
  jsonResponse,
  type JsonSerializable,
} from "@/shared/infrastructure/http/api-response.ts";
import { createBffRequestCorrelation } from "@/shared/infrastructure/http/request-correlation.ts";

export type AuthenticatedBffContext = Awaited<
  ReturnType<typeof createAuthenticatedProductApiClient>
>;

export interface BffHandlerDeps {
  readonly createClient?: typeof createAuthenticatedProductApiClient;
}

/**
 * Shared wrapper for thin authenticated BFF routes (`apps/web/src/routes/api/v1/*`):
 * correlates request ID, authenticates via `apps/auth`, parses the response contract,
 * and maps every downstream/auth/unexpected error uniformly.
 */
export async function handleAuthenticatedBff<TResponse extends JsonSerializable>(
  request: Request,
  options: {
    readonly responseSchema: z.ZodType<TResponse>;
    readonly status?: number;
    readonly execute: (context: AuthenticatedBffContext) => Promise<TResponse>;
  },
  deps: BffHandlerDeps = {},
): Promise<Response> {
  const { requestId } = createBffRequestCorrelation(request);
  const createClient = deps.createClient ?? createAuthenticatedProductApiClient;
  try {
    const context = await createClient(request, requestId);
    const payload = options.responseSchema.parse(await options.execute(context));
    return jsonResponse(payload, options.status ?? 200);
  } catch (error) {
    if (!(error instanceof Error)) {
      return productApiBffErrorResponse({ kind: "unexpected" }, requestId);
    }
    return productApiBffErrorResponseForError(error, requestId);
  }
}

/**
 * Shared wrapper for thin authenticated BFF mutation routes with a JSON body:
 * validates the body with `apiErrorResponse(400, ...)` (`Cache-Control: no-store`)
 * before invoking the product API.
 */
export async function handleAuthenticatedBffWithBody<TBody, TResponse extends JsonSerializable>(
  request: Request,
  options: {
    readonly bodySchema: z.ZodType<TBody>;
    readonly responseSchema: z.ZodType<TResponse>;
    readonly status?: number;
    /** Omit Zod issue details on sensitive credential payloads such as account deletion. */
    readonly includeValidationIssues?: boolean;
    readonly execute: (context: AuthenticatedBffContext, body: TBody) => Promise<TResponse>;
  },
  deps: BffHandlerDeps = {},
): Promise<Response> {
  const { requestId } = createBffRequestCorrelation(request);
  const createClient = deps.createClient ?? createAuthenticatedProductApiClient;
  try {
    const context = await createClient(request, requestId);
    const raw: unknown = await request.json().catch(() => null);
    const parsed = options.bodySchema.safeParse(raw);
    if (!parsed.success) {
      return apiErrorResponse(
        400,
        {
          code: "api.validation_error",
          messageKey: "errors.api.validation_error",
          details:
            options.includeValidationIssues === false ? undefined : { issues: parsed.error.issues },
        },
        requestId,
      );
    }
    const payload = options.responseSchema.parse(await options.execute(context, parsed.data));
    return jsonResponse(payload, options.status ?? 200);
  } catch (error) {
    if (!(error instanceof Error)) {
      return productApiBffErrorResponse({ kind: "unexpected" }, requestId);
    }
    return productApiBffErrorResponseForError(error, requestId);
  }
}
