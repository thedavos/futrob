import {
  captureManualCandidatesRequestSchema,
  captureManualCandidatesResponseSchema,
  type CaptureManualCandidatesRequest,
  type CaptureManualCandidatesResponse,
  listManualCandidatesResponseSchema,
  type ListManualCandidatesResponse,
  closeSwissRoundRequestSchema,
  type CloseSwissRoundRequest,
  withdrawSwissTeamRequestSchema,
  type WithdrawSwissTeamRequest,
  resolveFixtureTieRequestSchema,
  type ResolveFixtureTieRequest,
  editFixtureEncounterRequestSchema,
  type EditFixtureEncounterRequest,
  encounterProviderSyncSchema,
  type EncounterProviderSyncDto,
  encounterScheduleSnapshotSchema,
  type EncounterScheduleSnapshotDto,
  encounterViewReadSchema,
  type EncounterViewDto,
  fixturePlanSchema,
  type FixturePlanDto,
  generateCompetitionFixtureRequestSchema,
  getCurrentCompetitionFixtureResponseSchema,
  type GetCurrentCompetitionFixtureResponse,
  getMatchCenterReadSchema,
  type GetMatchCenterResponse,
  type OptInCursorPaginationQuery,
  previewCompetitionFixtureResponseSchema,
  type PreviewCompetitionFixtureResponse,
  listCompetitionEncountersReadSchema,
  type ListCompetitionEncountersResponse,
  type GenerateCompetitionFixtureRequest,
  requestEncounterProviderSyncResponseSchema,
  type RequestEncounterProviderSyncResponse,
  upsertEncounterScheduleSnapshotRequestSchema,
  type UpsertEncounterScheduleSnapshotRequest,
} from "@futrob/api-contracts";
import type { HttpClient, RequestOptions } from "../http.ts";
import { apiPath } from "../internal/path.ts";
import { cursorPaginationSuffix } from "../internal/pagination.ts";
import {
  createScheduleChangeMethods,
  type ScheduleChangeProposalTarget,
} from "./encounters-schedule-changes.ts";

export type { ScheduleChangeProposalTarget };

/** Every route here lives under one organization's competition. */
function competitionPath(organizationId: string, competitionId: string, ...rest: string[]) {
  return apiPath("organizations", organizationId, "competitions", competitionId, ...rest);
}

export function createEncountersResource(http: HttpClient) {
  return {
    async getView(
      organizationId: string,
      encounterId: string,
      options: RequestOptions = {},
    ): Promise<EncounterViewDto> {
      return http.request({
        path: apiPath("organizations", organizationId, "encounters", encounterId),
        method: "GET",
        options,
        parse: (data) => encounterViewReadSchema.parse(data),
      });
    },
    async getMatchCenter(
      organizationId: string,
      encounterId: string,
      options: RequestOptions = {},
    ): Promise<GetMatchCenterResponse> {
      return http.request({
        path: apiPath("organizations", organizationId, "encounters", encounterId, "match-center"),
        method: "GET",
        options,
        parse: (data) => getMatchCenterReadSchema.parse(data),
      });
    },
    /**
     * Types in the result of every official slot of a `manual` competition. It only creates
     * candidates: send their references to `results.proposeOfficialSelection`,
     * `results.proposeAlternativeOfficialSelection` or `results.recordAdministrativeResult`.
     */
    async captureManualCandidates(
      organizationId: string,
      encounterId: string,
      input: CaptureManualCandidatesRequest,
      options: RequestOptions = {},
    ): Promise<CaptureManualCandidatesResponse> {
      return http.request({
        path: apiPath(
          "organizations",
          organizationId,
          "encounters",
          encounterId,
          "manual-candidates",
        ),
        method: "POST",
        body: captureManualCandidatesRequestSchema.parse(input),
        options,
        parse: (data) => captureManualCandidatesResponseSchema.parse(data),
      });
    },
    /** Slots, rosters and typed-in candidates of an Encounter of a `manual` competition. */
    async listManualCandidates(
      organizationId: string,
      encounterId: string,
      options: RequestOptions = {},
    ): Promise<ListManualCandidatesResponse> {
      return http.request({
        path: apiPath(
          "organizations",
          organizationId,
          "encounters",
          encounterId,
          "manual-candidates",
        ),
        method: "GET",
        options,
        parse: (data) => listManualCandidatesResponseSchema.parse(data),
      });
    },
    async listByCompetition(
      organizationId: string,
      competitionId: string,
      options: RequestOptions & OptInCursorPaginationQuery = {},
    ): Promise<ListCompetitionEncountersResponse> {
      const { limit, cursor, ...requestOptions } = options;
      const suffix = cursorPaginationSuffix({ limit, cursor });
      return http.request({
        path: `${competitionPath(organizationId, competitionId, "encounters")}${suffix}`,
        method: "GET",
        options: requestOptions,
        parse: (data) => listCompetitionEncountersReadSchema.parse(data),
      });
    },
    async getScheduleSnapshot(
      encounterId: string,
      options: RequestOptions = {},
    ): Promise<EncounterScheduleSnapshotDto> {
      return http.request({
        path: apiPath("encounters", encounterId, "schedule-snapshot"),
        method: "GET",
        options,
        parse: (data) => encounterScheduleSnapshotSchema.parse(data),
      });
    },
    async upsertScheduleSnapshot(
      encounterId: string,
      input: UpsertEncounterScheduleSnapshotRequest,
      options: RequestOptions = {},
    ): Promise<EncounterScheduleSnapshotDto> {
      return http.request({
        path: apiPath("encounters", encounterId, "schedule-snapshot"),
        method: "PUT",
        body: upsertEncounterScheduleSnapshotRequestSchema.parse(input),
        options,
        parse: (data) => encounterScheduleSnapshotSchema.parse(data),
      });
    },
    async generateFixture(
      organizationId: string,
      competitionId: string,
      input: GenerateCompetitionFixtureRequest,
      options: RequestOptions = {},
    ): Promise<FixturePlanDto> {
      return http.request({
        path: competitionPath(organizationId, competitionId, "fixture"),
        method: "POST",
        body: generateCompetitionFixtureRequestSchema.parse(input),
        options,
        parse: (data) => fixturePlanSchema.parse(data),
      });
    },
    /** What `generateFixture` would save for the same input; nothing is saved. */
    async previewFixture(
      organizationId: string,
      competitionId: string,
      input: GenerateCompetitionFixtureRequest,
      options: RequestOptions = {},
    ): Promise<PreviewCompetitionFixtureResponse> {
      return http.request({
        path: competitionPath(organizationId, competitionId, "fixture", "preview"),
        method: "POST",
        body: generateCompetitionFixtureRequestSchema.parse(input),
        options,
        parse: (data) => previewCompetitionFixtureResponseSchema.parse(data),
      });
    },
    async getCurrentFixture(
      organizationId: string,
      competitionId: string,
      options: RequestOptions = {},
    ): Promise<GetCurrentCompetitionFixtureResponse> {
      return http.request({
        path: competitionPath(organizationId, competitionId, "fixture"),
        method: "GET",
        options,
        parse: (data) => getCurrentCompetitionFixtureResponseSchema.parse(data),
      });
    },
    async getFixture(
      organizationId: string,
      competitionId: string,
      fixturePlanId: string,
      options: RequestOptions = {},
    ): Promise<FixturePlanDto> {
      return http.request({
        path: competitionPath(organizationId, competitionId, "fixtures", fixturePlanId),
        method: "GET",
        options,
        parse: (data) => fixturePlanSchema.parse(data),
      });
    },
    async editFixtureEncounter(
      organizationId: string,
      competitionId: string,
      fixturePlanId: string,
      encounterId: string,
      input: EditFixtureEncounterRequest,
      options: RequestOptions = {},
    ): Promise<FixturePlanDto> {
      const requestId = input.requestId ?? crypto.randomUUID();
      return http.request({
        path: competitionPath(
          organizationId,
          competitionId,
          "fixtures",
          fixturePlanId,
          "encounters",
          encounterId,
        ),
        method: "PATCH",
        requestId,
        body: editFixtureEncounterRequestSchema.parse({ ...input, requestId }),
        options,
        parse: (data) => fixturePlanSchema.parse(data),
      });
    },
    async withdrawSwissTeam(
      organizationId: string,
      competitionId: string,
      fixturePlanId: string,
      input: WithdrawSwissTeamRequest,
      options: RequestOptions = {},
    ): Promise<FixturePlanDto> {
      const requestId = input.requestId ?? crypto.randomUUID();
      return http.request({
        path: competitionPath(
          organizationId,
          competitionId,
          "fixtures",
          fixturePlanId,
          "swiss",
          "withdrawals",
        ),
        method: "POST",
        requestId,
        body: withdrawSwissTeamRequestSchema.parse({ ...input, requestId }),
        options,
        parse: (data) => fixturePlanSchema.parse(data),
      });
    },
    /** Chooses, changes or clears (`teamId: null`) the Team of a tied advanced slot (#357). */
    async resolveFixtureTie(
      organizationId: string,
      competitionId: string,
      fixturePlanId: string,
      encounterId: string,
      input: ResolveFixtureTieRequest,
      options: RequestOptions = {},
    ): Promise<FixturePlanDto> {
      const requestId = input.requestId ?? crypto.randomUUID();
      return http.request({
        path: competitionPath(
          organizationId,
          competitionId,
          "fixtures",
          fixturePlanId,
          "encounters",
          encounterId,
          "tie-resolution",
        ),
        method: "POST",
        requestId,
        body: resolveFixtureTieRequestSchema.parse({ ...input, requestId }),
        options,
        parse: (data) => fixturePlanSchema.parse(data),
      });
    },
    async closeSwissRound(
      organizationId: string,
      competitionId: string,
      fixturePlanId: string,
      roundNumber: number,
      input: CloseSwissRoundRequest,
      options: RequestOptions = {},
    ): Promise<FixturePlanDto> {
      const requestId = input.requestId ?? crypto.randomUUID();
      return http.request({
        path: competitionPath(
          organizationId,
          competitionId,
          "fixtures",
          fixturePlanId,
          "swiss",
          "rounds",
          String(roundNumber),
          "close",
        ),
        method: "POST",
        requestId,
        body: closeSwissRoundRequestSchema.parse({ ...input, requestId }),
        options,
        parse: (data) => fixturePlanSchema.parse(data),
      });
    },
    /** Syncs both Teams' EA clubs; captains, vice-captains, staff and organizers only. */
    async requestProviderSync(
      encounterId: string,
      options: RequestOptions = {},
    ): Promise<RequestEncounterProviderSyncResponse> {
      return http.request({
        path: apiPath("encounters", encounterId, "provider-sync"),
        method: "POST",
        options,
        parse: (data) => requestEncounterProviderSyncResponseSchema.parse(data),
      });
    },
    async getProviderSync(
      encounterId: string,
      options: RequestOptions = {},
    ): Promise<EncounterProviderSyncDto> {
      return http.request({
        path: apiPath("encounters", encounterId, "provider-sync"),
        method: "GET",
        options,
        parse: (data) => encounterProviderSyncSchema.parse(data),
      });
    },
    ...createScheduleChangeMethods(http),
  };
}

export type EncountersResource = ReturnType<typeof createEncountersResource>;
