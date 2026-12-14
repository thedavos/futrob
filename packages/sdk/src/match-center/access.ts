import type { GetMatchCenterResponse } from "@futrob/api-contracts";
import type { FutrobClient } from "../client.ts";

type Scope = {
  readonly organizationId: string;
  readonly competitionId: string;
  readonly encounterId: string;
  readonly actorId?: string | null;
};

/** A preload or a delayed response may predate revocation. Check the exact
 * encounter after delivery, independently of the team response permission. */
export async function verifyMatchCenterAccess(
  client: FutrobClient,
  { organizationId, competitionId, encounterId, actorId }: Scope,
  { encounter }: GetMatchCenterResponse,
  signal: AbortSignal,
): Promise<"allowed" | "forbidden" | "not_found"> {
  if (
    encounter.encounterId !== encounterId ||
    encounter.competition.id !== competitionId ||
    encounter.competition.organizationId !== organizationId
  )
    return "not_found";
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
