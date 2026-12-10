import {
  acceptScheduleChangeProposalRequestSchema,
  type AcceptScheduleChangeProposalRequest,
  counterScheduleChangeProposalRequestSchema,
  type CounterScheduleChangeProposalRequest,
  createScheduleChangeRequestSchema,
  type CreateScheduleChangeRequestBody,
  listScheduleChangeRequestsResponseSchema,
  type ListScheduleChangeRequestsResponse,
  rejectScheduleChangeProposalRequestSchema,
  type RejectScheduleChangeProposalRequest,
  resolveScheduleChangeRequestSchema,
  type ResolveScheduleChangeRequestBody,
  scheduleChangeCommandResponseSchema,
  type ScheduleChangeCommandResponse,
  scheduleChangeRequestSchema,
  type ScheduleChangeRequestDto,
} from "@futrob/api-contracts";
import type { HttpClient, RequestOptions } from "../http.ts";
import { apiPath } from "../internal/path.ts";

/** The proposal a response command answers. */
export interface ScheduleChangeProposalTarget {
  readonly encounterId: string;
  readonly requestId: string;
  readonly proposalId: string;
}

function proposalCommandPath(
  target: ScheduleChangeProposalTarget,
  command: "accept" | "reject" | "counter",
): string {
  return apiPath(
    "encounters",
    target.encounterId,
    "schedule-change-requests",
    target.requestId,
    "proposals",
    target.proposalId,
    command,
  );
}

export function createScheduleChangeMethods(http: HttpClient) {
  return {
    async listScheduleChangeRequests(
      encounterId: string,
      options: RequestOptions = {},
    ): Promise<ListScheduleChangeRequestsResponse> {
      return http.request({
        path: apiPath("encounters", encounterId, "schedule-change-requests"),
        method: "GET",
        options,
        parse: (data) => listScheduleChangeRequestsResponseSchema.parse(data),
      });
    },
    async createScheduleChangeRequest(
      encounterId: string,
      input: CreateScheduleChangeRequestBody,
      options: RequestOptions = {},
    ): Promise<ScheduleChangeRequestDto> {
      return http.request({
        path: apiPath("encounters", encounterId, "schedule-change-requests"),
        method: "POST",
        body: createScheduleChangeRequestSchema.parse(input),
        options,
        parse: (data) => scheduleChangeRequestSchema.parse(data),
      });
    },
    async getScheduleChangeRequest(
      encounterId: string,
      requestId: string,
      options: RequestOptions = {},
    ): Promise<ScheduleChangeRequestDto> {
      return http.request({
        path: apiPath("encounters", encounterId, "schedule-change-requests", requestId),
        method: "GET",
        options,
        parse: (data) => scheduleChangeRequestSchema.parse(data),
      });
    },
    async resolveScheduleChangeRequest(
      encounterId: string,
      requestId: string,
      input: ResolveScheduleChangeRequestBody,
      options: RequestOptions = {},
    ): Promise<ScheduleChangeCommandResponse> {
      return http.request({
        path: apiPath("encounters", encounterId, "schedule-change-requests", requestId, "resolve"),
        method: "POST",
        body: resolveScheduleChangeRequestSchema.parse(input),
        options,
        parse: (data) => scheduleChangeCommandResponseSchema.parse(data),
      });
    },
    async acceptScheduleChangeProposal(
      target: ScheduleChangeProposalTarget,
      input: AcceptScheduleChangeProposalRequest,
      options: RequestOptions = {},
    ): Promise<ScheduleChangeCommandResponse> {
      return http.request({
        path: proposalCommandPath(target, "accept"),
        method: "POST",
        body: acceptScheduleChangeProposalRequestSchema.parse(input),
        options,
        parse: (data) => scheduleChangeCommandResponseSchema.parse(data),
      });
    },
    async rejectScheduleChangeProposal(
      target: ScheduleChangeProposalTarget,
      input: RejectScheduleChangeProposalRequest,
      options: RequestOptions = {},
    ): Promise<ScheduleChangeCommandResponse> {
      return http.request({
        path: proposalCommandPath(target, "reject"),
        method: "POST",
        body: rejectScheduleChangeProposalRequestSchema.parse(input),
        options,
        parse: (data) => scheduleChangeCommandResponseSchema.parse(data),
      });
    },
    async counterScheduleChangeProposal(
      target: ScheduleChangeProposalTarget,
      input: CounterScheduleChangeProposalRequest,
      options: RequestOptions = {},
    ): Promise<ScheduleChangeCommandResponse> {
      return http.request({
        path: proposalCommandPath(target, "counter"),
        method: "POST",
        body: counterScheduleChangeProposalRequestSchema.parse(input),
        options,
        parse: (data) => scheduleChangeCommandResponseSchema.parse(data),
      });
    },
  };
}
