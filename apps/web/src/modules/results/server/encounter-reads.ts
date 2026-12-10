import {
  encounterViewReadSchema,
  listCompetitionDisputesQuerySchema,
  listCompetitionDisputesResponseSchema,
  listCompetitionEncountersQuerySchema,
  listCompetitionEncountersReadSchema,
  listEncounterCandidatesReadSchema,
} from "@futrob/api-contracts";
import type { FutrobClient } from "@futrob/sdk";
import {
  productApiBffErrorResponse,
  productApiBffErrorResponseForError,
} from "@/context/product-api-bff-error-response.ts";
import {
  apiErrorResponse,
  jsonResponse,
  queryRecord,
  type JsonSerializable,
} from "@/shared/infrastructure/http/api-response.ts";

/** Resolves the session actor and a product API client that speaks for it. */
export type ConnectProductApi = (request: Request) => Promise<{ readonly client: FutrobClient }>;

type EncounterScope = Readonly<{ organizationId: string; encounterId: string }>;

/** The Encounter page header and slots, read as the session actor. */
export function handleGetEncounterView(
  request: Request,
  scope: EncounterScope,
  connect: ConnectProductApi,
): Promise<Response> {
  return respond(async () => {
    const { client } = await connect(request);
    return encounterViewReadSchema.parse(
      await client.encounters.getView(scope.organizationId, scope.encounterId),
    );
  });
}

/** The competition's Encounters the session actor may open. */
export async function handleListCompetitionEncounters(
  request: Request,
  scope: Readonly<{ organizationId: string; competitionId: string }>,
  connect: ConnectProductApi,
): Promise<Response> {
  const parsed = listCompetitionEncountersQuerySchema.safeParse(queryRecord(new URL(request.url)));
  if (!parsed.success) {
    return apiErrorResponse(400, {
      code: "api.validation_error",
      messageKey: "errors.api.validation_error",
      details: { issues: parsed.error.issues },
    });
  }
  return respond(async () => {
    const { client } = await connect(request);
    return listCompetitionEncountersReadSchema.parse(
      await client.encounters.listByCompetition(
        scope.organizationId,
        scope.competitionId,
        parsed.data,
      ),
    );
  });
}

/** The competition's dispute queue, read as the session actor; operators only. */
export async function handleListCompetitionDisputes(
  request: Request,
  scope: Readonly<{ organizationId: string; competitionId: string }>,
  connect: ConnectProductApi,
): Promise<Response> {
  const parsed = listCompetitionDisputesQuerySchema.safeParse(queryRecord(new URL(request.url)));
  if (!parsed.success) {
    return apiErrorResponse(400, {
      code: "api.validation_error",
      messageKey: "errors.api.validation_error",
      details: { issues: parsed.error.issues },
    });
  }
  return respond(async () => {
    const { client } = await connect(request);
    return listCompetitionDisputesResponseSchema.parse(
      await client.results.listCompetitionDisputes(
        scope.organizationId,
        scope.competitionId,
        parsed.data,
      ),
    );
  });
}

/** EA matches that could fill the Encounter's slots; reading them selects nothing. */
export function handleListEncounterCandidates(
  request: Request,
  scope: Readonly<{ encounterId: string }>,
  connect: ConnectProductApi,
): Promise<Response> {
  return respond(async () => {
    const { client } = await connect(request);
    return listEncounterCandidatesReadSchema.parse(
      await client.results.listEncounterCandidates(scope.encounterId),
    );
  });
}

async function respond(load: () => Promise<JsonSerializable>): Promise<Response> {
  try {
    return jsonResponse(await load());
  } catch (error) {
    if (!(error instanceof Error)) return productApiBffErrorResponse({ kind: "unexpected" });
    return productApiBffErrorResponseForError(error);
  }
}
