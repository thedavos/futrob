import { COMPETITION_PERMISSION } from "@futrob/competitions";
import {
  createAuthenticatedProductApiClient,
  productApiBffErrorResponse,
  productApiBffErrorResponseForError,
} from "@/context/create-authenticated-product-api-client.ts";
import { getWorkerBindings } from "@/modules/identity/server/worker-bindings.ts";
import { apiErrorResponse, jsonResponse } from "@/shared/infrastructure/http/api-response.ts";
import {
  MAX_IMAGE_BYTES,
  readImageBytes,
  storeCompetitionCover,
  type MediaBucket,
} from "@/shared/infrastructure/media/media-storage.ts";

export interface UploadCompetitionCoverDeps {
  readonly createClient: (
    request: Request,
  ) => Promise<Pick<Awaited<ReturnType<typeof createAuthenticatedProductApiClient>>, "client">>;
  readonly getBindings: () => Promise<{ readonly MEDIA_BUCKET?: MediaBucket }>;
}

/**
 * Stores a cover for whoever may update the competition. With `competitionId`, the permission is
 * asked for that competition and the key is held to its id, so its staff, who have no role in
 * the organization, can upload one without reaching another competition's file.
 */
export async function handleUploadCompetitionCover(
  request: Request,
  params: { readonly organizationId: string; readonly creationKey: string },
  deps: UploadCompetitionCoverDeps = {
    createClient: createAuthenticatedProductApiClient,
    getBindings: getWorkerBindings,
  },
): Promise<Response> {
  try {
    const declaredLength = Number(request.headers.get("content-length") ?? "0");
    if (declaredLength > MAX_IMAGE_BYTES) {
      return apiErrorResponse(413, {
        code: "media.too_large",
        messageKey: "errors.media.too_large",
      });
    }
    // A new competition has no id yet, so its cover needs the permission on the organization.
    const competitionId = new URL(request.url).searchParams.get("competitionId");
    if (competitionId !== null && !params.creationKey.startsWith(`${competitionId}-`)) {
      return apiErrorResponse(400, {
        code: "media.invalid_name",
        messageKey: "errors.media.invalid_name",
      });
    }
    const { client } = await deps.createClient(request);
    const access = await client.authorization.getEffectiveAccess(
      competitionId === null
        ? { organizationId: params.organizationId }
        : { organizationId: params.organizationId, competitionId },
      [COMPETITION_PERMISSION.update],
    );
    const allowed = access.permissions.some(
      (entry) => entry.permission === COMPETITION_PERMISSION.update && entry.allowed,
    );
    if (!allowed) {
      return apiErrorResponse(403, {
        code: "authorization.forbidden",
        messageKey: "errors.authorization.forbidden",
      });
    }
    const { MEDIA_BUCKET } = await deps.getBindings();
    if (!MEDIA_BUCKET) return productApiBffErrorResponse({ kind: "unexpected" });
    const bytes = await readImageBytes(request);
    if (bytes === null) {
      return apiErrorResponse(413, {
        code: "media.too_large",
        messageKey: "errors.media.too_large",
      });
    }
    const stored = await storeCompetitionCover({
      bucket: MEDIA_BUCKET,
      organizationId: params.organizationId,
      creationKey: params.creationKey,
      bytes,
    });
    if (!stored.ok) {
      return apiErrorResponse(stored.status, {
        code: stored.code,
        messageKey: `errors.${stored.code}`,
      });
    }
    return jsonResponse({ key: stored.key }, 201);
  } catch (error) {
    if (!(error instanceof Error)) {
      return productApiBffErrorResponse({ kind: "unexpected" });
    }
    return productApiBffErrorResponseForError(error);
  }
}
