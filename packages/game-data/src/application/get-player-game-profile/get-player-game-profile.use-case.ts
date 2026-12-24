import { err, ok, type Result } from "@futrob/shared-kernel";
import type { ProviderError } from "../../domain/errors/provider.errors.ts";
import type {
  PlayerGameProfile,
  PlayerGameAppearanceSample,
} from "../../domain/policies/player-game-profile.ts";
import { buildPlayerGameProfile } from "../../domain/policies/player-game-profile.ts";
import { playerPitchRole } from "../../domain/policies/player-pitch-role.ts";
import type { PlayerGameOutcome } from "../../domain/policies/player-attribute-overview.ts";
import type {
  ProviderMatch,
  ProviderPlayerMatchStats,
} from "../../domain/entities/provider-match.ts";
import {
  findPlayerAppearances,
  type PlayerRecentMatchIdentity,
} from "../../domain/policies/player-appears-in-provider-match.ts";
import {
  PlayerRecentMatchWindowLoader,
  type PlayerRecentMatchClub,
  type PlayerRecentProviderMatch,
} from "../player-recent-match-window/player-recent-match-window.ts";
import type { GameDataProviderRegistryPort } from "../../domain/ports/game-data-provider-registry.port.ts";

export interface PlayerGameProfilePeriod {
  readonly from: Date;
  readonly to: Date;
}

export interface GetPlayerGameProfileInput {
  readonly accounts: readonly PlayerRecentMatchIdentity[];
  readonly clubs: readonly PlayerRecentMatchClub[];
  readonly period?: PlayerGameProfilePeriod;
}

/** One club match of the period, with everyone the personal analytics may look at. */
export interface PlayerProfileMatch {
  readonly match: ProviderMatch;
  /** The player's appearance; `null` when they did not play or the lineup is missing. */
  readonly sample: PlayerGameAppearanceSample | null;
  /** The club's lineup is absent, so an appearance could be hidden. */
  readonly lineupMissing: boolean;
  /** Same-club players that match none of the player's linked accounts. */
  readonly teammates: readonly ProviderPlayerMatchStats[];
}

export type PlayerGameProfileResult =
  | { readonly status: "needs_club" }
  | { readonly status: "needs_game_account" }
  | {
      readonly status: "ready";
      readonly profile: PlayerGameProfile;
      readonly samples: readonly PlayerGameAppearanceSample[];
      readonly partial: boolean;
      readonly appearancesBeforeGap: number | null;
      /** Every club match in the period, newest first. */
      readonly matches: readonly PlayerProfileMatch[];
      /** Oldest match in the loaded window, before the period filter. */
      readonly windowStartsAt: Date | null;
    };

export class GetPlayerGameProfileUseCase {
  private readonly windowLoader: PlayerRecentMatchWindowLoader;

  constructor(registry: GameDataProviderRegistryPort) {
    this.windowLoader = new PlayerRecentMatchWindowLoader(registry);
  }

  async execute(
    input: GetPlayerGameProfileInput,
  ): Promise<Result<PlayerGameProfileResult, ProviderError>> {
    if (input.clubs.length === 0) return ok({ status: "needs_club" });
    if (input.accounts.length === 0) return ok({ status: "needs_game_account" });

    const window = await this.windowLoader.load(input, "player-profile");
    if (!window.isOk()) return err(window.error);
    const selected = window.value.matches.filter((row) =>
      isInPeriod(row.match.occurredAt, input.period),
    );
    const matches = selected.map((row) => profileMatchFrom(row, input.accounts));
    const samples = matches.flatMap(({ sample }) => (sample ? [sample] : []));
    // Rows are newest first. A missing lineup can hide an appearance, including on a tied timestamp.
    const gap = matches.find((row) => row.lineupMissing);
    const appearancesBeforeGap = gap
      ? samples.filter((sample) => sample.occurredAt > gap.match.occurredAt).length
      : null;
    return ok({
      status: "ready",
      samples,
      matches,
      windowStartsAt: window.value.matches.at(-1)?.match.occurredAt ?? null,
      appearancesBeforeGap,
      partial: window.value.coverage === "partial",
      profile: buildPlayerGameProfile(samples, input.accounts[0]?.identifier ?? null),
    });
  }
}

function isInPeriod(occurredAt: Date, period: PlayerGameProfilePeriod | undefined): boolean {
  if (!period) return true;
  const time = occurredAt.getTime();
  return time >= period.from.getTime() && time < period.to.getTime();
}

function profileMatchFrom(
  row: PlayerRecentProviderMatch,
  accounts: readonly PlayerRecentMatchIdentity[],
): PlayerProfileMatch {
  const clubPlayers = row.match.players.filter(
    (player) => player.externalClubId === row.listedExternalClubId,
  );
  const ownLines = new Set(findPlayerAppearances(row.match, accounts));
  return {
    match: row.match,
    sample: sampleFromListedMatch(row),
    lineupMissing:
      row.kind === "not_played" &&
      (row.match.metadata.completeness !== "complete" || clubPlayers.length === 0),
    teammates: clubPlayers.filter((player) => !ownLines.has(player)),
  };
}

function sampleFromListedMatch(row: PlayerRecentProviderMatch): PlayerGameAppearanceSample | null {
  if (row.kind !== "played") return null;
  const clubId = row.listedExternalClubId;
  const side =
    row.match.home.externalClubId === clubId
      ? "home"
      : row.match.away.externalClubId === clubId
        ? "away"
        : null;
  const clubName = side === "home" ? row.match.home.name : row.match.away.name;
  return {
    occurredAt: row.match.occurredAt,
    clubId,
    clubName,
    position: row.appearance.position,
    role: playerPitchRole(row.appearance.position),
    outcome: outcomeFrom(row, side),
    appearance: row.appearance,
  };
}

function outcomeFrom(
  row: PlayerRecentProviderMatch,
  side: "home" | "away" | null,
): PlayerGameOutcome {
  if (side === null) return "unknown";
  if (row.match.home.goalsMissing || row.match.away.goalsMissing) return "unknown";
  const scored = side === "home" ? row.match.home.goals : row.match.away.goals;
  const conceded = side === "home" ? row.match.away.goals : row.match.home.goals;
  if (scored > conceded) return "win";
  if (scored < conceded) return "loss";
  return "draw";
}
