import { Effect } from "effect";
import type { RecordAdministrativeResultRequest } from "@futrob/api-contracts";
import { requirePositionals } from "../lib/args.ts";
import { UsageError } from "../lib/errors.ts";
import { apiCall } from "../lib/futrob-client.ts";
import type { CliError } from "../lib/errors.ts";
import { flagBoolean, flagString, parseCommon } from "../lib/parse-flags.ts";
import { printJson } from "../lib/print.ts";

export const ADMINISTRATIVE_RESULT_USAGE =
  "result-administrative <orgId> <encounterId> --kind manual_result|walkover|administrative_defeat " +
  "[--winner <teamId>] --slot1 <home-away|ea:externalId> [--slot2 <home-away|ea:externalId>] " +
  "--reason <text> --expected-version <n> --confirm [--command-key <key>] " +
  "[--origin-type schedule_change_request|sanction --origin-id <id>] [--ack-integrity-flags] [--actor <id>]";

const KINDS = ["manual_result", "walkover", "administrative_defeat"] as const;
const ORIGINS = ["schedule_change_request", "sanction"] as const;

type Slot = RecordAdministrativeResultRequest["slots"][number];

function usage(message: string) {
  return new UsageError({ message, usage: ADMINISTRATIVE_RESULT_USAGE });
}

/** `3-0` is an administrative score (home-away); `ea:<id>` keeps an associated EA match. */
export function parseSlot(officialSlot: 1 | 2, text: string): Slot | null {
  if (text.startsWith("ea:")) {
    const externalId = text.slice(3).trim();
    return externalId
      ? {
          officialSlot,
          source: "provider",
          providerMatchRef: { providerKey: "ea-clubs", externalId },
        }
      : null;
  }
  const score = /^(\d{1,2})-(\d{1,2})$/.exec(text.trim());
  if (!score) return null;
  return {
    officialSlot,
    source: "administrative",
    homeGoals: Number(score[1]),
    awayGoals: Number(score[2]),
  };
}

/**
 * Officializes a manual result, a walkover or an administrative defeat (#356). The API checks
 * `results.result.approve`, the selection version, the winner and the origin again.
 */
export function run(raw: string[]): Effect.Effect<number, CliError> {
  return Effect.gen(function* () {
    const common = parseCommon(raw);
    const [organizationId, encounterId] = yield* requirePositionals(
      common.positionals,
      2,
      ADMINISTRATIVE_RESULT_USAGE,
    );
    const kind = KINDS.find((value) => value === flagString(common.flags, "kind"));
    if (!kind)
      return yield* usage("--kind debe ser manual_result, walkover o administrative_defeat.");
    const slots: Slot[] = [];
    for (const officialSlot of [1, 2] as const) {
      const text = flagString(common.flags, `slot${officialSlot}`);
      if (text === undefined) continue;
      const slot = parseSlot(officialSlot, text);
      if (!slot) return yield* usage(`--slot${officialSlot} debe ser <local-visitante> o ea:<id>.`);
      slots.push(slot);
    }
    if (slots.length === 0) return yield* usage("Falta --slot1.");
    const reason = flagString(common.flags, "reason");
    if (!reason) return yield* usage("Falta --reason.");
    const expectedVersion = Number(flagString(common.flags, "expected-version"));
    if (!Number.isInteger(expectedVersion) || expectedVersion < 0) {
      return yield* usage("--expected-version debe ser un entero >= 0.");
    }
    if (!flagBoolean(common.flags, "confirm")) {
      return yield* usage("Falta --confirm: la decisión se aplica de inmediato.");
    }
    const originType = ORIGINS.find((value) => value === flagString(common.flags, "origin-type"));
    const originId = flagString(common.flags, "origin-id");
    if ((originType === undefined) !== (originId === undefined)) {
      return yield* usage("--origin-type y --origin-id van juntos.");
    }
    const body: RecordAdministrativeResultRequest = {
      expectedVersion,
      commandKey: flagString(common.flags, "command-key") ?? crypto.randomUUID(),
      kind,
      winningTeamId: flagString(common.flags, "winner") ?? null,
      slots,
      reason,
      confirmed: true,
      acknowledgeIntegrityFlags: flagBoolean(common.flags, "ack-integrity-flags"),
      origin: originType && originId ? { type: originType, id: originId } : null,
    };
    const result = yield* apiCall({ baseUrl: common.baseUrl, actorId: common.actorId }, (client) =>
      client.results.recordAdministrativeResult(organizationId!, encounterId!, body),
    );
    printJson(result);
    return 0;
  });
}
