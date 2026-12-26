import type { ProviderSyncCompletionPort } from "@futrob/game-data";
import {
  candidateWindowFor,
  type AssociateEncounterCandidatesError,
  type AssociateEncounterCandidatesUseCase,
} from "@futrob/results";
import type { EncounterWindowReaderPort } from "@futrob/scheduling";
import { err, ok, asOrganizationId, type Result, type TeamId } from "@futrob/shared-kernel";
import type { ExternalClubTeamReaderPort } from "@futrob/teams";
import type { CandidateNotices } from "@/application/notifications/ea-candidates-activity.ts";

export class AssociateSyncedProviderMatches implements ProviderSyncCompletionPort {
  constructor(
    private readonly deps: {
      readonly externalClubTeams: ExternalClubTeamReaderPort;
      readonly encounterWindow: EncounterWindowReaderPort;
      readonly associateEncounterCandidates: Pick<AssociateEncounterCandidatesUseCase, "execute">;
      readonly candidates?: CandidateNotices;
    },
  ) {}

  async complete(
    input: Parameters<ProviderSyncCompletionPort["complete"]>[0],
  ): Promise<Result<void, AssociateEncounterCandidatesError>> {
    const { job } = input;
    const organizationId = asOrganizationId(job.organizationId);
    const matches = input.matches.filter((match) => belongsToSync(match, job));
    const teamIdsByClub = await this.deps.externalClubTeams.listTeamIdsByClub({
      organizationId,
      providerKey: job.providerKey,
      externalClubIds: [
        ...new Set([
          job.sync.externalClubId,
          ...matches.map((match) => opposingClubIdOf(match, job)),
        ]),
      ],
      gameEdition: job.sync.gameEdition,
      platform: job.sync.platform,
    });
    const teamIds = teamIdsByClub.get(job.sync.externalClubId);
    if (!teamIds) return ok(undefined);
    const focalTeamIds = new Set(teamIds);

    const encounters = new Map<
      string,
      Awaited<ReturnType<EncounterWindowReaderPort["listByOrganizationTeamsAndWindow"]>>[number]
    >();
    for (const match of matches) {
      const opposing = teamIdsByClub.get(opposingClubIdOf(match, job));
      if (!opposing) continue;
      const opposingTeamIds = new Set(opposing);
      const window = candidateWindowFor(match.occurredAt);
      const affected = await this.deps.encounterWindow.listByOrganizationTeamsAndWindow({
        organizationId,
        teamIds: [...teamIds, ...opposingTeamIds],
        from: window.from,
        to: window.to,
      });
      for (const encounter of affected) {
        if (isBetweenTeams(encounter, focalTeamIds, opposingTeamIds)) {
          encounters.set(encounter.encounterId, encounter);
        }
      }
    }

    for (const encounter of encounters.values()) {
      const input = { organizationId, encounterId: encounter.encounterId };
      const associated = await this.deps.associateEncounterCandidates.execute(input);
      if (!associated.isOk()) return err(associated.error);
      await this.deps.candidates?.associated(input, associated.value);
    }
    return ok(undefined);
  }
}

function isBetweenTeams(
  encounter: Awaited<
    ReturnType<EncounterWindowReaderPort["listByOrganizationTeamsAndWindow"]>
  >[number],
  focalTeamIds: ReadonlySet<TeamId>,
  opposingTeamIds: ReadonlySet<TeamId>,
): boolean {
  return (
    (focalTeamIds.has(encounter.homeTeamId) && opposingTeamIds.has(encounter.awayTeamId)) ||
    (focalTeamIds.has(encounter.awayTeamId) && opposingTeamIds.has(encounter.homeTeamId))
  );
}

function belongsToSync(
  match: Parameters<ProviderSyncCompletionPort["complete"]>[0]["matches"][number],
  job: Parameters<ProviderSyncCompletionPort["complete"]>[0]["job"],
): boolean {
  return (
    match.provider.key === job.providerKey &&
    match.game.edition === job.sync.gameEdition &&
    match.game.platform === job.sync.platform &&
    (match.home.externalClubId === job.sync.externalClubId ||
      match.away.externalClubId === job.sync.externalClubId)
  );
}

/** The club the synced one played: `match` has to belong to the sync. */
function opposingClubIdOf(
  match: Parameters<ProviderSyncCompletionPort["complete"]>[0]["matches"][number],
  job: Parameters<ProviderSyncCompletionPort["complete"]>[0]["job"],
): string {
  return match.home.externalClubId === job.sync.externalClubId
    ? match.away.externalClubId
    : match.home.externalClubId;
}
