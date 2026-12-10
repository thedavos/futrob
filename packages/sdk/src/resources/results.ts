import {
  voidOfficialResultRequestSchema,
  voidOfficialResultResponseSchema,
  type VoidOfficialResultRequest,
  type VoidOfficialResultResponse,
  reviewMatchDisputeRequestSchema,
  resolveMatchDisputeRequestSchema,
  recordAdministrativeResultRequestSchema,
  type RecordAdministrativeResultRequest,
  type ReviewMatchDisputeRequest,
  type ResolveMatchDisputeRequest,
  proposeOfficialSelectionRequestSchema,
  type ProposeOfficialSelectionRequest,
  confirmOfficialSelectionRequestSchema,
  type ConfirmOfficialSelectionRequest,
  rejectOfficialSelectionRequestSchema,
  type RejectOfficialSelectionRequest,
  proposeAlternativeOfficialSelectionRequestSchema,
  type ProposeAlternativeOfficialSelectionRequest,
  openMatchDisputeRequestSchema,
  type OpenMatchDisputeRequest,
  getTeamOfficialSelectionQuerySchema,
  officialSelectionViewSchema,
  officialSelectionCommandResponseSchema,
  type GetTeamOfficialSelectionQuery,
  type OfficialSelectionViewDto,
  type OfficialSelectionCommandResponse,
  listEncounterCandidatesReadSchema,
  type ListEncounterCandidatesResponse,
  listCompetitionDisputesResponseSchema,
  type ListCompetitionDisputesResponse,
  type OptInCursorPaginationQuery,
} from "@futrob/api-contracts";
import type { HttpClient, RequestOptions } from "../http.ts";
import { apiPath } from "../internal/path.ts";
import { cursorPaginationSuffix } from "../internal/pagination.ts";

/** This SDK reads administrative results (#356); without it the API keeps the older values. */
const ADMINISTRATIVE_INCLUDE = "include=administrative";

export function createResultsResource(http: HttpClient) {
  return {
    async voidOfficialResult(
      officialResultId: string,
      input: VoidOfficialResultRequest = {},
      options: RequestOptions = {},
    ): Promise<VoidOfficialResultResponse> {
      return http.request({
        path: `${apiPath("official-results", officialResultId, "void")}?${ADMINISTRATIVE_INCLUDE}`,
        method: "POST",
        body: voidOfficialResultRequestSchema.parse(input),
        options,
        parse: (data) => voidOfficialResultResponseSchema.parse(data),
      });
    },
    /** Operator queue: selections in `disputed` or `organizer_review`, longest waiting first. */
    async listCompetitionDisputes(
      organizationId: string,
      competitionId: string,
      options: RequestOptions & OptInCursorPaginationQuery = {},
    ): Promise<ListCompetitionDisputesResponse> {
      const { limit, cursor, ...requestOptions } = options;
      const suffix = cursorPaginationSuffix({ limit, cursor });
      return http.request({
        path: `${apiPath("organizations", organizationId, "competitions", competitionId, "disputes")}${suffix}`,
        method: "GET",
        options: requestOptions,
        parse: (data) => listCompetitionDisputesResponseSchema.parse(data),
      });
    },
    async getOperatorOfficialSelection(
      organizationId: string,
      encounterId: string,
      options: RequestOptions = {},
    ): Promise<OfficialSelectionViewDto> {
      return http.request({
        path: `${apiPath(
          "organizations",
          organizationId,
          "encounters",
          encounterId,
          "official-selection",
          "disputes",
        )}?${ADMINISTRATIVE_INCLUDE}`,
        method: "GET",
        options,
        parse: (data) => officialSelectionViewSchema.parse(data),
      });
    },
    async reviewMatchDispute(
      organizationId: string,
      encounterId: string,
      input: ReviewMatchDisputeRequest,
      options: RequestOptions = {},
    ): Promise<OfficialSelectionCommandResponse> {
      return http.request({
        path: apiPath(
          "organizations",
          organizationId,
          "encounters",
          encounterId,
          "official-selection",
          "disputes",
          "review",
        ),
        method: "POST",
        body: reviewMatchDisputeRequestSchema.parse(input),
        options,
        parse: (data) => officialSelectionCommandResponseSchema.parse(data),
      });
    },
    async resolveMatchDispute(
      organizationId: string,
      encounterId: string,
      input: ResolveMatchDisputeRequest,
      options: RequestOptions = {},
    ): Promise<OfficialSelectionCommandResponse> {
      return http.request({
        path: apiPath(
          "organizations",
          organizationId,
          "encounters",
          encounterId,
          "official-selection",
          "disputes",
          "resolve",
        ),
        method: "POST",
        body: resolveMatchDisputeRequestSchema.parse(input),
        options,
        parse: (data) => officialSelectionCommandResponseSchema.parse(data),
      });
    },

    /**
     * Officializes a manual result, a walkover or an administrative defeat (#356). Needs
     * `encounters.results.approve`; the body is validated before any request is sent.
     */
    async recordAdministrativeResult(
      organizationId: string,
      encounterId: string,
      input: RecordAdministrativeResultRequest,
      options: RequestOptions = {},
    ): Promise<OfficialSelectionCommandResponse> {
      return http.request({
        path: apiPath(
          "organizations",
          organizationId,
          "encounters",
          encounterId,
          "official-selection",
          "administrative-result",
        ),
        method: "POST",
        body: recordAdministrativeResultRequestSchema.parse(input),
        options,
        parse: (data) => officialSelectionCommandResponseSchema.parse(data),
      });
    },

    async getTeamOfficialSelection(
      organizationId: string,
      encounterId: string,
      query: GetTeamOfficialSelectionQuery,
      options: RequestOptions = {},
    ): Promise<OfficialSelectionViewDto> {
      const search = new URLSearchParams(
        getTeamOfficialSelectionQuerySchema.parse({ ...query, include: "administrative" }),
      );
      return http.request({
        path: `${apiPath("organizations", organizationId, "encounters", encounterId, "official-selection")}?${search}`,
        method: "GET",
        options,
        parse: (data) => officialSelectionViewSchema.parse(data),
      });
    },
    async proposeOfficialSelection(
      organizationId: string,
      encounterId: string,
      input: ProposeOfficialSelectionRequest,
      options: RequestOptions = {},
    ): Promise<OfficialSelectionCommandResponse> {
      return http.request({
        path: apiPath(
          "organizations",
          organizationId,
          "encounters",
          encounterId,
          "official-selection",
          "proposals",
        ),
        method: "POST",
        body: proposeOfficialSelectionRequestSchema.parse(input),
        options,
        parse: (data) => officialSelectionCommandResponseSchema.parse(data),
      });
    },
    async confirmOfficialSelection(
      organizationId: string,
      encounterId: string,
      proposalId: string,
      input: ConfirmOfficialSelectionRequest,
      options: RequestOptions = {},
    ): Promise<OfficialSelectionCommandResponse> {
      return http.request({
        path: apiPath(
          "organizations",
          organizationId,
          "encounters",
          encounterId,
          "official-selection",
          "proposals",
          proposalId,
          "confirm",
        ),
        method: "POST",
        body: confirmOfficialSelectionRequestSchema.parse(input),
        options,
        parse: (data) => officialSelectionCommandResponseSchema.parse(data),
      });
    },
    async rejectOfficialSelection(
      organizationId: string,
      encounterId: string,
      proposalId: string,
      input: RejectOfficialSelectionRequest,
      options: RequestOptions = {},
    ): Promise<OfficialSelectionCommandResponse> {
      return http.request({
        path: apiPath(
          "organizations",
          organizationId,
          "encounters",
          encounterId,
          "official-selection",
          "proposals",
          proposalId,
          "reject",
        ),
        method: "POST",
        body: rejectOfficialSelectionRequestSchema.parse(input),
        options,
        parse: (data) => officialSelectionCommandResponseSchema.parse(data),
      });
    },
    async proposeAlternativeOfficialSelection(
      organizationId: string,
      encounterId: string,
      proposalId: string,
      input: ProposeAlternativeOfficialSelectionRequest,
      options: RequestOptions = {},
    ): Promise<OfficialSelectionCommandResponse> {
      return http.request({
        path: apiPath(
          "organizations",
          organizationId,
          "encounters",
          encounterId,
          "official-selection",
          "proposals",
          proposalId,
          "alternative",
        ),
        method: "POST",
        body: proposeAlternativeOfficialSelectionRequestSchema.parse(input),
        options,
        parse: (data) => officialSelectionCommandResponseSchema.parse(data),
      });
    },
    async openMatchDispute(
      organizationId: string,
      encounterId: string,
      input: OpenMatchDisputeRequest,
      options: RequestOptions = {},
    ): Promise<OfficialSelectionCommandResponse> {
      return http.request({
        path: apiPath(
          "organizations",
          organizationId,
          "encounters",
          encounterId,
          "official-selection",
          "disputes",
        ),
        method: "POST",
        body: openMatchDisputeRequestSchema.parse(input),
        options,
        parse: (data) => officialSelectionCommandResponseSchema.parse(data),
      });
    },

    async listEncounterCandidates(
      encounterId: string,
      options: RequestOptions = {},
    ): Promise<ListEncounterCandidatesResponse> {
      return http.request({
        path: apiPath("encounters", encounterId, "candidates"),
        method: "GET",
        options,
        parse: (data) => listEncounterCandidatesReadSchema.parse(data),
      });
    },
  };
}

export type ResultsResource = ReturnType<typeof createResultsResource>;
