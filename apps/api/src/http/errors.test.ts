import { describe, expect, it } from "vite-plus/test";
import {
  ProviderHttpFailed,
  ProviderNetworkError,
  ProviderRefreshInProgress,
  ProviderSchemaError,
  ProviderUnavailable,
} from "@futrob/game-data";
import {
  FixtureTieCandidateInvalid,
  FixtureTieNotDecided,
  FixtureTieNotPending,
  RescheduleNoticeNotMet,
} from "@futrob/scheduling";
import { asEncounterId, asTeamId } from "@futrob/shared-kernel";
import { HTTPException } from "hono/http-exception";
import { failureToHttp, openApiHttpExceptionResponse } from "./errors.ts";

describe("game-data HTTP failures", () => {
  it("maps an open circuit to a retryable sanitized response", async () => {
    const response = failureToHttp(
      new ProviderUnavailable({
        code: "game_data.provider_unavailable",
        message: "unavailable",
        retryAfterSeconds: 37,
      }),
    );

    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).toBe("37");
    expect(await response.json()).toMatchObject({
      code: "game_data.provider_unavailable",
      retryAfterSeconds: 37,
    });
  });

  it("never includes an upstream response body", async () => {
    const response = failureToHttp(
      new ProviderHttpFailed({
        code: "game_data.ea_clubs_http_error",
        message: "failed",
        status: 503,
        path: "/clubs/info",
      }),
    );
    const body = await response.text();

    expect(body).not.toContain("upstream");
    expect(body).not.toContain("secret");
    expect(JSON.parse(body)).toMatchObject({ code: "game_data.ea_clubs_http_error" });
  });

  it("preserves safe Retry-After metadata without leaking provider causes or schema issues", async () => {
    const rateLimited = failureToHttp(
      new ProviderHttpFailed({
        code: "game_data.ea_clubs_http_error",
        message: "failed",
        status: 429,
        path: "/clubs/info",
        retryAfterMs: 120_000,
      }),
    );
    const network = failureToHttp(
      new ProviderNetworkError({
        code: "game_data.ea_clubs_network_error",
        message: "failed",
        path: "/clubs/info",
        cause: "https://secret.example.test?token=private",
      }),
    );
    const schema = failureToHttp(
      new ProviderSchemaError({
        code: "game_data.ea_clubs_schema_error",
        message: "failed",
        issues: [{ input: "secret-provider-value" }],
      }),
    );

    expect(rateLimited.headers.get("Retry-After")).toBe("120");
    expect(await rateLimited.json()).toMatchObject({ retryAfterSeconds: 120 });
    expect(await network.text()).not.toContain("secret.example");
    expect(await schema.text()).not.toContain("secret-provider-value");
  });

  it("maps cache refresh contention without calling it an open circuit", async () => {
    const response = failureToHttp(
      new ProviderRefreshInProgress({
        code: "game_data.provider_refresh_in_progress",
        message: "refresh",
        retryAfterSeconds: 1,
      }),
    );

    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).toBe("1");
    expect(await response.json()).toMatchObject({
      code: "game_data.provider_refresh_in_progress",
    });
  });
});

describe("reschedule minimum notice HTTP failures", () => {
  it.each(["current", "proposed"] as const)(
    "publishes the %s anchor as a conflict",
    async (anchor) => {
      const response = failureToHttp(
        new RescheduleNoticeNotMet({
          code: "scheduling.reschedule_notice_not_met",
          message: "Minimum notice not met",
          anchor,
        }),
      );

      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({
        code: "scheduling.reschedule_notice_not_met",
        messageKey: "errors.scheduling.reschedule_notice_not_met",
        details: { anchor },
      });
    },
  );
});

describe("OpenAPIHono HTTPException mapping", () => {
  it("maps body-parse 400 to api.validation_error without Hono's message", async () => {
    const mapped = openApiHttpExceptionResponse(
      new HTTPException(400, { message: "Malformed JSON in request body" }),
    );

    expect(mapped).toBeDefined();
    expect(mapped?.status).toBe(400);
    const body = await mapped?.json();
    expect(body).toMatchObject({
      code: "api.validation_error",
      messageKey: "errors.api.validation_error",
    });
    expect(JSON.stringify(body)).not.toContain("Malformed JSON in request body");
  });

  it("keeps 415 as api.unsupported_media_type without Hono's message", async () => {
    const mapped = openApiHttpExceptionResponse(
      new HTTPException(415, { message: "Unsupported Media Type" }),
    );

    expect(mapped).toBeDefined();
    expect(mapped?.status).toBe(415);
    const body = await mapped?.json();
    expect(body).toEqual({
      code: "api.unsupported_media_type",
      messageKey: "errors.api.unsupported_media_type",
    });
    expect(JSON.stringify(body)).not.toContain("Unsupported Media Type");
  });

  it("does not rewrite HTTPExceptions that are not OpenAPI body-parse failures", () => {
    expect(
      openApiHttpExceptionResponse(new HTTPException(401, { message: "Custom error message" })),
    ).toBeUndefined();
    expect(
      openApiHttpExceptionResponse(
        new HTTPException(400, { res: new Response("already shaped", { status: 400 }) }),
      ),
    ).toBeUndefined();
  });
});

describe("fixture tie HTTP failures (#357)", () => {
  it("answers 422 for a Team outside the tie and 409 for a slot with nothing to decide", () => {
    const encounterId = asEncounterId("final");
    expect(
      failureToHttp(
        new FixtureTieCandidateInvalid({
          code: "scheduling.fixture_tie_candidate_invalid",
          message: "not tied",
          encounterId,
          teamId: asTeamId("team-c"),
        }),
      ).status,
    ).toBe(422);
    expect(
      failureToHttp(
        new FixtureTieNotPending({
          code: "scheduling.fixture_tie_not_pending",
          message: "not pending",
          encounterId,
        }),
      ).status,
    ).toBe(409);
    expect(
      failureToHttp(
        new FixtureTieNotDecided({
          code: "scheduling.fixture_tie_not_decided",
          message: "not decided",
          encounterId,
        }),
      ).status,
    ).toBe(409);
  });
});
