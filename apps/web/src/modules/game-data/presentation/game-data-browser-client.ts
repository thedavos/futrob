import {
  getClubQuerySchema,
  getClubResponseSchema,
  searchClubsQuerySchema,
  searchClubsResponseSchema,
  type GetClubQueryInput,
  type GetClubResponse,
  type SearchClubsQueryInput,
  type SearchClubsResponse,
  type RequestId,
} from "@futrob/api-contracts";
import { err, ok, TaggedError, type Result } from "@futrob/shared-kernel";
import { readBrowserApiError } from "@/shared/infrastructure/http/browser-api-error.ts";

export class GameDataClientError extends TaggedError("GameDataClientError")<{
  code: string;
  message: string;
  requestId?: RequestId;
  retryAfterSeconds?: number;
  status: number;
}> {}

async function searchClubsAt(
  path: string,
  input: SearchClubsQueryInput,
  options?: { readonly signal?: AbortSignal },
): Promise<Result<SearchClubsResponse, GameDataClientError>> {
  const parsed = searchClubsQuerySchema.parse(input);
  const params = new URLSearchParams({
    query: parsed.query,
    providerKey: parsed.providerKey,
    platform: parsed.platform,
    gameEdition: parsed.gameEdition,
  });

  try {
    const response = await fetch(`${path}?${params.toString()}`, {
      method: "GET",
      credentials: "include",
      headers: { Accept: "application/json" },
      signal: options?.signal,
    });
    const raw: unknown = await response.json().catch(() => null);

    if (!response.ok) {
      const error = readBrowserApiError(response, raw, "game_data.client_error");
      return err(
        new GameDataClientError({
          code: error.code,
          message: error.code,
          requestId: error.requestId,
          retryAfterSeconds: error.retryAfterSeconds,
          status: response.status,
        }),
      );
    }

    const body = searchClubsResponseSchema.safeParse(raw);
    if (!body.success) {
      return err(
        new GameDataClientError({
          code: "game_data.client_schema_error",
          message: "Invalid club search response",
          status: response.status,
        }),
      );
    }

    return ok(body.data);
  } catch (cause) {
    if (options?.signal?.aborted || (cause instanceof Error && cause.name === "AbortError")) {
      throw cause;
    }
    const causeText = cause instanceof Error ? cause.message : String(cause);
    return err(
      new GameDataClientError({
        code: "game_data.client_network_error",
        message: causeText,
        status: 0,
      }),
    );
  }
}

/** Browser client for same-origin game-data BFF (session cookies). */
export const gameDataBrowserClient = {
  searchClubs: (input: SearchClubsQueryInput, options?: { readonly signal?: AbortSignal }) =>
    searchClubsAt("/api/v1/game-data/clubs/search", input, options),

  /** Signed-out landing search, limited per IP. */
  searchClubsAnonymously: (
    input: SearchClubsQueryInput,
    options?: { readonly signal?: AbortSignal },
  ) => searchClubsAt("/api/v1/public/game-data/clubs/search", input, options),

  async getClub(
    externalClubId: string,
    input: GetClubQueryInput = {},
    options?: { readonly signal?: AbortSignal },
  ): Promise<Result<GetClubResponse, GameDataClientError>> {
    const parsed = getClubQuerySchema.parse(input);
    const params = new URLSearchParams({
      providerKey: parsed.providerKey,
      platform: parsed.platform,
      gameEdition: parsed.gameEdition,
    });

    try {
      const response = await fetch(
        `/api/v1/game-data/clubs/${encodeURIComponent(externalClubId)}?${params.toString()}`,
        {
          method: "GET",
          credentials: "include",
          headers: { Accept: "application/json" },
          signal: options?.signal,
        },
      );
      const raw: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        const error = readBrowserApiError(response, raw, "game_data.client_error");
        return err(
          new GameDataClientError({
            code: error.code,
            message: error.code,
            requestId: error.requestId,
            retryAfterSeconds: error.retryAfterSeconds,
            status: response.status,
          }),
        );
      }

      const body = getClubResponseSchema.safeParse(raw);
      if (!body.success) {
        return err(
          new GameDataClientError({
            code: "game_data.client_schema_error",
            message: "Invalid club response",
            status: response.status,
          }),
        );
      }

      return ok(body.data);
    } catch (cause) {
      if (options?.signal?.aborted || (cause instanceof Error && cause.name === "AbortError")) {
        throw cause;
      }
      const causeText = cause instanceof Error ? cause.message : String(cause);
      return err(
        new GameDataClientError({
          code: "game_data.client_network_error",
          message: causeText,
          status: 0,
        }),
      );
    }
  },
};
