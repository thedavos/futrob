import { Effect } from "effect";
import type { FixturePlanDto } from "@futrob/api-contracts";
import { requirePositionals } from "../lib/args.ts";
import { apiCall } from "../lib/futrob-client.ts";
import type { ClientConfig } from "../lib/futrob-client.ts";
import { UsageError } from "../lib/errors.ts";
import type { CliError } from "../lib/errors.ts";
import { flagBoolean, flagString, parseCommon } from "../lib/parse-flags.ts";
import { print, printJson } from "../lib/print.ts";

const USAGE = `Uso:
  npm run cli -- fixture-generate <orgId> <compId> [--starts-at ISO] [--interval-days 7] [--home-and-away] [--rounds N]
  npm run cli -- swiss-withdraw <orgId> <compId> <fixturePlanId> <teamId> --reason "<motivo>" [--request-id ID]
  npm run cli -- swiss-close-round <orgId> <compId> <fixturePlanId> <roundNumber> --reason "<motivo>" [--request-id ID]
  npm run cli -- fixture-resolve-tie <orgId> <compId> <fixturePlanId> <encounterId> <home|away> <teamId|--clear> --reason "<motivo>" [--request-id ID]
  npm run cli -- fixture-current <orgId> <compId>
  npm run cli -- fixture-show <orgId> <compId> <fixturePlanId>
  npm run cli -- snapshot-set <encounterId> <orgId> <compId> <homeTeamId> <awayTeamId> <startISO> [--slots 1|2] [--stage-id STAGE]`;

function configOf(common: ReturnType<typeof parseCommon>): ClientConfig {
  return { baseUrl: common.baseUrl, actorId: common.actorId };
}

export function fixtureGenerate(raw: string[]): Effect.Effect<number, CliError> {
  return Effect.gen(function* () {
    const common = parseCommon(raw);
    const [organizationId, competitionId] = yield* requirePositionals(common.positionals, 2, USAGE);
    const rounds = flagString(common.flags, "rounds");
    const input = {
      generationVersion: 1,
      startsAt: flagString(common.flags, "starts-at") ?? new Date().toISOString(),
      roundIntervalDays: Number(flagString(common.flags, "interval-days") ?? 7),
      homeAndAway: flagBoolean(common.flags, "home-and-away"),
      swiss: rounds === undefined ? undefined : { rounds: Number(rounds) },
    };
    const plan = yield* apiCall(configOf(common), (client) =>
      client.encounters.generateFixture(organizationId, competitionId, input),
    );
    if (common.json) {
      printJson(plan);
      return 0;
    }
    for (const stage of plan.stages) {
      for (const round of stage.rounds) {
        for (const encounter of round.encounters) {
          const home = encounter.home.kind === "team" ? encounter.home.teamId : "bye";
          const away = encounter.away.kind === "team" ? encounter.away.teamId : "bye";
          print(`${encounter.id}\tround=${encounter.roundId}\t${home} vs ${away}`);
        }
      }
    }
    print(`fixturePlanId: ${plan.id}`);
    return 0;
  });
}

function printPlanSummary(plan: FixturePlanDto): void {
  print(`fixturePlanId: ${plan.id} revision=${plan.revision}`);
  print(`withdrawn: ${(plan.withdrawnTeamIds ?? []).join(", ") || "-"}`);
  for (const stage of plan.stages) {
    for (const round of stage.rounds) {
      print(`round ${round.number}: ${round.encounters.length} encounter(s)`);
    }
  }
}

export function swissWithdraw(raw: string[]): Effect.Effect<number, CliError> {
  return Effect.gen(function* () {
    const common = parseCommon(raw);
    const [organizationId, competitionId, fixturePlanId, teamId] = yield* requirePositionals(
      common.positionals,
      4,
      USAGE,
    );
    const reason = flagString(common.flags, "reason");
    if (!reason) return yield* new UsageError({ message: "Falta --reason", usage: USAGE });
    const requestId = flagString(common.flags, "request-id");
    const plan = yield* apiCall(configOf(common), (client) =>
      client.encounters.withdrawSwissTeam(organizationId, competitionId, fixturePlanId, {
        teamId,
        reason,
        requestId,
      }),
    );
    if (common.json) printJson(plan);
    else printPlanSummary(plan);
    return 0;
  });
}

export function swissCloseRound(raw: string[]): Effect.Effect<number, CliError> {
  return Effect.gen(function* () {
    const common = parseCommon(raw);
    const [organizationId, competitionId, fixturePlanId, round] = yield* requirePositionals(
      common.positionals,
      4,
      USAGE,
    );
    const reason = flagString(common.flags, "reason");
    if (!reason) return yield* new UsageError({ message: "Falta --reason", usage: USAGE });
    const roundNumber = Number(round);
    if (!Number.isInteger(roundNumber) || roundNumber < 1) {
      return yield* new UsageError({ message: `Ronda inválida: ${round}`, usage: USAGE });
    }
    const requestId = flagString(common.flags, "request-id");
    const plan = yield* apiCall(configOf(common), (client) =>
      client.encounters.closeSwissRound(organizationId, competitionId, fixturePlanId, roundNumber, {
        reason,
        requestId,
      }),
    );
    if (common.json) printJson(plan);
    else printPlanSummary(plan);
    return 0;
  });
}

/** Chooses, changes or clears (`--clear`) the Team of a place whose source ended tied (#357). */
export function fixtureResolveTie(raw: string[]): Effect.Effect<number, CliError> {
  return Effect.gen(function* () {
    const common = parseCommon(raw);
    const clear = flagBoolean(common.flags, "clear");
    const [organizationId, competitionId, fixturePlanId, encounterId, side, teamId] =
      yield* requirePositionals(common.positionals, clear ? 5 : 6, USAGE);
    if (side !== "home" && side !== "away") {
      return yield* new UsageError({ message: `Lado inválido: ${side}`, usage: USAGE });
    }
    if (clear && common.positionals.length > 5) {
      return yield* new UsageError({ message: "Usa <teamId> o --clear, no ambos", usage: USAGE });
    }
    const reason = flagString(common.flags, "reason");
    if (!reason) return yield* new UsageError({ message: "Falta --reason", usage: USAGE });
    const requestId = flagString(common.flags, "request-id");
    const plan = yield* apiCall(configOf(common), (client) =>
      client.encounters.resolveFixtureTie(
        organizationId,
        competitionId,
        fixturePlanId,
        encounterId,
        {
          side,
          teamId: clear ? null : (teamId ?? null),
          reason,
          requestId,
        },
      ),
    );
    if (common.json) {
      printJson(plan);
      return 0;
    }
    const encounter = plan.stages
      .flatMap((stage) => stage.rounds)
      .flatMap((round) => round.encounters)
      .find((candidate) => candidate.id === encounterId);
    const slot = encounter?.[side];
    print(`fixturePlanId: ${plan.id} revision=${plan.revision}`);
    print(`${encounterId} ${side}: ${slot ? describeSlot(slot) : "-"}`);
    return 0;
  });
}

function describeSlot(
  slot: FixturePlanDto["stages"][number]["rounds"][number]["encounters"][number]["home"],
): string {
  if (slot.kind === "team") {
    return slot.tieBreak
      ? `${slot.teamId} (desempate entre ${slot.tieBreak.candidateTeamIds.join(", ")})`
      : slot.teamId;
  }
  if (slot.kind === "bye") return "bye";
  return slot.pendingTie
    ? `${slot.kind} · empate pendiente entre ${slot.pendingTie.candidateTeamIds.join(", ")}`
    : slot.kind;
}

export function fixtureCurrent(raw: string[]): Effect.Effect<number, CliError> {
  return Effect.gen(function* () {
    const common = parseCommon(raw);
    const [organizationId, competitionId] = yield* requirePositionals(common.positionals, 2, USAGE);
    const current = yield* apiCall(configOf(common), (client) =>
      client.encounters.getCurrentFixture(organizationId, competitionId),
    );
    printJson(current);
    return 0;
  });
}

export function fixtureShow(raw: string[]): Effect.Effect<number, CliError> {
  return Effect.gen(function* () {
    const common = parseCommon(raw);
    const [organizationId, competitionId, fixturePlanId] = yield* requirePositionals(
      common.positionals,
      3,
      USAGE,
    );
    const plan = yield* apiCall(configOf(common), (client) =>
      client.encounters.getFixture(organizationId, competitionId, fixturePlanId),
    );
    printJson(plan);
    return 0;
  });
}

function parseSlots(value: string | undefined): 1 | 2 | undefined {
  if (value === "1") return 1;
  if (value === "2") return 2;
  return undefined;
}

export function snapshotSet(raw: string[]): Effect.Effect<number, CliError> {
  return Effect.gen(function* () {
    const common = parseCommon(raw);
    const [encounterId, organizationId, competitionId, homeTeamId, awayTeamId, scheduledStartAt] =
      yield* requirePositionals(common.positionals, 6, USAGE);

    const officialMatchCount = parseSlots(flagString(common.flags, "slots"));
    if (scheduledStartAt && Number.isNaN(Date.parse(scheduledStartAt))) {
      return yield* new UsageError({
        message: `Fecha inválida: ${scheduledStartAt}`,
        usage: USAGE,
      });
    }

    const config = configOf(common);
    const existing = yield* apiCall(config, (client) =>
      client.encounters.getScheduleSnapshot(encounterId),
    ).pipe(Effect.orElseSucceed(() => null));

    const stageId = flagString(common.flags, "stage-id") ?? existing?.stageId;
    if (!stageId) {
      return yield* new UsageError({
        message: "Se requiere --stage-id al crear un snapshot sin proyección previa",
        usage: USAGE,
      });
    }

    const input = {
      organizationId,
      competitionId,
      stageId,
      homeTeamId,
      awayTeamId,
      scheduledStartAt: scheduledStartAt || existing?.scheduledStartAt || new Date().toISOString(),
      officialMatchCount: officialMatchCount ?? existing?.officialMatchCount ?? 2,
    };

    const snapshot = yield* apiCall(config, (client) =>
      client.encounters.upsertScheduleSnapshot(encounterId, input),
    );
    if (common.json) {
      printJson(snapshot);
    } else {
      print(`Snapshot actualizado para ${encounterId}`);
    }
    return 0;
  });
}
