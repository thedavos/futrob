import type { GetMatchCenterResponse, EffectiveAccessBatchItemDto } from "@futrob/api-contracts";
import type { FutrobClient } from "../client.ts";

type Scope = {
  readonly organizationId: string;
  readonly competitionId: string;
  readonly encounterId: string;
  readonly actorId?: string | null;
};

function matchesScope(scope: Scope, { encounter }: GetMatchCenterResponse) {
  return (
    encounter.encounterId === scope.encounterId &&
    encounter.competition.id === scope.competitionId &&
    encounter.competition.organizationId === scope.organizationId
  );
}

/** Recheck the exact encounter after delivery of a fresh server read. */
export async function verifyMatchCenterAccess(
  client: FutrobClient,
  scope: Scope,
  data: GetMatchCenterResponse,
  signal: AbortSignal,
): Promise<"allowed" | "forbidden" | "not_found"> {
  if (!matchesScope(scope, data)) return "not_found";
  const { organizationId, competitionId, encounterId, actorId } = scope;
  if (signal.aborted) return "forbidden";
  const access = await client.authorization.getEffectiveAccess(
    { organizationId, competitionId, encounterId },
    ["encounters.read"],
    { signal },
  );
  return (!actorId || access.actorId === actorId) &&
    access.permissions.some(
      ({ permission, allowed }) => permission === "encounters.read" && allowed,
    )
    ? "allowed"
    : "forbidden";
}

// Recheck every grant represented by the preload. A player may still read the
// fixture after losing access to EA evidence, a team dossier or operator actions.
function preloadGrants(
  { organizationId, competitionId, encounterId }: Scope,
  data: GetMatchCenterResponse,
) {
  const scope = { organizationId, competitionId, encounterId };
  const permissions = ["encounters.read"];
  const propose = "encounters.official-selection.propose";
  if (data.candidates.status !== "forbidden" || data.providerSync) permissions.push(propose);
  if (data.access.canApproveResults || data.operatorSelection.status === "ready")
    permissions.push("encounters.results.approve");
  const schedule = data.scheduleChanges.status === "ready" ? data.scheduleChanges.data : null;
  if (
    schedule?.requests.some(
      (r) => r.respondAs?.authority === "organizer" || r.allowedActions.includes("resolve"),
    )
  )
    permissions.push("encounters.reschedule.resolve");
  const requests: EffectiveAccessBatchItemDto[] = [{ scope, permissions }];
  for (const side of ["home", "away"] as const) {
    const teamId = data.encounter[side].teamId;
    const teamPermissions: string[] = [];
    const canPropose = side === "home" ? data.access.homeCanPropose : data.access.awayCanPropose;
    if (canPropose || data.teamSelections[side].status === "ready") teamPermissions.push(propose);
    if (
      schedule?.creation.teams.some((team) => team.teamId === teamId) ||
      schedule?.requests.some(
        (r) => r.respondAs?.authority === "rival_team" && r.respondAs.teamId === teamId,
      )
    )
      teamPermissions.push("encounters.reschedule.request");
    if (teamPermissions.length)
      requests.push({ scope: { ...scope, teamId }, permissions: teamPermissions });
  }
  return requests;
}

/** Consume intent data only after a fresh scoped batch. On a partial revocation
 * let the endpoint rebuild all sections together, without guessing the new role. */
export async function readAuthorizedMatchCenter(
  client: FutrobClient,
  scope: Scope,
  signal: AbortSignal,
  preload?: GetMatchCenterResponse,
): Promise<GetMatchCenterResponse | "forbidden" | "not_found"> {
  if (signal.aborted) return "forbidden";
  if (preload) {
    if (!matchesScope(scope, preload)) return "not_found";
    const requests = preloadGrants(scope, preload);
    const { results } = await client.authorization.getEffectiveAccessBatch(requests, { signal });
    const actor = scope.actorId ?? results[0]?.actorId;
    const authorized = requests.every(({ scope: expected }, index) => {
      const grant = results[index];
      return (
        grant &&
        grant.actorId === actor &&
        grant.scope.organizationId === expected.organizationId &&
        grant.scope.competitionId === expected.competitionId &&
        grant.scope.encounterId === expected.encounterId &&
        grant.scope.teamId === expected.teamId
      );
    });
    const allowed = (index: number, permission: string) =>
      results[index]?.permissions.some((p) => p.permission === permission && p.allowed);
    if (signal.aborted || !authorized || !allowed(0, "encounters.read")) return "forbidden";
    if (requests.every(({ permissions }, i) => permissions?.every((p) => allowed(i, p))))
      return preload;
  }
  const data = await client.encounters.getMatchCenter(scope.organizationId, scope.encounterId, {
    signal,
  });
  const access = await verifyMatchCenterAccess(client, scope, data, signal);
  return access === "allowed" ? data : access;
}
