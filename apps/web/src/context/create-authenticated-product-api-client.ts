import type { RequestId } from "@futrob/api-contracts";
import { parseAppEnv } from "@/config/env.ts";
import {
  createProductApiClient,
  createServiceProductApiClient,
} from "@/context/product-api-client.ts";
import { authServiceFromBindings } from "@/modules/identity/server/auth-proxy.ts";
import { resolveAuthenticatedRequestSession } from "@/modules/identity/server/authenticated-request-actor.ts";
import { getWorkerBindings } from "@/modules/identity/server/worker-bindings.ts";
import { createBffRequestCorrelation } from "@/shared/infrastructure/http/request-correlation.ts";

export {
  classifyProductApiBffError,
  productApiBffErrorResponse,
  productApiBffErrorResponseForError,
} from "@/context/product-api-bff-error-response.ts";

export class ProductApiBffMisconfiguredError extends Error {
  readonly code = "product_api.bff_misconfigured" as const;

  constructor(message: string) {
    super(message);
    this.name = "ProductApiBffMisconfiguredError";
  }
}

async function resolveServiceConfig() {
  const bindings = await getWorkerBindings();
  const appEnv = parseAppEnv({
    APP_BASE_URL: bindings.APP_BASE_URL ?? process.env.APP_BASE_URL,
    BFF_SERVICE_SECRET: bindings.BFF_SERVICE_SECRET ?? process.env.BFF_SERVICE_SECRET,
    INTERNAL_JOB_SECRET: bindings.INTERNAL_JOB_SECRET ?? process.env.INTERNAL_JOB_SECRET,
  });

  if (!appEnv.BFF_SERVICE_SECRET) {
    throw new ProductApiBffMisconfiguredError(
      "BFF_SERVICE_SECRET (or INTERNAL_JOB_SECRET) is required",
    );
  }
  return { bindings, bffServiceSecret: appEnv.BFF_SERVICE_SECRET };
}

export async function createAuthenticatedProductApiClient(request: Request, requestId?: RequestId) {
  const resolvedRequestId = requestId ?? createBffRequestCorrelation(request).requestId;
  const { bindings, bffServiceSecret } = await resolveServiceConfig();

  const { actorId, userName } = await resolveAuthenticatedRequestSession({
    authService: authServiceFromBindings(bindings),
    request,
  });
  const client = createProductApiClient({
    actorId,
    internalJobSecret: bffServiceSecret,
    requestId: resolvedRequestId,
    baseUrl: bindings.FUTROB_API_BASE_URL,
    signal: request.signal,
  });

  return { client, actorId, userName, requestId: resolvedRequestId };
}

/** Product API client for a signed-out request: the BFF service secret, without an actor. */
export async function createAnonymousProductApiClient(request: Request) {
  const requestId = createBffRequestCorrelation(request).requestId;
  const { bindings, bffServiceSecret } = await resolveServiceConfig();
  const client = createServiceProductApiClient({
    internalJobSecret: bffServiceSecret,
    requestId,
    baseUrl: bindings.FUTROB_API_BASE_URL,
    signal: request.signal,
  });
  return { client, requestId };
}
