import type { MemberAccessGrantDto, UpsertAccessGrantRequest } from "@futrob/api-contracts";
import type { FutrobApiError } from "@futrob/sdk";
import { futrobApiError } from "@futrob/sdk/testing";

/** How a story's grant or revocation answers. */
export type GrantWriteStory = "success" | "pending" | "forbidden" | "staffLimit" | "lastOrganizer";

const STORY_REQUEST_ID = "2170e2f6-a47e-4338-83c3-27c054630810";

const GRANT_WRITE_FAILURES = {
  forbidden: { code: "authorization.forbidden", status: 403 },
  staffLimit: { code: "organizations.staff_limit_reached", status: 402 },
  lastOrganizer: { code: "authorization.last_organizer", status: 409 },
} as const;

export function writeFailure(
  write: Exclude<GrantWriteStory, "success" | "pending">,
): FutrobApiError {
  const { code, status } = GRANT_WRITE_FAILURES[write];
  return futrobApiError(status, code, { requestId: STORY_REQUEST_ID });
}

export function loadFailure(): FutrobApiError {
  return futrobApiError(503, "api.unavailable", { requestId: STORY_REQUEST_ID });
}

export function grant(input: UpsertAccessGrantRequest, id: string): MemberAccessGrantDto {
  return {
    id,
    competitionId: input.scopeType === "competition" ? input.scopeId : null,
    organizationId: input.organizationId,
    actorId: input.targetActorId,
    permission: input.permission,
    effect: input.effect,
    scopeType: input.scopeType,
    scopeId: input.scopeId,
    grantedByActorId: "actor-story",
    reason: input.reason ?? null,
    createdAt: "2026-08-01T12:00:00.000Z",
    updatedAt: "2026-08-01T12:00:00.000Z",
  };
}
