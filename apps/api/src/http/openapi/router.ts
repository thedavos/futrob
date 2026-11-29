import { OpenAPIHono } from "@hono/zod-openapi";
import type { Env, MiddlewareHandler } from "hono";
import { validationErrorResponse } from "@/http/errors.ts";
import {
  createDirectBearerRateLimitMiddleware,
  DIRECT_BEARER_ROUTE_RATE_LIMITS,
  type DirectRateLimitOptions,
} from "@/http/middleware/direct-rate-limit.ts";
import {
  createInternalJobAuthMiddleware,
  createServiceAuthMiddleware,
  type BearerSessionVerifier,
  type ServiceAuthVariables,
} from "@/http/middleware/service-auth.ts";

export type ServiceAuthEnv = { Variables: ServiceAuthVariables };

export interface ServiceRouterAuth {
  readonly internalJobSecret: string;
  readonly bffServiceSecret?: string;
  readonly verifyBearerSession?: BearerSessionVerifier;
  readonly directRateLimit?: DirectRateLimitOptions;
}

export function resolveBffServiceSecret(
  source: Pick<ServiceRouterAuth, "internalJobSecret" | "bffServiceSecret">,
): string {
  return source.bffServiceSecret ?? source.internalJobSecret;
}

/**
 * Scopes auth (and optional direct-Bearer rate limit) middleware to the exact
 * `(method, path)` of routes registered on this router instead of `router.use("*", ...)`,
 * so mounting multiple routers at `/` on `/api/v1` never leaks one router's middleware
 * onto sibling routers.
 */
function withRouteScopedMiddleware<E extends Env>(
  router: OpenAPIHono<E>,
  middleware: MiddlewareHandler<E>,
  extraForRoute?: (method: string, openApiPath: string) => MiddlewareHandler<E> | undefined,
): OpenAPIHono<E> {
  const register = router.openapi.bind(router);
  const scopedKeys = new Set<string>();
  // SAFETY: preserves OpenAPIHono.openapi's exact overload contract while registering route-scoped auth middleware first.
  router.openapi = ((route, handler, hook) => {
    const method = route.method.toLowerCase();
    const honoPath = route.path.replaceAll(/\{([^}]+)\}/g, ":$1");
    const key = `${method} ${honoPath}`;
    if (!scopedKeys.has(key)) {
      scopedKeys.add(key);
      const extra = extraForRoute?.(method, route.path);
      // Hono dispatches HEAD to registered GET handlers while preserving c.req.method === "HEAD".
      const matchesMethod = (reqMethod: string) => {
        const normalized = reqMethod.toLowerCase();
        return normalized === method || (method === "get" && normalized === "head");
      };
      router.use(honoPath, (c, next) =>
        matchesMethod(c.req.method) ? middleware(c, next) : next(),
      );
      if (extra) {
        router.use(honoPath, (c, next) => (matchesMethod(c.req.method) ? extra(c, next) : next()));
      }
    }
    return register(route, handler, hook);
  }) as typeof router.openapi;
  return router;
}

export function createOpenApiRouter<E extends Env = Env>(): OpenAPIHono<E> {
  return new OpenAPIHono<E>({
    defaultHook: (result) => {
      if (!result.success) {
        return validationErrorResponse(result.error.issues);
      }
    },
  });
}

export function createServiceOpenApiRouter(auth: ServiceRouterAuth): OpenAPIHono<ServiceAuthEnv> {
  const router = createOpenApiRouter<ServiceAuthEnv>();
  const directRateLimit = auth.directRateLimit;
  return withRouteScopedMiddleware(
    router,
    createServiceAuthMiddleware(resolveBffServiceSecret(auth), {
      verifyBearerSession: auth.verifyBearerSession,
    }),
    directRateLimit
      ? (method, openApiPath) => {
          const policy = DIRECT_BEARER_ROUTE_RATE_LIMITS.get(`${method} ${openApiPath}`);
          return policy
            ? createDirectBearerRateLimitMiddleware(policy, directRateLimit)
            : undefined;
        }
      : undefined,
  );
}

/** Authenticated BFF routes without an actor (anonymous BFF reads, BFF rate-limit checks). */
export function createBffOpenApiRouter(
  auth: Pick<ServiceRouterAuth, "internalJobSecret" | "bffServiceSecret">,
): OpenAPIHono {
  const router = createOpenApiRouter();
  return withRouteScopedMiddleware(
    router,
    createInternalJobAuthMiddleware(resolveBffServiceSecret(auth)),
  );
}

/** Administrative / scheduled cron job routes authenticated strictly with `INTERNAL_JOB_SECRET`. */
export function createInternalOpenApiRouter(internalJobSecret: string): OpenAPIHono {
  const router = createOpenApiRouter();
  return withRouteScopedMiddleware(router, createInternalJobAuthMiddleware(internalJobSecret));
}
