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

// Recheck every grant represented by the response. A player may still read the
// fixture after losing access to EA evidence, a team dossier or operator actions.
function sectionGrants(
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

/** A response can cross a permission change even when it came from a direct GET. */
async function checkSections(
  client: FutrobClient,
  scope: Scope,
  data: GetMatchCenterResponse,
  signal: AbortSignal,
) {
  if (signal.aborted) return "forbidden";
  if (!matchesScope(scope, data)) return "not_found";
  const requests = sectionGrants(scope, data);
  const { results } = await client.authorization.getEffectiveAccessBatch(requests, { signal });
  const actor = scope.actorId ?? results[0]?.actorId;
  const scopesMatch = requests.every(({ scope: expected }, index) => {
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
  if (signal.aborted || !scopesMatch || !allowed(0, "encounters.read")) return "forbidden";
  return requests.every(({ permissions }, i) => permissions?.every((p) => allowed(i, p)))
    ? "allowed"
    : "changed";
}

export async function verifyMatchCenterAccess(
  client: FutrobClient,
  scope: Scope,
  data: GetMatchCenterResponse,
  signal: AbortSignal,
): Promise<"allowed" | "forbidden" | "not_found"> {
  const access = await checkSections(client, scope, data, signal);
  return access === "changed" ? "forbidden" : access;
}

/** Allow one fresh read after partial revocation. If its grants also changed,
 * withhold the dossier until another visit instead of looping or showing it. */
export async function readAuthorizedMatchCenter(
  client: FutrobClient,
  scope: Scope,
  signal: AbortSignal,
  preload?: GetMatchCenterResponse,
): Promise<GetMatchCenterResponse | "forbidden" | "not_found"> {
  if (signal.aborted) return "forbidden";
  const read = () =>
    client.encounters.getMatchCenter(scope.organizationId, scope.encounterId, { signal });
  const data = preload ?? (await read());
  const access = await checkSections(client, scope, data, signal);
  if (access === "allowed") return data;
  if (access !== "changed") return access;
  const fresh = await read();
  const verified = await verifyMatchCenterAccess(client, scope, fresh, signal);
  return verified === "allowed" ? fresh : verified;
}
