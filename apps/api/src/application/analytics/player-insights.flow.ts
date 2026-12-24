import {
  assessWindowCoverage,
  buildPlayerCard,
  buildPlayerInsights,
  compareWithTeammate,
  PlayerInsightsClubForbidden,
  PlayerInsightsNotInPlan,
  type PlayerCard,
  type PlayerInsights,
  type PlayerWindowMatch,
  type TeammateComparison,
  type WindowCoverage,
} from "@futrob/analytics";
import type { PlayerPlus } from "@futrob/billing";
import type {
  GetPlayerGameProfileUseCase,
  PlayerGameProfilePeriod,
  ProviderError,
} from "@futrob/game-data";
import { err, ok, type ActorId, type Result } from "@futrob/shared-kernel";
import type { GetPlayerProfileUseCase } from "@futrob/teams";
import { futrobRadarScorer, toPlayerWindowMatch } from "./player-window.mapping.ts";

export interface PlayerInsightsRequest {
  readonly actorId: ActorId;
  readonly externalClubId: string;
  readonly period?: PlayerGameProfilePeriod | undefined;
}

export interface PlayerInsightsScope {
  readonly requestedPeriod: PlayerGameProfilePeriod | null;
  readonly coverage: WindowCoverage;
}

type Prerequisite = { readonly status: "needs_club" } | { readonly status: "needs_game_account" };

interface PlayerWindow {
  readonly status: "ready";
  readonly scope: PlayerInsightsScope;
  readonly matches: readonly PlayerWindowMatch[];
  readonly windowIncomplete: boolean;
  readonly gamertag: string;
  readonly club: { readonly name: string; readonly crestUrl: string | null };
}

export type PlayerInsightsFailure =
  | PlayerInsightsNotInPlan
  | PlayerInsightsClubForbidden
  | ProviderError;

export type PlayerInsightsOutcome =
  | Prerequisite
  | {
      readonly status: "ready";
      readonly scope: PlayerInsightsScope;
      readonly insights: PlayerInsights;
    };

export type TeammateComparisonOutcome =
  | Prerequisite
  | {
      readonly status: "compared";
      readonly scope: PlayerInsightsScope;
      readonly comparison: TeammateComparison;
    };

export type PlayerCardOutcome =
  | Prerequisite
  | {
      readonly status: "ready";
      readonly scope: PlayerInsightsScope;
      readonly card: PlayerCard;
    };

/**
 * Player Plus analysis over the shared EA window. Access, linked accounts and club ownership
 * are read on every call and nothing derived is stored, so a revoked benefit or a switched
 * actor, account, club or period has no earlier answer to reuse. Only the club's raw provider
 * matches are cached, below this flow and without any actor or plan in them.
 */
export class PlayerInsightsFlow {
  constructor(
    private readonly deps: {
      readonly playerPlus: Pick<PlayerPlus, "read">;
      readonly playerProfile: Pick<GetPlayerProfileUseCase, "execute">;
      readonly gameProfile: Pick<GetPlayerGameProfileUseCase, "execute">;
    },
  ) {}

  async insights(
    request: PlayerInsightsRequest,
  ): Promise<Result<PlayerInsightsOutcome, PlayerInsightsFailure>> {
    const window = await this.loadWindow(request);
    if (!window.isOk()) return err(window.error);
    if (window.value.status !== "ready") return ok(window.value);
    const { scope, matches, windowIncomplete } = window.value;
    return ok({
      status: "ready",
      scope,
      insights: buildPlayerInsights({ matches, windowIncomplete, scoreRadar: futrobRadarScorer }),
    });
  }

  async compareTeammate(
    request: PlayerInsightsRequest & { readonly teammateId: string },
  ): Promise<Result<TeammateComparisonOutcome, PlayerInsightsFailure>> {
    const window = await this.loadWindow(request);
    if (!window.isOk()) return err(window.error);
    if (window.value.status !== "ready") return ok(window.value);
    const { scope, matches } = window.value;
    return ok({
      status: "compared",
      scope,
      comparison: compareWithTeammate(matches, request.teammateId, futrobRadarScorer),
    });
  }

  async card(
    request: PlayerInsightsRequest,
  ): Promise<Result<PlayerCardOutcome, PlayerInsightsFailure>> {
    const window = await this.loadWindow(request);
    if (!window.isOk()) return err(window.error);
    if (window.value.status !== "ready") return ok(window.value);
    const { scope, matches, gamertag, club } = window.value;
    return ok({
      status: "ready",
      scope,
      card: buildPlayerCard({ gamertag, club, matches, scoreRadar: futrobRadarScorer }),
    });
  }

  /** Checks access before the profile, and club ownership before any provider egress. */
  private async loadWindow(
    request: PlayerInsightsRequest,
  ): Promise<Result<Prerequisite | PlayerWindow, PlayerInsightsFailure>> {
    const { active } = await this.deps.playerPlus.read(request.actorId);
    if (!active) {
      return err(
        new PlayerInsightsNotInPlan({
          code: "analytics.player_insights_not_in_plan",
          message: "Player Plus is required for this analysis",
        }),
      );
    }
    const details = await this.deps.playerProfile.execute({ actorId: request.actorId });
    if (details.externalClubs.length === 0) return ok({ status: "needs_club" });
    const club = details.externalClubs.find(
      (candidate) => candidate.externalClubId === request.externalClubId,
    );
    if (!club) {
      return err(
        new PlayerInsightsClubForbidden({
          code: "analytics.player_club_forbidden",
          message: "The club is not associated with this player profile",
        }),
      );
    }

    const loaded = await this.deps.gameProfile.execute({
      accounts: details.gameAccounts,
      clubs: [club],
      period: request.period,
    });
    if (!loaded.isOk()) return err(loaded.error);
    if (loaded.value.status !== "ready") return ok(loaded.value);
    const { matches, partial, profile, windowStartsAt } = loaded.value;
    return ok({
      status: "ready",
      scope: {
        requestedPeriod: request.period ?? null,
        coverage: assessWindowCoverage({
          periodStart: request.period?.from ?? null,
          windowStartsAt,
          providerFailed: partial,
          missingLineups: matches.filter((match) => match.lineupMissing).length,
        }),
      },
      matches: matches.map((match) => toPlayerWindowMatch(match, club.externalClubId)),
      windowIncomplete: partial,
      gamertag: profile.identity.displayName,
      club: { name: club.externalClubName, crestUrl: club.imageUrl },
    });
  }
}
