import { describe, expect, it, vi } from "vite-plus/test";
import { REQUEST_ID_HEADER, type GetCompetitionDraftResponse } from "@futrob/api-contracts";
import { asActorId } from "@futrob/shared-kernel";
import type { BffHandlerDeps } from "@/context/bff-route-handler.ts";
import { createProductApiClient } from "@/context/product-api-client.ts";
import { handleSearchEntryInvitees } from "@/modules/competitions/server/entry-invitations.handler.ts";
import { AuthUnauthenticatedError } from "@/modules/identity/server/auth-errors.ts";
import {
  withBffRequestCorrelation,
  type BffRequestLogEntry,
} from "@/shared/infrastructure/http/request-correlation.ts";
import {
  COMPETITION_DRAFT_BFF_ROUTE_TEMPLATE,
  COMPETITION_TEAM_MANAGEMENT_BFF_ROUTE_TEMPLATE,
  handleGetCompetitionDraftBff,
  handleListCompetitionTeamManagementBff,
} from "./-competition-draft.handler.ts";

const ORG_B = "org-b";
const DRAFT_B = "comp-draft-b";
const PUBLISHED_B = "comp-published-b";
const DRAFT_A = "comp-draft-a";
const MISSING_ID = "00000000-0000-4000-8000-000000000999";

const sampleDraft: GetCompetitionDraftResponse = {
  competition: {
    id: DRAFT_B,
    organizationId: ORG_B,
    name: "Borrador Privado B",
    status: "draft",
    modality: "fc-clubs",
    gameEdition: "FC 26",
    platform: "playstation",
    region: "south-america",
    timeZone: "America/Lima",
    format: "league",
    teams: { min: 2, max: 16 },
    schedule: { startsOn: null, endsOn: null },
    cover: { kind: "preset", preset: "league" },
    exploreListing: "listed",
    resultSource: "ea-clubs",
    manualPlayerStatsEnabled: false,
    createdAt: "2026-12-27T14:00:00.000Z",
    updatedAt: "2026-12-27T14:00:00.000Z",
  },
  rules: {
    version: 1,
    regularStage: {
      officialMatchesPerEncounter: 1,
      resolutionMode: "independent_matches",
      winPoints: 3,
      drawPoints: 1,
      lossPoints: 0,
      allowRescheduling: true,
      maxReschedulesPerTeam: 2,
      minimumRescheduleNoticeHours: 12,
      rescheduleProposalExpiryHours: 12,
      rescheduleRequiresOpponentApproval: true,
      rescheduleRequiresOrganizerApproval: false,
    },
    knockoutStage: null,
    awayGoalsEnabled: false,
    maxRosterSize: 16,
    rankingEligibility: null,
    createdAt: "2026-12-27T14:00:00.000Z",
  },
};

function makeDeps(fetchImpl: typeof fetch): BffHandlerDeps {
  return {
    createClient: async (_request, requestId) => {
      const resolvedRequestId = requestId ?? "22222222-2222-4222-8222-222222222299";
      return {
        actorId: asActorId("actor-a"),
        userName: "Org A Owner",
        requestId: resolvedRequestId,
        client: createProductApiClient({
          actorId: asActorId("actor-a"),
          internalJobSecret: "test-bff-secret",
          baseUrl: "https://api.futrob.test/v1",
          requestId: resolvedRequestId,
          fetchImpl,
        }),
      };
    },
  };
}

describe("competition draft BFF", () => {
  it("forwards identical 404 competitions.not_found envelopes for draft, published, missing and mismatched scopes (#561)", async () => {
    const downstreamCalls: { pathname: string; requestId: string | null }[] = [];
    const fetchImpl: typeof fetch = async (input, init) => {
      const headers = new Headers(init?.headers);
      const reqId = headers.get(REQUEST_ID_HEADER);
      const url = new URL(
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
      );
      downstreamCalls.push({ pathname: url.pathname, requestId: reqId });
      return Response.json(
        {
          code: "competitions.not_found",
          messageKey: "errors.competitions.not_found",
          requestId: reqId ?? undefined,
        },
        { status: 404 },
      );
    };

    const cases = [
      { competitionId: DRAFT_B, requestId: "22222222-2222-4222-8222-222222222201" },
      { competitionId: PUBLISHED_B, requestId: "22222222-2222-4222-8222-222222222202" },
      { competitionId: MISSING_ID, requestId: "22222222-2222-4222-8222-222222222203" },
      { competitionId: DRAFT_A, requestId: "22222222-2222-4222-8222-222222222204" },
    ] as const;

    for (const { competitionId, requestId } of cases) {
      const response = await handleGetCompetitionDraftBff(
        new Request(
          `https://app.futrob.test/api/v1/organizations/${ORG_B}/competitions/${competitionId}`,
          { headers: { [REQUEST_ID_HEADER]: requestId } },
        ),
        { organizationId: ORG_B, competitionId },
        makeDeps(fetchImpl),
      );

      expect(response.status).toBe(404);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(response.headers.get(REQUEST_ID_HEADER)).toBe(requestId);
      const rawBody: unknown = await response.json();
      expect(rawBody).toEqual({
        code: "competitions.not_found",
        messageKey: "errors.competitions.not_found",
        requestId,
      });
    }

    expect(downstreamCalls).toEqual(
      cases.map(({ competitionId, requestId }) => ({
        pathname: `/v1/organizations/${ORG_B}/competitions/${competitionId}`,
        requestId,
      })),
    );
  });

  it("rejects unauthenticated requests with 401 before invoking the product API client", async () => {
    const requestId = "22222222-2222-4222-8222-222222222210";
    const createClient = vi.fn<NonNullable<BffHandlerDeps["createClient"]>>(async () => {
      throw new AuthUnauthenticatedError();
    });

    const response = await handleGetCompetitionDraftBff(
      new Request(`https://app.futrob.test/api/v1/organizations/${ORG_B}/competitions/${DRAFT_B}`, {
        headers: { [REQUEST_ID_HEADER]: requestId },
      }),
      { organizationId: ORG_B, competitionId: DRAFT_B },
      { createClient },
    );

    expect(createClient).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get(REQUEST_ID_HEADER)).toBe(requestId);
    const rawBody: unknown = await response.json();
    expect(rawBody).toEqual({
      code: "auth.unauthenticated",
      messageKey: "errors.auth.unauthenticated",
      requestId,
    });
  });

  it("returns 200 with the parsed competition draft for an authorized owner", async () => {
    const requestId = "22222222-2222-4222-8222-222222222211";
    const response = await handleGetCompetitionDraftBff(
      new Request(`https://app.futrob.test/api/v1/organizations/${ORG_B}/competitions/${DRAFT_B}`, {
        headers: { [REQUEST_ID_HEADER]: requestId },
      }),
      { organizationId: ORG_B, competitionId: DRAFT_B },
      makeDeps(async (input, init) => {
        const headers = new Headers(init?.headers);
        expect(headers.get(REQUEST_ID_HEADER)).toBe(requestId);
        const url = new URL(
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
        );
        expect(url.pathname).toBe(`/v1/organizations/${ORG_B}/competitions/${DRAFT_B}`);
        return Response.json(sampleDraft);
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual(sampleDraft);
  });

  it("logs the route template instead of raw organization or competition identifiers in BFF correlation logs (#561)", async () => {
    const requestId = "22222222-2222-4222-8222-222222222212";
    const orgMarker = "org-synthetic-marker";
    const compMarker = "comp-synthetic-marker";
    const logged: BffRequestLogEntry[] = [];
    const request = new Request(
      `https://app.futrob.test/api/v1/organizations/${orgMarker}/competitions/${compMarker}`,
      { headers: { [REQUEST_ID_HEADER]: requestId } },
    );

    const response = await withBffRequestCorrelation(
      request,
      () =>
        handleGetCompetitionDraftBff(
          request,
          { organizationId: orgMarker, competitionId: compMarker },
          makeDeps(async () =>
            Response.json(
              {
                code: "competitions.not_found",
                messageKey: "errors.competitions.not_found",
                requestId,
              },
              { status: 404 },
            ),
          ),
        ),
      {
        logger: {
          info: (entry) => logged.push(entry),
          error: (entry) => logged.push(entry),
        },
      },
    );

    expect(response.status).toBe(404);
    expect(logged).toEqual([
      expect.objectContaining({
        event: "bff.request.completed",
        requestId,
        path: COMPETITION_DRAFT_BFF_ROUTE_TEMPLATE,
        status: 404,
      }),
    ]);
    const serialized = JSON.stringify(logged);
    expect(serialized).not.toContain(orgMarker);
    expect(serialized).not.toContain(compMarker);
  });

  it("forwards identical 404 competitions.not_found envelopes and template logs for team-management and entry-invitations/candidates (#561)", async () => {
    const reqTeamDraft = "22222222-2222-4222-8222-222222222221";
    const reqTeamMissing = "22222222-2222-4222-8222-222222222222";
    const reqCandDraft = "22222222-2222-4222-8222-222222222223";
    const reqCandMissing = "22222222-2222-4222-8222-222222222224";
    const logged: BffRequestLogEntry[] = [];
    const logger = {
      info: (entry: BffRequestLogEntry) => logged.push(entry),
      error: (entry: BffRequestLogEntry) => logged.push(entry),
    };
    const notFoundFetch: typeof fetch = async (_input, init) => {
      const reqId = new Headers(init?.headers).get(REQUEST_ID_HEADER) ?? undefined;
      return Response.json(
        {
          code: "competitions.not_found",
          messageKey: "errors.competitions.not_found",
          requestId: reqId,
        },
        { status: 404 },
      );
    };

    for (const [competitionId, requestId] of [
      [DRAFT_B, reqTeamDraft],
      [MISSING_ID, reqTeamMissing],
    ] as const) {
      const request = new Request(
        `https://app.futrob.test/api/v1/organizations/${ORG_B}/competitions/${competitionId}/team-management`,
        { headers: { [REQUEST_ID_HEADER]: requestId } },
      );
      const response = await withBffRequestCorrelation(
        request,
        () =>
          handleListCompetitionTeamManagementBff(
            request,
            { organizationId: ORG_B, competitionId },
            makeDeps(notFoundFetch),
          ),
        { logger },
      );
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({
        code: "competitions.not_found",
        messageKey: "errors.competitions.not_found",
        requestId,
      });
    }

    for (const [competitionId, requestId] of [
      [DRAFT_B, reqCandDraft],
      [MISSING_ID, reqCandMissing],
    ] as const) {
      const request = new Request(
        `https://app.futrob.test/api/v1/organizations/${ORG_B}/competitions/${competitionId}/entry-invitations/candidates?q=abc`,
        { headers: { [REQUEST_ID_HEADER]: requestId } },
      );
      const response = await withBffRequestCorrelation(
        request,
        () =>
          handleSearchEntryInvitees(
            request,
            { organizationId: ORG_B, competitionId },
            async () => ({
              client: createProductApiClient({
                actorId: asActorId("actor-a"),
                internalJobSecret: "test-bff-secret",
                baseUrl: "https://api.futrob.test/v1",
                requestId,
                fetchImpl: notFoundFetch,
              }),
            }),
          ),
        { logger },
      );
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({
        code: "competitions.not_found",
        messageKey: "errors.competitions.not_found",
        requestId,
      });
    }

    expect(logged.map((entry) => entry.path)).toEqual([
      COMPETITION_TEAM_MANAGEMENT_BFF_ROUTE_TEMPLATE,
      COMPETITION_TEAM_MANAGEMENT_BFF_ROUTE_TEMPLATE,
      "/api/v1/organizations/:organizationId/competitions/:competitionId/entry-invitations/candidates",
      "/api/v1/organizations/:organizationId/competitions/:competitionId/entry-invitations/candidates",
    ]);
    const serialized = JSON.stringify(logged);
    expect(serialized).not.toContain(ORG_B);
    expect(serialized).not.toContain(DRAFT_B);
    expect(serialized).not.toContain(MISSING_ID);
  });
});
