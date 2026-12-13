import { err, ok, type Result } from "@futrob/shared-kernel";
import type { ProviderError } from "../../domain/errors/provider.errors.ts";
import type {
  PlayerGameProfile,
  PlayerGameAppearanceSample,
} from "../../domain/policies/player-game-profile.ts";
import { buildPlayerGameProfile } from "../../domain/policies/player-game-profile.ts";
import { playerPitchRole } from "../../domain/policies/player-pitch-role.ts";
import type { PlayerGameOutcome } from "../../domain/policies/player-attribute-overview.ts";
import type { PlayerRecentMatchIdentity } from "../../domain/policies/player-appears-in-provider-match.ts";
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

export type PlayerGameProfileResult =
  | { readonly status: "needs_club" }
  | { readonly status: "needs_game_account" }
  | {
      readonly status: "ready";
      readonly profile: PlayerGameProfile;
      readonly samples: readonly PlayerGameAppearanceSample[];
      readonly partial: boolean;
      readonly appearancesBeforeGap: number | null;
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
    const samples = selected.flatMap(samplesFromListedMatch);
    // Rows are newest first. A missing lineup can hide an appearance, including on a tied timestamp.
    const gap = selected.find(
      (row) =>
        row.kind === "not_played" &&
        (row.match.metadata.completeness !== "complete" ||
          !row.match.players.some((player) => player.externalClubId === row.listedExternalClubId)),
    );
    const appearancesBeforeGap = gap
      ? samples.filter((sample) => sample.occurredAt > gap.match.occurredAt).length
      : null;
    return ok({
      status: "ready",
      samples,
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

function samplesFromListedMatch(row: PlayerRecentProviderMatch) {
  if (row.kind !== "played") return [];
  const clubId = row.listedExternalClubId;
  const side =
    row.match.home.externalClubId === clubId
      ? "home"
      : row.match.away.externalClubId === clubId
        ? "away"
        : null;
  const clubName = side === "home" ? row.match.home.name : row.match.away.name;
  return [
    {
      occurredAt: row.match.occurredAt,
      clubId,
      clubName,
      position: row.appearance.position,
      role: playerPitchRole(row.appearance.position),
      outcome: outcomeFrom(row, side),
      appearance: row.appearance,
    },
  ];
}

function outcomeFrom(
  row: PlayerRecentProviderMatch,
  side: "home" | "away" | null,
): PlayerGameOutcome {
  if (side === null) return "unknown";
  const scored = side === "home" ? row.match.home.goals : row.match.away.goals;
  const conceded = side === "home" ? row.match.away.goals : row.match.home.goals;
  if (scored > conceded) return "win";
  if (scored < conceded) return "loss";
  return "draw";
}
