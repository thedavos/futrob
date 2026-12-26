import {
  encounterScheduleSnapshotSchema,
  encounterViewSchema,
  getMatchCenterResponseSchema,
  competitionEncounterSchema,
  listCompetitionEncountersResponseSchema,
  encounterCandidateTeamSchema,
  encounterCandidateSchema,
  listEncounterCandidatesResponseSchema,
  encounterProviderSyncSchema,
  requestEncounterProviderSyncResponseSchema,
  captureManualCandidatesRequestSchema,
  captureManualCandidatesResponseSchema,
  listManualCandidatesResponseSchema,
  manualCandidateSchema,
  scheduleChangeRequestSchema,
  createScheduleChangeRequestSchema,
  listScheduleChangeRequestsResponseSchema,
  scheduleChangeCommandResponseSchema,
  acceptScheduleChangeProposalRequestSchema,
  rejectScheduleChangeProposalRequestSchema,
  counterScheduleChangeProposalRequestSchema,
  resolveScheduleChangeRequestSchema,
  runScheduleChangeExpiryResponseSchema,
} from "@futrob/api-contracts";
import { namedSchema } from "@/http/openapi/named-schema.ts";

export const EncounterScheduleSnapshot = namedSchema(
  "EncounterScheduleSnapshot",
  encounterScheduleSnapshotSchema,
);
export const EncounterView = namedSchema("EncounterView", encounterViewSchema);
export const GetMatchCenterResponse = namedSchema(
  "GetMatchCenterResponse",
  getMatchCenterResponseSchema,
);
export const CompetitionEncounter = namedSchema("CompetitionEncounter", competitionEncounterSchema);
export const ListCompetitionEncountersResponse = namedSchema(
  "ListCompetitionEncountersResponse",
  listCompetitionEncountersResponseSchema,
);
export const EncounterCandidateTeam = namedSchema(
  "EncounterCandidateTeam",
  encounterCandidateTeamSchema,
);
export const EncounterCandidate = namedSchema("EncounterCandidate", encounterCandidateSchema);
export const ListEncounterCandidatesResponse = namedSchema(
  "ListEncounterCandidatesResponse",
  listEncounterCandidatesResponseSchema,
);
export const EncounterProviderSync = namedSchema(
  "EncounterProviderSync",
  encounterProviderSyncSchema,
);
export const RequestEncounterProviderSyncResponse = namedSchema(
  "RequestEncounterProviderSyncResponse",
  requestEncounterProviderSyncResponseSchema,
);
export const ManualCandidate = namedSchema("ManualCandidate", manualCandidateSchema);
export const CaptureManualCandidatesRequest = namedSchema(
  "CaptureManualCandidatesRequest",
  captureManualCandidatesRequestSchema,
);
export const CaptureManualCandidatesResponse = namedSchema(
  "CaptureManualCandidatesResponse",
  captureManualCandidatesResponseSchema,
);
export const ListManualCandidatesResponse = namedSchema(
  "ListManualCandidatesResponse",
  listManualCandidatesResponseSchema,
);
export const ScheduleChangeRequest = namedSchema(
  "ScheduleChangeRequest",
  scheduleChangeRequestSchema,
);
export const CreateScheduleChangeRequest = namedSchema(
  "CreateScheduleChangeRequest",
  createScheduleChangeRequestSchema,
);
export const ListScheduleChangeRequestsResponse = namedSchema(
  "ListScheduleChangeRequestsResponse",
  listScheduleChangeRequestsResponseSchema,
);
export const ScheduleChangeCommandResponse = namedSchema(
  "ScheduleChangeCommandResponse",
  scheduleChangeCommandResponseSchema,
);
export const AcceptScheduleChangeProposalRequest = namedSchema(
  "AcceptScheduleChangeProposalRequest",
  acceptScheduleChangeProposalRequestSchema,
);
export const RejectScheduleChangeProposalRequest = namedSchema(
  "RejectScheduleChangeProposalRequest",
  rejectScheduleChangeProposalRequestSchema,
);
export const CounterScheduleChangeProposalRequest = namedSchema(
  "CounterScheduleChangeProposalRequest",
  counterScheduleChangeProposalRequestSchema,
);
export const ResolveScheduleChangeRequest = namedSchema(
  "ResolveScheduleChangeRequest",
  resolveScheduleChangeRequestSchema,
);
export const RunScheduleChangeExpiryResponse = namedSchema(
  "RunScheduleChangeExpiryResponse",
  runScheduleChangeExpiryResponseSchema,
);
