import type { CompetitionRepository } from "@futrob/competitions";
import {
  PROVIDER_SYNC_MATCH_TYPES,
  PROVIDER_SYNC_MAX_RESULT_COUNT,
  type GetProviderSyncStatusUseCase,
  type ProviderSyncQuotaExhausted,
  type ProviderSyncSummary,
  type ProviderSyncTarget,
  type RequestedProviderSync,
  type RequestProviderSyncUseCase,
} from "@futrob/game-data";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import { RESULT_PERMISSION } from "@futrob/results";
import {
  ENCOUNTER_PERMISSION,
  type EncounterScheduleRepository,
  type EncounterScheduleSnapshot,
} from "@futrob/scheduling";
import {
  err,
  ok,
  TaggedError,
  type ActorId,
  type AuthorizationPort,
  type EncounterId,
  type Result,
} from "@futrob/shared-kernel";
import type { ExternalClubConnection, ExternalClubConnectionRepository } from "@futrob/teams";

export class EncounterProviderSyncNotFound extends TaggedError("EncounterProviderSyncNotFound")<{
  readonly code: "scheduling.encounter_not_found";
  readonly message: string;
}> {}

/** The actor sees the Encounter or its organization but does not work on its result. */
export class EncounterProviderSyncForbidden extends TaggedError("EncounterProviderSyncForbidden")<{
  readonly code: "game_data.encounter_sync_forbidden";
  readonly message: string;
}> {}

/** The competition takes its results by hand, so nothing of it may sync with EA (ADR-0035). */
export class EncounterResultSourceManual extends TaggedError("EncounterResultSourceManual")<{
  readonly code: "game_data.encounter_result_source_manual";
  readonly message: string;
}> {}

export class EncounterClubsNotConnected extends TaggedError("EncounterClubsNotConnected")<{
  readonly code: "game_data.encounter_clubs_not_connected";
  readonly message: string;
  readonly sides: readonly ("home" | "away")[];
}> {}

export class EncounterClubsProviderMismatch extends TaggedError("EncounterClubsProviderMismatch")<{
  readonly code: "game_data.encounter_clubs_provider_mismatch";
  readonly message: string;
}> {}

export type EncounterProviderSyncError =
  | EncounterProviderSyncNotFound
  | EncounterProviderSyncForbidden
  | EncounterResultSourceManual
  | EncounterClubsNotConnected
  | EncounterClubsProviderMismatch;

interface EncounterSyncTargets {
  readonly organizationId: string;
  readonly targets: readonly ProviderSyncTarget[];
}

/**
 * A person's EA sync of one Encounter: both clubs in every mode the cron syncs, so a manual
 * and an automatic sync share dedupe and cooldown. Only those who may propose its official
 * selection (captains, vice-captains, staff, organizers) spend the organization's quota.
 */
export class EncounterProviderSyncFlow {
  constructor(
    private readonly deps: {
      readonly encounters: Pick<EncounterScheduleRepository, "findById">;
      readonly competitions: Pick<CompetitionRepository, "findById">;
      readonly connections: Pick<ExternalClubConnectionRepository, "findByTeams">;
      readonly authorization: Pick<AuthorizationPort, "decide">;
      readonly requestSync: Pick<RequestProviderSyncUseCase, "execute">;
      readonly syncStatus: Pick<GetProviderSyncStatusUseCase, "execute">;
    },
  ) {}

  async request(input: {
    readonly actorId: ActorId;
    readonly encounterId: EncounterId;
    readonly requestId: string;
  }): Promise<
    Result<RequestedProviderSync, EncounterProviderSyncError | ProviderSyncQuotaExhausted>
  > {
    const resolved = await this.targetsFor(input.actorId, input.encounterId);
    if (!resolved.isOk()) return err(resolved.error);
    return this.deps.requestSync.execute({ ...resolved.value, requestId: input.requestId });
  }

  async status(input: {
    readonly actorId: ActorId;
    readonly encounterId: EncounterId;
  }): Promise<Result<ProviderSyncSummary, EncounterProviderSyncError>> {
    const resolved = await this.targetsFor(input.actorId, input.encounterId);
    if (!resolved.isOk()) return err(resolved.error);
    return ok(await this.deps.syncStatus.execute(resolved.value));
  }

  private async targetsFor(
    actorId: ActorId,
    encounterId: EncounterId,
  ): Promise<Result<EncounterSyncTargets, EncounterProviderSyncError>> {
    const encounter = await this.deps.encounters.findById(encounterId);
    if (!encounter) return err(notFound());
    const refusal = await this.refusalFor(actorId, encounter);
    if (refusal) return err(refusal);

    const draft = await this.deps.competitions.findById(
      encounter.organizationId,
      encounter.competitionId,
    );
    if (!draft) return err(notFound());
    if (draft.competition.resultSource === "manual") {
      return err(
        new EncounterResultSourceManual({
          code: "game_data.encounter_result_source_manual",
          message: "The competition's results are manual, so its Encounters do not sync with EA",
        }),
      );
    }

    const clubs = await this.deps.connections.findByTeams(encounter.organizationId, [
      encounter.homeTeamId,
      encounter.awayTeamId,
    ]);
    const home = clubs.get(encounter.homeTeamId);
    const away = clubs.get(encounter.awayTeamId);
    if (!home || !away) {
      const sides: ("home" | "away")[] = [];
      if (!home) sides.push("home");
      if (!away) sides.push("away");
      return err(
        new EncounterClubsNotConnected({
          code: "game_data.encounter_clubs_not_connected",
          message: "Both Teams need a connected EA club to sync",
          sides,
        }),
      );
    }
    if (home.providerKey !== "ea-clubs" || away.providerKey !== "ea-clubs") {
      return err(
        new EncounterClubsProviderMismatch({
          code: "game_data.encounter_clubs_provider_mismatch",
          message: "Both Teams need an EA Clubs connection to sync",
        }),
      );
    }
    return ok({ organizationId: encounter.organizationId, targets: syncTargets([home, away]) });
  }

  private async refusalFor(
    actorId: ActorId,
    encounter: EncounterScheduleSnapshot,
  ): Promise<EncounterProviderSyncError | null> {
    const scope = {
      organizationId: encounter.organizationId,
      competitionId: encounter.competitionId,
      encounterId: encounter.encounterId,
    };
    const decide = async (permission: Parameters<AuthorizationPort["decide"]>[0]["permission"]) =>
      (await this.deps.authorization.decide({ actorId, permission, scope })).allowed;
    if (await decide(RESULT_PERMISSION.officialSelectionPropose)) return null;
    // An outsider learns nothing; a reader of the Encounter or organization learns why.
    const sees =
      (await decide(ENCOUNTER_PERMISSION.read)) ||
      (
        await this.deps.authorization.decide({
          actorId,
          permission: ORGANIZATION_PERMISSION.read,
          scope: { organizationId: encounter.organizationId },
        })
      ).allowed;
    if (!sees) return notFound();
    return new EncounterProviderSyncForbidden({
      code: "game_data.encounter_sync_forbidden",
      message: "Only the Encounter's captains and the organization's staff can sync it",
    });
  }
}

function notFound() {
  return new EncounterProviderSyncNotFound({
    code: "scheduling.encounter_not_found",
    message: "Encounter not found",
  });
}

/** League modes first, so a quota that runs out midway still covers both clubs' leagues. */
function syncTargets(clubs: readonly ExternalClubConnection[]): readonly ProviderSyncTarget[] {
  return PROVIDER_SYNC_MATCH_TYPES.flatMap((matchType) =>
    clubs.map((club) => ({
      providerKey: "ea-clubs" as const,
      sync: {
        externalClubId: club.externalClubId.trim(),
        platform: club.platform.trim(),
        gameEdition: club.gameEdition.trim(),
        matchType,
        maxResultCount: PROVIDER_SYNC_MAX_RESULT_COUNT,
      },
    })),
  );
}
