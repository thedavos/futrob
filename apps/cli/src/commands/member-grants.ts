import { Effect } from "effect";
import { requirePositionals } from "../lib/args.ts";
import { apiCall, type ClientConfig } from "../lib/futrob-client.ts";
import type { CliError } from "../lib/errors.ts";
import { flagString, parseCommon } from "../lib/parse-flags.ts";
import { print, printJson } from "../lib/print.ts";

const GRANTS_USAGE = `Uso:
  npm run cli -- org-member-grants <organizationId> <actorId>
  npm run cli -- org-member-grant <organizationId> <actorId> <permission> [--competition <competitionId>]
  npm run cli -- org-member-grant-revoke <organizationId> <grantId> [--competition <competitionId>]`;

function configOf(common: ReturnType<typeof parseCommon>): ClientConfig {
  return { baseUrl: common.baseUrl, actorId: common.actorId };
}

export function orgMemberGrants(raw: string[]): Effect.Effect<number, CliError> {
  return Effect.gen(function* () {
    const common = parseCommon(raw);
    const [organizationId, actorId] = yield* requirePositionals(
      common.positionals,
      2,
      GRANTS_USAGE,
    );
    const result = yield* apiCall(configOf(common), (client) =>
      client.authorization.listMemberGrants(organizationId, actorId),
    );
    if (common.json) {
      printJson(result);
      return 0;
    }
    if (result.grants.length === 0) print("Sin permisos específicos.");
    for (const grant of result.grants) {
      print(
        `${grant.id}\t${grant.effect}\t${grant.permission}\t${grant.scopeType}:${grant.scopeId}`,
      );
    }
    return 0;
  });
}

/** Grants `permission` on one competition with `--competition`, or on the whole organization. */
export function orgMemberGrant(raw: string[]): Effect.Effect<number, CliError> {
  return Effect.gen(function* () {
    const common = parseCommon(raw);
    const [organizationId, actorId, permission] = yield* requirePositionals(
      common.positionals,
      3,
      GRANTS_USAGE,
    );
    const competitionId = flagString(common.flags, "competition");
    const grant = yield* apiCall(configOf(common), (client) =>
      client.authorization.upsertGrant({
        organizationId,
        targetActorId: actorId,
        permission,
        effect: "allow",
        ...(competitionId
          ? { competitionId, scopeType: "competition", scopeId: competitionId }
          : { scopeType: "organization", scopeId: organizationId }),
      }),
    );
    if (common.json) printJson(grant);
    else print(`Permiso otorgado: ${grant.id}`);
    return 0;
  });
}

export function orgMemberGrantRevoke(raw: string[]): Effect.Effect<number, CliError> {
  return Effect.gen(function* () {
    const common = parseCommon(raw);
    const [organizationId, grantId] = yield* requirePositionals(
      common.positionals,
      2,
      GRANTS_USAGE,
    );
    const competitionId = flagString(common.flags, "competition");
    yield* apiCall(configOf(common), (client) =>
      client.authorization.deleteGrant(grantId, { organizationId, competitionId }),
    );
    if (common.json) printJson({ grantId, status: "revoked" });
    else print(`Permiso revocado: ${grantId}`);
    return 0;
  });
}
