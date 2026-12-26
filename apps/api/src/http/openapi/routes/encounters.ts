import { defineRoute, PLAN_GATED_DESCRIPTION } from "@/http/openapi/define-route.ts";
import { pathParams } from "@/http/openapi/path-params.ts";
import {
  AcceptScheduleChangeProposalRequest,
  CaptureManualCandidatesRequest,
  CaptureManualCandidatesResponse,
  CounterScheduleChangeProposalRequest,
  CreateScheduleChangeRequest,
  EncounterProviderSync,
  EncounterScheduleSnapshot,
  EncounterView,
  GetMatchCenterResponse,
  ListCompetitionEncountersResponse,
  ListEncounterCandidatesResponse,
  ListManualCandidatesResponse,
  ListScheduleChangeRequestsResponse,
  RequestEncounterProviderSyncResponse,
  RejectScheduleChangeProposalRequest,
  ResolveScheduleChangeRequest,
  RunScheduleChangeExpiryResponse,
  ScheduleChangeCommandResponse,
  ScheduleChangeRequest,
} from "@/http/openapi/components.ts";
import {
  listCompetitionEncountersQuerySchema,
  upsertEncounterScheduleSnapshotRequestSchema,
} from "@futrob/api-contracts";

export const listEncounterCandidatesRoute = defineRoute({
  method: "get",
  path: "/encounters/{encounterId}/candidates",
  operationId: "listEncounterCandidates",
  tags: ["encounters"],
  summary: "List authorized persisted provider-match candidates for an encounter",
  params: pathParams(["encounterId"]),
  success: {
    status: 200,
    description: "Candidate list or a safe connection state",
    schema: ListEncounterCandidatesResponse,
  },
  errors: [401, 404, 503],
});

const MANUAL_CANDIDATE_ERRORS = {
  403: "The actor neither speaks for the Team nor approves results (`game_data.manual_capture_forbidden`)",
  404: "Encounter not found in this organization (`game_data.manual_capture_encounter_not_found`)",
} as const;

export const captureManualCandidatesRoute = defineRoute({
  method: "post",
  path: "/organizations/{organizationId}/encounters/{encounterId}/manual-candidates",
  operationId: "captureManualCandidates",
  tags: ["encounters"],
  summary: "Type in the result of every official slot as candidates",
  description:
    "Only for competitions whose `resultSource` is `manual`. Nothing competitive changes: the returned references must still be proposed and confirmed through the official selection, or approved by an operator. Repeating the same content returns the stored candidates, so a rival who types the same result can confirm the pending proposal.",
  params: pathParams(["organizationId", "encounterId"]),
  body: CaptureManualCandidatesRequest,
  success: {
    status: 200,
    description: "The candidates, in slot order",
    schema: CaptureManualCandidatesResponse,
  },
  errors: [400, 401, 403, 404, 409, 503],
  errorDescriptions: {
    ...MANUAL_CANDIDATE_ERRORS,
    400: "Malformed body (`api.validation_error`), wrong slots (`game_data.manual_capture_invalid_slots`), an impossible score (`game_data.manual_capture_invalid_score`), a player outside the Team's roster or repeated (`game_data.manual_capture_invalid_player`), impossible counts (`game_data.manual_capture_invalid_stats`), or goals and assists that exceed the Team's score (`game_data.manual_capture_invalid_totals`)",
    409: "The competition takes its results from EA (`game_data.encounter_result_source_not_manual`) or does not capture individual statistics (`game_data.manual_player_stats_disabled`), or a match has not reached its scheduled start (`game_data.manual_capture_slot_not_started`)",
    503: "The candidates could not be stored; nothing was saved (`results.candidate_data_unavailable`)",
  },
});

export const listManualCandidatesRoute = defineRoute({
  method: "get",
  path: "/organizations/{organizationId}/encounters/{encounterId}/manual-candidates",
  operationId: "listManualCandidates",
  tags: ["encounters"],
  summary: "Read an Encounter's typed-in candidates and what a capture needs",
  description:
    "For the Encounter's captains, vice-captains, staff and organizers. When the competition captures individual statistics it includes both rosters, so either captain can record both Teams and review what the rival recorded.",
  params: pathParams(["organizationId", "encounterId"]),
  success: {
    status: 200,
    description: "Slots, Teams with their rosters, and candidates, newest first",
    schema: ListManualCandidatesResponse,
  },
  errors: [401, 403, 404, 409],
  errorDescriptions: {
    ...MANUAL_CANDIDATE_ERRORS,
    409: "The competition takes its results from EA (`game_data.encounter_result_source_not_manual`)",
  },
});

const ENCOUNTER_SYNC_ERRORS = {
  403: "The actor sees the Encounter or its organization but cannot propose its official selection (`game_data.encounter_sync_forbidden`)",
  404: "Encounter not found, or not visible to the actor (`scheduling.encounter_not_found`)",
  409: "The competition's results are manual (`game_data.encounter_result_source_manual`), or a Team has no connected EA club (`game_data.encounter_clubs_not_connected`, `details.sides`) or not an EA Clubs one (`game_data.encounter_clubs_provider_mismatch`)",
} as const;

export const requestEncounterProviderSyncRoute = defineRoute({
  method: "post",
  path: "/encounters/{encounterId}/provider-sync",
  operationId: "requestEncounterProviderSync",
  tags: ["encounters"],
  summary: "Sync both Teams' EA clubs for an Encounter's candidates",
  description:
    "Persists one recent-matches job per club and EA mode that has no active job and is past its cooldown, charging the monthly quota only for those. A repeated request returns the current state and creates nothing.",
  params: pathParams(["encounterId"]),
  success: {
    status: 202,
    description: "The sync state and the jobs this request created",
    schema: RequestEncounterProviderSyncResponse,
  },
  errors: [401, 402, 403, 404, 409],
  errorDescriptions: {
    ...ENCOUNTER_SYNC_ERRORS,
    402: `${PLAN_GATED_DESCRIPTION} (\`game_data.sync_quota_exhausted\`); no job was created`,
  },
});

export const getEncounterProviderSyncRoute = defineRoute({
  method: "get",
  path: "/encounters/{encounterId}/provider-sync",
  operationId: "getEncounterProviderSync",
  tags: ["encounters"],
  summary: "Read the state of an Encounter's EA sync",
  params: pathParams(["encounterId"]),
  success: {
    status: 200,
    description: "The latest sync of both clubs, and when a new one may start",
    schema: EncounterProviderSync,
  },
  errors: [401, 403, 404, 409],
  errorDescriptions: ENCOUNTER_SYNC_ERRORS,
});

export const getEncounterViewRoute = defineRoute({
  method: "get",
  path: "/organizations/{organizationId}/encounters/{encounterId}",
  operationId: "getEncounterView",
  tags: ["encounters"],
  summary: "Get an Encounter with both Teams, its competition time zone and every slot start",
  params: pathParams(["organizationId", "encounterId"]),
  success: {
    status: 200,
    description: "The Encounter as an actor with `encounters.read` sees it",
    schema: EncounterView,
  },
  errors: [401, 404],
});

export const getMatchCenterRoute = defineRoute({
  method: "get",
  path: "/organizations/{organizationId}/encounters/{encounterId}/match-center",
  operationId: "getMatchCenter",
  tags: ["encounters"],
  summary: "Read the complete Match Center for an Encounter in one request",
  description:
    "Requires `encounters.read` on the Encounter (otherwise 404). Evaluates section-level " +
    "permissions and team/operator access in a single batch and returns candidates, schedule " +
    "changes, provider sync status, and authorized official selection views with per-section " +
    "`forbidden` / `not_applicable` states.",
  params: pathParams(["organizationId", "encounterId"]),
  success: {
    status: 200,
    description: "Composite Match Center payload",
    schema: GetMatchCenterResponse,
  },
  errors: [401, 404],
});

export const listCompetitionEncountersRoute = defineRoute({
  method: "get",
  path: "/organizations/{organizationId}/competitions/{competitionId}/encounters",
  operationId: "listCompetitionEncounters",
  tags: ["encounters"],
  summary: "List the active fixture's Encounters the actor may read, with both Teams and status",
  params: pathParams(["organizationId", "competitionId"]),
  query: listCompetitionEncountersQuerySchema,
  success: {
    status: 200,
    description: "Encounters earliest first, in the competition time zone's frame",
    schema: ListCompetitionEncountersResponse,
  },
  errors: [400, 401, 404],
});

export const getEncounterScheduleSnapshotRoute = defineRoute({
  method: "get",
  path: "/encounters/{encounterId}/schedule-snapshot",
  operationId: "getEncounterScheduleSnapshot",
  tags: ["encounters"],
  summary: "Get the authorized persisted scheduling snapshot for an encounter",
  params: pathParams(["encounterId"]),
  success: {
    status: 200,
    description: "Encounter scope and participating teams",
    schema: EncounterScheduleSnapshot,
  },
  errors: [401, 404],
});

export const upsertEncounterScheduleSnapshotRoute = defineRoute({
  method: "put",
  path: "/encounters/{encounterId}/schedule-snapshot",
  operationId: "upsertEncounterScheduleSnapshot",
  tags: ["encounters"],
  summary: "Create or update the persisted scheduling projection",
  params: pathParams(["encounterId"]),
  body: upsertEncounterScheduleSnapshotRequestSchema,
  success: {
    status: 200,
    description: "Persisted scheduling projection",
    schema: EncounterScheduleSnapshot,
  },
  errors: [400, 401, 403, 409],
});

export const runScheduleChangeExpiryRoute = defineRoute({
  method: "post",
  path: "/internal/scheduling/reschedule-expiry/run",
  operationId: "runScheduleChangeExpiry",
  tags: ["encounters"],
  summary: "Recover expired schedule-change proposals and escalate pending requests",
  description:
    "Service-only runner authenticated with the internal bearer secret. Uses API time and the existing provisioned SCHEDULING_SYSTEM_ACTOR_ID; accepts no caller actor or timestamp. Processes durable pending work idempotently. The request remains active when escalated; silence never changes the fixture, consumes quota or approves a result.",
  success: {
    status: 200,
    description: "Escalated and concurrently skipped requests in the batch",
    schema: RunScheduleChangeExpiryResponse,
  },
  errors: [401, 409, 503],
  errorDescriptions: { 503: "Provisioned system actor unavailable" },
});

export const listScheduleChangeRequestsRoute = defineRoute({
  method: "get",
  path: "/encounters/{encounterId}/schedule-change-requests",
  operationId: "listScheduleChangeRequests",
  tags: ["encounters"],
  summary: "List authorized schedule-change requests for an encounter, including closed history",
  description:
    "Computed for the authenticated actor at API time. Each request lists `allowedActions` and `blockedActions` (accept, reject and counter each appear in exactly one) plus `respondAs`, the responder accept and reject must send. `resolve` is allowed only on an escalated request for an actor with encounters.reschedule.resolve. A response is blocked once API time reaches the current proposal's `responseDeadline`, even before the expiry runner escalates it. `creation` lists the Teams the actor may request for and every scope with its current start, each with a `blockedReason`. Minimum notice and version races are not predicted; the commands still return them as errors.",
  params: pathParams(["encounterId"]),
  success: {
    status: 200,
    description: "Schedule-change requests in deterministic order",
    schema: ListScheduleChangeRequestsResponse,
  },
  errors: [401, 404],
});

export const createScheduleChangeRequestRoute = defineRoute({
  method: "post",
  path: "/encounters/{encounterId}/schedule-change-requests",
  operationId: "createScheduleChangeRequest",
  tags: ["encounters"],
  summary: "Create a schedule-change request without changing the fixture",
  description:
    "The proposal stores its UTC responseDeadline anchored to API createdAt plus the stage's rescheduleProposalExpiryHours (integer 1–72, default 12). It differs from minimum notice. An escalated request remains active and blocks incompatible requests. Create, counter and accept revalidate the stage's current minimum notice against the current and proposed times of every affected slot, including organizer consent. The exact boundary is inclusive; current times at or before now are exempt. Zero disables notice only: proposed dates must still be strictly future. A violation is 409 `scheduling.reschedule_notice_not_met`, with `details.anchor` equal to `current` or `proposed` (current takes priority). No request, consent, schedule or quota changes persist on denial. Recorded replays do not revalidate notice. The response carries empty capabilities; read the list for them.",
  params: pathParams(["encounterId"]),
  body: CreateScheduleChangeRequest,
  success: {
    status: 200,
    description: "Created or replayed request",
    schema: ScheduleChangeRequest,
  },
  errors: [400, 401, 403, 404, 409],
});

export const getScheduleChangeRequestRoute = defineRoute({
  method: "get",
  path: "/encounters/{encounterId}/schedule-change-requests/{requestId}",
  operationId: "getScheduleChangeRequest",
  tags: ["encounters"],
  summary:
    "Read one schedule-change request with proposals, decisions, application and operator audit",
  description:
    "Includes `allowedActions`, `respondAs` and `blockedActions` for the authenticated actor, computed as in the list. Readable by actors who can read the Encounter; anyone else gets 404 `scheduling.schedule_change_encounter_not_found`. An unknown request, or one of another Encounter, is 404 `scheduling.schedule_change_request_not_found`.",
  params: pathParams(["encounterId", "requestId"]),
  success: {
    status: 200,
    description: "The request and its full history",
    schema: ScheduleChangeRequest,
  },
  errors: [401, 404],
});

export const acceptScheduleChangeProposalRoute = defineRoute({
  method: "post",
  path: "/encounters/{encounterId}/schedule-change-requests/{requestId}/proposals/{proposalId}/accept",
  operationId: "acceptScheduleChangeProposal",
  tags: ["encounters"],
  summary: "Consent to the current proposal; the last required consent applies the new schedule",
  description:
    "Answers the current proposal of an open request at `expectedVersion` only while API time is strictly before its persisted UTC responseDeadline. At the deadline or later it fails with 409 scheduling.schedule_change_response_window_closed even if the expiry runner is delayed. The actor comes from service authentication; `responder` (or `teamId`) is only the capacity claimed, and the server authorizes it. Repeating `commandKey` with the same payload replays the original outcome with `replayed: true` and no new effect. Create, counter and accept revalidate the stage's current minimum notice against the current and proposed times of every affected slot, including organizer consent. The exact boundary is inclusive; current times at or before now are exempt. Zero disables notice only: proposed dates must still be strictly future. A violation is 409 `scheduling.reschedule_notice_not_met`, with `details.anchor` equal to `current` or `proposed` (current takes priority). No request, consent, schedule or quota changes persist on denial. Recorded replays do not revalidate notice. Failures carry a stable `code`: 400 `api.validation_error`, `scheduling.invalid_schedule_change_request`, `scheduling.invalid_schedule_change_date` (also a `timeZone` other than the competition's), `scheduling.invalid_schedule_change_reason`, `scheduling.invalid_schedule_change_scope`; 403 `authorization.forbidden`, `scheduling.schedule_change_self_response_forbidden`, `scheduling.schedule_change_authority_not_required`; 404 `scheduling.schedule_change_encounter_not_found`, `scheduling.schedule_change_request_not_found`; 409 `scheduling.schedule_change_version_conflict`, `scheduling.schedule_change_proposal_stale`, `scheduling.schedule_change_request_closed`, `scheduling.schedule_change_response_window_closed`, `scheduling.schedule_change_consent_already_recorded`, `scheduling.schedule_change_idempotency_conflict`, `scheduling.schedule_change_approval_not_configured`, `scheduling.rescheduling_disabled`, `scheduling.encounter_not_editable_for_schedule_change`, `scheduling.reschedule_limit_reached`, `scheduling.fixture_update_conflict`.",
  params: pathParams(["encounterId", "requestId", "proposalId"]),
  body: AcceptScheduleChangeProposalRequest,
  success: {
    status: 200,
    description: "The request as the command left it, or its replay",
    schema: ScheduleChangeCommandResponse,
  },
  errors: [400, 401, 403, 404, 409],
});

export const rejectScheduleChangeProposalRoute = defineRoute({
  method: "post",
  path: "/encounters/{encounterId}/schedule-change-requests/{requestId}/proposals/{proposalId}/reject",
  operationId: "rejectScheduleChangeProposal",
  tags: ["encounters"],
  summary: "Reject the current proposal and close the request without changing the schedule",
  description:
    "Answers the current proposal of an open request at `expectedVersion` only while API time is strictly before its persisted UTC responseDeadline. At the deadline or later it fails with 409 scheduling.schedule_change_response_window_closed even if the expiry runner is delayed. The actor comes from service authentication; `responder` (or `teamId`) is only the capacity claimed, and the server authorizes it. Repeating `commandKey` with the same payload replays the original outcome with `replayed: true` and no new effect. Reject does not enforce minimum reschedule notice. Failures carry a stable `code`: 400 `api.validation_error`, `scheduling.invalid_schedule_change_request`, `scheduling.invalid_schedule_change_date` (also a `timeZone` other than the competition's), `scheduling.invalid_schedule_change_reason`, `scheduling.invalid_schedule_change_scope`; 403 `authorization.forbidden`, `scheduling.schedule_change_self_response_forbidden`, `scheduling.schedule_change_authority_not_required`; 404 `scheduling.schedule_change_encounter_not_found`, `scheduling.schedule_change_request_not_found`; 409 `scheduling.schedule_change_version_conflict`, `scheduling.schedule_change_proposal_stale`, `scheduling.schedule_change_request_closed`, `scheduling.schedule_change_response_window_closed`, `scheduling.schedule_change_consent_already_recorded`, `scheduling.schedule_change_idempotency_conflict`, `scheduling.schedule_change_approval_not_configured`, `scheduling.rescheduling_disabled`, `scheduling.encounter_not_editable_for_schedule_change`, `scheduling.reschedule_limit_reached`, `scheduling.fixture_update_conflict`.",
  params: pathParams(["encounterId", "requestId", "proposalId"]),
  body: RejectScheduleChangeProposalRequest,
  success: {
    status: 200,
    description: "The request as the command left it, or its replay",
    schema: ScheduleChangeCommandResponse,
  },
  errors: [400, 401, 403, 404, 409],
});

export const counterScheduleChangeProposalRoute = defineRoute({
  method: "post",
  path: "/encounters/{encounterId}/schedule-change-requests/{requestId}/proposals/{proposalId}/counter",
  operationId: "counterScheduleChangeProposal",
  tags: ["encounters"],
  summary: "Answer the current proposal with a new date in the competition time zone",
  description:
    "Answers the current proposal of an open request at `expectedVersion` only while API time is strictly before its persisted UTC responseDeadline. At the deadline or later it fails with 409 scheduling.schedule_change_response_window_closed even if the expiry runner is delayed. The actor comes from service authentication; `responder` (or `teamId`) is only the capacity claimed, and the server authorizes it. Repeating `commandKey` with the same payload replays the original outcome with `replayed: true` and no new effect. Create, counter and accept revalidate the stage's current minimum notice against the current and proposed times of every affected slot, including organizer consent. The exact boundary is inclusive; current times at or before now are exempt. Zero disables notice only: proposed dates must still be strictly future. A violation is 409 `scheduling.reschedule_notice_not_met`, with `details.anchor` equal to `current` or `proposed` (current takes priority). No request, consent, schedule or quota changes persist on denial. Recorded replays do not revalidate notice. Failures carry a stable `code`: 400 `api.validation_error`, `scheduling.invalid_schedule_change_request`, `scheduling.invalid_schedule_change_date` (also a `timeZone` other than the competition's), `scheduling.invalid_schedule_change_reason`, `scheduling.invalid_schedule_change_scope`; 403 `authorization.forbidden`, `scheduling.schedule_change_self_response_forbidden`, `scheduling.schedule_change_authority_not_required`; 404 `scheduling.schedule_change_encounter_not_found`, `scheduling.schedule_change_request_not_found`; 409 `scheduling.schedule_change_version_conflict`, `scheduling.schedule_change_proposal_stale`, `scheduling.schedule_change_request_closed`, `scheduling.schedule_change_response_window_closed`, `scheduling.schedule_change_consent_already_recorded`, `scheduling.schedule_change_idempotency_conflict`, `scheduling.schedule_change_approval_not_configured`, `scheduling.rescheduling_disabled`, `scheduling.encounter_not_editable_for_schedule_change`, `scheduling.reschedule_limit_reached`, `scheduling.fixture_update_conflict`.",
  params: pathParams(["encounterId", "requestId", "proposalId"]),
  body: CounterScheduleChangeProposalRequest,
  success: {
    status: 200,
    description: "The request as the command left it, or its replay",
    schema: ScheduleChangeCommandResponse,
  },
  errors: [400, 401, 403, 404, 409],
});

export const resolveScheduleChangeRequestRoute = defineRoute({
  method: "post",
  path: "/encounters/{encounterId}/schedule-change-requests/{requestId}/resolve",
  operationId: "resolveScheduleChangeRequest",
  tags: ["encounters"],
  summary:
    "Resolve an escalated request by setting a date, keeping it or recording walkover intent",
  description:
    "Requires encounters.reschedule.resolve for the Encounter scope. Only escalated requests can be resolved. schedule_set applies the request scope atomically and consumes the opening Team's quota; minimum notice does not block it. schedule_kept and walkover_intended keep the schedule and quota. Walkover is Scheduling intent only: no OfficialResult or official statistics are created. A nonempty reason, current proposal, expectedVersion and commandKey are required; identical retries replay the original outcome. Invalid outcomes produce 400 scheduling.invalid_schedule_change_resolution. Failures carry a stable `code`: 400 `api.validation_error`, `scheduling.invalid_schedule_change_request`, `scheduling.invalid_schedule_change_date` (also a `timeZone` other than the competition's), `scheduling.invalid_schedule_change_reason`, `scheduling.invalid_schedule_change_scope`; 403 `authorization.forbidden`, `scheduling.schedule_change_self_response_forbidden`, `scheduling.schedule_change_authority_not_required`; 404 `scheduling.schedule_change_encounter_not_found`, `scheduling.schedule_change_request_not_found`; 409 `scheduling.schedule_change_version_conflict`, `scheduling.schedule_change_proposal_stale`, `scheduling.schedule_change_request_closed`, `scheduling.schedule_change_response_window_closed`, `scheduling.schedule_change_consent_already_recorded`, `scheduling.schedule_change_idempotency_conflict`, `scheduling.schedule_change_approval_not_configured`, `scheduling.rescheduling_disabled`, `scheduling.encounter_not_editable_for_schedule_change`, `scheduling.reschedule_limit_reached`, `scheduling.fixture_update_conflict`.",
  params: pathParams(["encounterId", "requestId"]),
  body: ResolveScheduleChangeRequest,
  success: {
    status: 200,
    description: "Resolved request and audit, or replay",
    schema: ScheduleChangeCommandResponse,
  },
  errors: [400, 401, 403, 404, 409],
});
