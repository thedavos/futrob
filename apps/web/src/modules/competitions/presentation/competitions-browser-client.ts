import {
  apiErrorDetailsSchema,
  type ApiErrorDetails,
  createCompetitionDraftRequestSchema,
  createCompetitionDraftResponseSchema,
  exploreCompetitionsQuerySchema,
  exploreCompetitionsResponseSchema,
  openCompetitionsResponseSchema,
  type CompetitionPlatformDto,
  type OpenCompetitionsResponse,
  getCompetitionDraftResponseSchema,
  getExploreCompetitionResponseSchema,
  listOrganizationCompetitionsResponseSchema,
  listAccessibleCompetitionsResponseSchema,
  type CreateCompetitionDraftRequest,
  type CreateCompetitionDraftResponse,
  type ExploreCompetitionsQueryInput,
  type ExploreCompetitionsResponse,
  type GetCompetitionDraftResponse,
  type GetExploreCompetitionResponse,
  type ListOrganizationCompetitionsResponse,
  type ListAccessibleCompetitionsResponse,
  updateCompetitionDraftRequestSchema,
  updateCompetitionDraftResponseSchema,
  competitionParticipantInputSchema,
  listCompetitionParticipantsResponseSchema,
  addCompetitionParticipantResponseSchema,
  publishCompetitionResponseSchema,
  competitionRegistrationResponseSchema,
  competitionLifecycleResponseSchema,
  type CompetitionLifecycleResponse,
  type FinishCompetitionRequest,
  updateCompetitionCoverRequestSchema,
  updateCompetitionCoverResponseSchema,
  type UpdateCompetitionCoverRequest,
  type UpdateCompetitionCoverResponse,
  updateCompetitionExploreListingRequestSchema,
  updateCompetitionExploreListingResponseSchema,
  type CompetitionExploreListingDto,
  type UpdateCompetitionExploreListingResponse,
  applyToCompetitionResponseSchema,
  getMyCompetitionApplicationResponseSchema,
  type ApplyToCompetitionRequest,
  type ApplyToCompetitionResponse,
  type GetMyCompetitionApplicationResponse,
  type CompetitionRegistrationResponse,
  listOrganizationTeamsResponseSchema,
  type UpdateCompetitionDraftRequest,
  type UpdateCompetitionDraftResponse,
  type CompetitionParticipantInput,
  type ListCompetitionParticipantsResponse,
  type AddCompetitionParticipantResponse,
  type PublishCompetitionResponse,
  type ListOrganizationTeamsResponse,
} from "@futrob/api-contracts";
import { z } from "zod";
import { requestBrowserJson } from "@/shared/infrastructure/http/browser-json-request.ts";
import type { UnparsedResponseBody } from "@/shared/infrastructure/http/browser-api-error.ts";
import { MAX_COVER_EDGE, shrinkImage } from "@/shared/infrastructure/media/shrink-image.ts";

/** Landing search of open competitions: a name, empty for any, and a platform, null for any. */
export type OpenCompetitionsFilters = {
  readonly q: string;
  readonly platform: CompetitionPlatformDto | null;
};

export class CompetitionsClientError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message?: string,
    /** The API error's details, such as the unofficial Encounters that stop a finish. */
    readonly details: ApiErrorDetails = {},
  ) {
    super(message ?? code);
    this.name = "CompetitionsClientError";
  }
}

type SignalOption = { readonly signal?: AbortSignal };

function createCompetitionsError(status: number, code: string): CompetitionsClientError {
  return new CompetitionsClientError(status, code);
}

async function requestCompetitionsJson<T>(input: {
  readonly path: string;
  readonly method: "GET" | "PATCH" | "POST" | "DELETE";
  readonly body?: unknown;
  readonly signal?: AbortSignal;
  readonly schema: z.ZodType<T>;
  readonly fallbackCode: string;
}): Promise<T> {
  return requestBrowserJson({
    ...input,
    createError: (status, error) => createCompetitionsError(status, error.code),
  });
}

function competitionJsonHeaders(hasBody: boolean): HeadersInit {
  if (hasBody) {
    return { Accept: "application/json", "Content-Type": "application/json" };
  }
  return { Accept: "application/json" };
}

async function competitionRequest<T>(
  path: string,
  options: {
    readonly method: "GET" | "PATCH" | "POST" | "PUT" | "DELETE";
    readonly body?: unknown;
    readonly signal?: AbortSignal;
  },
  schema: z.ZodType<T>,
): Promise<T> {
  const response = await fetch(path, {
    method: options.method,
    credentials: "include",
    headers: competitionJsonHeaders(options.body !== undefined),
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: options.signal,
  });
  const raw: unknown = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    throw new CompetitionsClientError(
      response.status,
      errorCode(raw, "competitions.request_failed"),
      undefined,
      errorDetails(raw),
    );
  }
  return schema.parse(raw);
}

export async function exploreCompetitions(
  query: ExploreCompetitionsQueryInput = {},
  options?: SignalOption,
): Promise<ExploreCompetitionsResponse> {
  const parsed = exploreCompetitionsQuerySchema.parse(query);
  const search = new URLSearchParams();
  if (parsed.q) search.set("q", parsed.q);
  if (parsed.format) search.set("format", parsed.format);
  if (parsed.status) search.set("status", parsed.status);
  if (parsed.region) search.set("region", parsed.region);
  if (parsed.platform) search.set("platform", parsed.platform);
  search.set("sort", parsed.sort);
  search.set("limit", String(parsed.limit));
  if (parsed.cursor) search.set("cursor", parsed.cursor);
  return requestCompetitionsJson({
    path: `/api/v1/competitions/explore?${search.toString()}`,
    method: "GET",
    signal: options?.signal,
    schema: exploreCompetitionsResponseSchema,
    fallbackCode: "competitions.explore_failed",
  });
}

export async function getExploreCompetition(
  competitionId: string,
  options?: SignalOption,
): Promise<GetExploreCompetitionResponse> {
  return requestCompetitionsJson({
    path: `/api/v1/competitions/explore/${encodeURIComponent(competitionId)}`,
    method: "GET",
    signal: options?.signal,
    schema: getExploreCompetitionResponseSchema,
    fallbackCode: "competitions.explore_detail_failed",
  });
}

export async function getMyCompetitionApplication(
  competitionId: string,
  options?: SignalOption,
): Promise<GetMyCompetitionApplicationResponse> {
  return requestCompetitionsJson({
    path: `/api/v1/competitions/explore/${encodeURIComponent(competitionId)}/application`,
    method: "GET",
    signal: options?.signal,
    schema: getMyCompetitionApplicationResponseSchema,
    fallbackCode: "competitions.application_failed",
  });
}

export async function applyToCompetition(
  competitionId: string,
  input: ApplyToCompetitionRequest,
): Promise<ApplyToCompetitionResponse> {
  return requestCompetitionsJson({
    path: `/api/v1/competitions/explore/${encodeURIComponent(competitionId)}/application`,
    method: "POST",
    body: input,
    schema: applyToCompetitionResponseSchema,
    fallbackCode: "competitions.apply_failed",
  });
}

export async function listMyAccessibleCompetitions(
  options?: SignalOption,
): Promise<ListAccessibleCompetitionsResponse> {
  return requestCompetitionsJson({
    path: "/api/v1/competitions/mine",
    method: "GET",
    signal: options?.signal,
    schema: listAccessibleCompetitionsResponseSchema,
    fallbackCode: "competitions.mine_failed",
  });
}

export async function listOrganizationCompetitions(
  organizationId: string,
  options?: { readonly include?: "participants"; readonly signal?: AbortSignal },
): Promise<ListOrganizationCompetitionsResponse> {
  const suffix = options?.include ? `?include=${encodeURIComponent(options.include)}` : "";
  return requestCompetitionsJson({
    path: `/api/v1/organizations/${encodeURIComponent(organizationId)}/competitions${suffix}`,
    method: "GET",
    signal: options?.signal,
    schema: listOrganizationCompetitionsResponseSchema,
    fallbackCode: "competitions.list_failed",
  });
}

export async function getCompetitionDraft(
  organizationId: string,
  competitionId: string,
  options?: SignalOption,
): Promise<GetCompetitionDraftResponse> {
  return requestCompetitionsJson({
    path: `/api/v1/organizations/${encodeURIComponent(organizationId)}/competitions/${encodeURIComponent(competitionId)}`,
    method: "GET",
    signal: options?.signal,
    schema: getCompetitionDraftResponseSchema,
    fallbackCode: "competitions.load_failed",
  });
}

const uploadedCoverSchema = z.object({ key: z.string().min(1) });

/** PUT raw bytes; the Worker sniffs the type and stores under the organization prefix. */
export async function uploadCompetitionCover(
  organizationId: string,
  creationKey: string,
  file: File,
): Promise<{ readonly key: string }> {
  const image = await shrinkImage(file, MAX_COVER_EDGE);
  const response = await fetch(
    `/api/v1/organizations/${encodeURIComponent(organizationId)}/competitions/covers/${encodeURIComponent(creationKey)}`,
    {
      method: "PUT",
      credentials: "include",
      headers: { Accept: "application/json", "Content-Type": image.type },
      body: image,
    },
  );
  const raw: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw createCompetitionsError(response.status, errorCode(raw, "media.upload_failed"));
  }
  return uploadedCoverSchema.parse(raw);
}

export function updateCompetitionCover(
  organizationId: string,
  competitionId: string,
  input: UpdateCompetitionCoverRequest,
): Promise<UpdateCompetitionCoverResponse> {
  return competitionRequest(
    `/api/v1/organizations/${encodeURIComponent(organizationId)}/competitions/${encodeURIComponent(competitionId)}/cover`,
    { method: "PUT", body: updateCompetitionCoverRequestSchema.parse(input) },
    updateCompetitionCoverResponseSchema,
  );
}

/** Signed-out landing list of open, listed competitions, limited per IP. */
export function listOpenCompetitions(
  filters: OpenCompetitionsFilters,
  options?: SignalOption,
): Promise<OpenCompetitionsResponse> {
  const params = new URLSearchParams();
  const q = filters.q.trim();
  if (q) params.set("q", q);
  if (filters.platform) params.set("platform", filters.platform);
  const search = params.size > 0 ? `?${params.toString()}` : "";
  return requestCompetitionsJson({
    path: `/api/v1/public/competitions/explore${search}`,
    method: "GET",
    signal: options?.signal,
    schema: openCompetitionsResponseSchema,
    fallbackCode: "competitions.open_list_failed",
  });
}

export function updateCompetitionExploreListing(
  organizationId: string,
  competitionId: string,
  exploreListing: CompetitionExploreListingDto,
): Promise<UpdateCompetitionExploreListingResponse> {
  return competitionRequest(
    `/api/v1/organizations/${encodeURIComponent(organizationId)}/competitions/${encodeURIComponent(competitionId)}/explore-listing`,
    { method: "PUT", body: updateCompetitionExploreListingRequestSchema.parse({ exploreListing }) },
    updateCompetitionExploreListingResponseSchema,
  );
}

export async function createCompetitionDraft(
  organizationId: string,
  input: CreateCompetitionDraftRequest,
): Promise<CreateCompetitionDraftResponse> {
  const body = createCompetitionDraftRequestSchema.parse(input);
  return requestCompetitionsJson({
    path: `/api/v1/organizations/${encodeURIComponent(organizationId)}/competitions`,
    method: "POST",
    body,
    schema: createCompetitionDraftResponseSchema,
    fallbackCode: "competitions.create_failed",
  });
}

export function updateCompetitionDraft(
  organizationId: string,
  competitionId: string,
  input: UpdateCompetitionDraftRequest,
): Promise<UpdateCompetitionDraftResponse> {
  const body = updateCompetitionDraftRequestSchema.parse(input);
  return competitionRequest(
    `/api/v1/organizations/${encodeURIComponent(organizationId)}/competitions/${encodeURIComponent(competitionId)}`,
    { method: "PATCH", body },
    updateCompetitionDraftResponseSchema,
  );
}

export function listCompetitionParticipants(
  organizationId: string,
  competitionId: string,
  options?: SignalOption,
): Promise<ListCompetitionParticipantsResponse> {
  return competitionRequest(
    `/api/v1/organizations/${encodeURIComponent(organizationId)}/competitions/${encodeURIComponent(competitionId)}/participants`,
    { method: "GET", signal: options?.signal },
    listCompetitionParticipantsResponseSchema,
  );
}

export function listOrganizationTeams(
  organizationId: string,
  options?: SignalOption,
): Promise<ListOrganizationTeamsResponse> {
  return competitionRequest(
    `/api/v1/organizations/${encodeURIComponent(organizationId)}/teams`,
    { method: "GET", signal: options?.signal },
    listOrganizationTeamsResponseSchema,
  );
}

export function addCompetitionParticipant(
  organizationId: string,
  competitionId: string,
  input: CompetitionParticipantInput,
): Promise<AddCompetitionParticipantResponse> {
  const body = competitionParticipantInputSchema.parse(input);
  return competitionRequest(
    `/api/v1/organizations/${encodeURIComponent(organizationId)}/competitions/${encodeURIComponent(competitionId)}/participants`,
    { method: "POST", body },
    addCompetitionParticipantResponseSchema,
  );
}

export function removeCompetitionParticipant(
  organizationId: string,
  competitionId: string,
  entryId: string,
): Promise<void> {
  return competitionRequest(
    `/api/v1/organizations/${encodeURIComponent(organizationId)}/competitions/${encodeURIComponent(competitionId)}/participants/${encodeURIComponent(entryId)}`,
    { method: "DELETE" },
    z.null().transform(() => undefined),
  );
}

export function publishCompetition(
  organizationId: string,
  competitionId: string,
): Promise<PublishCompetitionResponse> {
  return competitionRequest(
    `/api/v1/organizations/${encodeURIComponent(organizationId)}/competitions/${encodeURIComponent(competitionId)}/publish`,
    { method: "POST" },
    publishCompetitionResponseSchema,
  );
}

export function setCompetitionRegistration(
  organizationId: string,
  competitionId: string,
  action: "open" | "close",
): Promise<CompetitionRegistrationResponse> {
  return competitionRequest(
    `/api/v1/organizations/${encodeURIComponent(organizationId)}/competitions/${encodeURIComponent(competitionId)}/registration/${action}`,
    { method: "POST" },
    competitionRegistrationResponseSchema,
  );
}

/** Organizer lifecycle commands (issue #355); `delete_draft` answers no body. */
export type CompetitionLifecycleCommand =
  | { readonly action: "pause" | "resume" | "archive" }
  | ({ readonly action: "finish" } & FinishCompetitionRequest)
  | { readonly action: "delete_draft" };

export function runCompetitionLifecycleCommand(
  organizationId: string,
  competitionId: string,
  command: CompetitionLifecycleCommand,
): Promise<CompetitionLifecycleResponse | null> {
  const base = `/api/v1/organizations/${encodeURIComponent(organizationId)}/competitions/${encodeURIComponent(competitionId)}`;
  if (command.action === "delete_draft") {
    return competitionRequest(base, { method: "DELETE" }, z.null());
  }
  const { action, ...rest } = command;
  return competitionRequest(
    `${base}/${action}`,
    action === "finish" ? { method: "POST", body: rest } : { method: "POST" },
    competitionLifecycleResponseSchema,
  );
}

const errorBodySchema = z.object({ code: z.string() });
const errorDetailsBodySchema = z.object({ details: apiErrorDetailsSchema });

function errorDetails(raw: UnparsedResponseBody): ApiErrorDetails {
  const parsed = errorDetailsBodySchema.safeParse(raw);
  return parsed.success ? parsed.data.details : {};
}

function errorCode(raw: UnparsedResponseBody, fallback: string): string {
  const parsed = errorBodySchema.safeParse(raw);
  return parsed.success ? parsed.data.code : fallback;
}
