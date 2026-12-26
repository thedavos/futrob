import { captureManualCandidatesRequestSchema } from "@futrob/api-contracts";
import {
  handleAuthenticatedBff,
  handleAuthenticatedBffWithBody,
} from "@/context/bff-route-handler.ts";

type EncounterScope = Readonly<{ organizationId: string; encounterId: string }>;

/** Slots, rosters and typed-in results of an Encounter of a `manual` competition (ADR-0035). */
export function listManualCandidates(request: Request, scope: EncounterScope) {
  return handleAuthenticatedBff(request, {
    execute: ({ client }) =>
      client.encounters.listManualCandidates(scope.organizationId, scope.encounterId),
  });
}

/** Types in the result of every slot. It only creates candidates; the API checks who may do it. */
export function captureManualCandidates(request: Request, scope: EncounterScope) {
  return handleAuthenticatedBffWithBody(request, {
    bodySchema: captureManualCandidatesRequestSchema,
    execute: ({ client }, body) =>
      client.encounters.captureManualCandidates(scope.organizationId, scope.encounterId, body),
  });
}
