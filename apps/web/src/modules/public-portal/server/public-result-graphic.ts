import {
  getPublicResultGraphicQuerySchema,
  publicCompetitionKeySchema,
  publicOrganizationSlugSchema,
  publicResultRefSchema,
  publicFixtureRefSchema,
  publicTableRefSchema,
  publicTeamRefSchema,
  REQUEST_ID_HEADER,
} from "@futrob/api-contracts";
import { createFutrobClient } from "@futrob/sdk";
import { z } from "zod";
import { resolveProductApiBaseUrl } from "@/context/product-api-client.ts";
import { productApiBffErrorResponseForError } from "@/context/product-api-bff-error-response.ts";
import { apiErrorResponse, queryRecord } from "@/shared/infrastructure/http/api-response.ts";
import { createBffRequestCorrelation } from "@/shared/infrastructure/http/request-correlation.ts";
import { BFF_RATE_LIMIT_POLICY } from "@/shared/infrastructure/rate-limit/bff-rate-limiter.ts";
import { enforceBffRateLimit } from "@/shared/infrastructure/rate-limit/enforce-bff-rate-limit.ts";

const address = z
  .object({
    organizationSlug: publicOrganizationSlugSchema,
    competitionKey: publicCompetitionKeySchema,
  })
  .and(
    z.union([
      z.object({ resultRef: publicResultRefSchema }),
      z.object({ fixtureRef: publicFixtureRefSchema }),
      z.object({ championRef: publicTeamRefSchema }),
      z.object({ tableRef: publicTableRefSchema }),
    ]),
  );

const socialQuery = getPublicResultGraphicQuerySchema
  .omit({ format: true })
  .transform((q) => ({ ...q, format: "social" as const }));

export async function handlePublicResultGraphic(
  request: Request,
  params: z.input<typeof address>,
  mode: "api" | "social" = "api",
) {
  const { requestId } = createBffRequestCorrelation(request);
  const ref = address.safeParse(params);
  const schema = mode === "social" ? socialQuery : getPublicResultGraphicQuerySchema;
  const query = schema.safeParse(queryRecord(new URL(request.url)));
  const invalid = () =>
    apiErrorResponse(
      400,
      { code: "api.validation_error", messageKey: "errors.api.validation_error" },
      requestId,
    );
  if (!ref.success || !query.success) return invalid();
  try {
    const rejection = await enforceBffRateLimit({
      request,
      requestId,
      actorId: null,
      policy: BFF_RATE_LIMIT_POLICY.publicResultGraphic,
    });
    if (rejection) return rejection;
    // Public API reads never forward viewer credentials. Only the rate limiter is service-authenticated.
    const client = createFutrobClient({
      baseUrl: resolveProductApiBaseUrl(),
      createRequestId: () => requestId,
      signal: request.signal,
      timeoutMs: 10000,
    });
    const target = ref.data;
    const api = client.publicPortal;
    const { locale, v, format } = query.data;
    const read = () => {
      if ("resultRef" in target) return api.getResultGraphic(target, target.resultRef, query.data);
      if (format === "social") return null;
      const portrait = { locale, v, format } as const;
      if ("championRef" in target)
        return api.getChampionGraphic(target, target.championRef, portrait);
      if ("tableRef" in target) return api.getStandingsGraphic(target, target.tableRef, portrait);
      return api.getFixtureGraphic(target, target.fixtureRef, portrait);
    };
    const bytes = await read();
    if (!bytes) return invalid();
    return new Response(bytes, {
      headers: {
        "content-type": "image/png",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        [REQUEST_ID_HEADER]: requestId,
      },
    });
  } catch (error) {
    return productApiBffErrorResponseForError(
      error instanceof Error ? error : new Error("Graphic unavailable"),
      requestId,
    );
  }
}
