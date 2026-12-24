import { Effect } from "effect";
import {
  DEFAULT_GAME_EDITION,
  competitionFormatSchema,
  competitionPlatformSchema,
  competitionRegionSchema,
  competitionResultSourceSchema,
} from "@futrob/api-contracts";
import { requirePositionals } from "../lib/args.ts";
import { apiCall } from "../lib/futrob-client.ts";
import { UsageError, type CliError } from "../lib/errors.ts";
import { flagBoolean, flagString, parseCommon } from "../lib/parse-flags.ts";
import { formatGameData, print, printJson } from "../lib/print.ts";

const USAGE = `Uso:
  npm run cli -- comp-create <orgId> <name> [--platform playstation] [--region america] [--tz UTC] [--format league] [--result-source ea-clubs|manual] [--manual-player-stats]`;

export function compCreate(raw: string[]): Effect.Effect<number, CliError> {
  return Effect.gen(function* () {
    const common = parseCommon(raw);
    const [organizationId, name] = yield* requirePositionals(common.positionals, 2, USAGE);
    const resultSource = flagString(common.flags, "result-source");
    if ("result-source" in common.flags && resultSource === undefined) {
      return yield* Effect.fail(
        new UsageError({
          message: "--result-source necesita un valor: ea-clubs o manual",
          usage: USAGE,
        }),
      );
    }
    const input = {
      name,
      gameEdition: flagString(common.flags, "edition") ?? DEFAULT_GAME_EDITION,
      platform: competitionPlatformSchema.parse(
        flagString(common.flags, "platform") ?? "playstation",
      ),
      region: competitionRegionSchema.parse(flagString(common.flags, "region") ?? "america"),
      timeZone: flagString(common.flags, "tz") ?? "UTC",
      format: competitionFormatSchema.parse(flagString(common.flags, "format") ?? "league"),
      resultSource: competitionResultSourceSchema.parse(resultSource ?? "ea-clubs"),
      manualPlayerStatsEnabled: flagBoolean(common.flags, "manual-player-stats"),
    };
    const draft = yield* apiCall({ baseUrl: common.baseUrl, actorId: common.actorId }, (client) =>
      client.competitions.createDraft(organizationId, input),
    );
    if (common.json) printJson(draft);
    else print("Draft creado: " + formatGameData(draft, 2));
    return 0;
  });
}
