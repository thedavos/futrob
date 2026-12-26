import {
  manualCaptureToProviderMatch,
  type ExternalReference,
  type ManualMatchCaptureRepository,
  type ProviderMatch,
  type ProviderMatchRepository,
} from "@futrob/game-data";
import type {
  CandidateMatchReadResult,
  CandidateMatchQuery,
  CandidateMatchScope,
  EncounterIdentity,
  EncounterIdentityReaderPort,
  EncounterReaderPort,
  EncounterScheduleSnapshot as ResultsEncounterSnapshot,
  ProviderMatchReaderPort,
  TeamRepresentation,
  TeamRepresentationPort,
} from "@futrob/results";
import type {
  CompetitionEntryRepository,
  CompetitionResultSourceReader,
} from "@futrob/competitions";
import {
  officialMatchSchedules,
  type EncounterScheduleRepository,
  type OfficialMatchRepository,
} from "@futrob/scheduling";
import { compareTime, type EncounterId } from "@futrob/shared-kernel";
import type {
  CompetitionRosterMembershipRepository,
  ExternalClubConnectionRepository,
  PlayerProfileRepository,
} from "@futrob/teams";
import { isInPgTransaction } from "@/adapters/persistence/pg-transaction.ts";
import { currentEncounterReadMemo } from "@/context/encounter-read-memo.ts";

export class SchedulingEncounterReader implements EncounterReaderPort {
  constructor(
    private readonly schedules: EncounterScheduleRepository,
    private readonly officialMatches: Pick<OfficialMatchRepository, "listByEncounter">,
    private readonly connections: ExternalClubConnectionRepository,
    private readonly resultSources: CompetitionResultSourceReader,
  ) {}

  /**
   * Shares one read per Encounter within a read-only request. A transaction always reads for
   * itself, and a failed read leaves the memo so the next caller tries again.
   */
  getById(encounterId: EncounterId): Promise<ResultsEncounterSnapshot | null> {
    const memo = isInPgTransaction() ? undefined : currentEncounterReadMemo();
    if (!memo) return this.read(encounterId);
    const memoized = memo.get(encounterId);
    if (memoized) return memoized;
    const reading = this.read(encounterId);
    memo.set(encounterId, reading);
    reading.catch(() => memo.delete(encounterId));
    return reading;
  }

  private async read(encounterId: EncounterId): Promise<ResultsEncounterSnapshot | null> {
    const snapshot = await this.schedules.findById(encounterId);
    if (!snapshot) return null;

    const [matches, clubs, sources] = await Promise.all([
      this.officialMatches.listByEncounter(encounterId),
      this.connections.findByTeams(snapshot.organizationId, [
        snapshot.homeTeamId,
        snapshot.awayTeamId,
      ]),
      this.resultSources.findResultSources([snapshot]),
    ]);
    const home = clubs.get(snapshot.homeTeamId);
    const away = clubs.get(snapshot.awayTeamId);

    return {
      encounterId: snapshot.encounterId,
      organizationId: snapshot.organizationId,
      competitionId: snapshot.competitionId,
      stageId: snapshot.stageId,
      homeTeamId: snapshot.homeTeamId,
      awayTeamId: snapshot.awayTeamId,
      scheduledStartAt: snapshot.scheduledStartAt,
      officialMatchCount: snapshot.officialMatchCount,
      officialMatchStarts: officialMatchSchedules(snapshot, matches),
      homeExternalClubId: home?.externalClubId ?? null,
      awayExternalClubId: away?.externalClubId ?? null,
      providerKey: home?.providerKey ?? "ea-clubs",
      acceptsProviderMatches: sources.get(snapshot.competitionId) === "ea-clubs",
    };
  }
}

/** One read of the Encounter's schedule row, without its slots, clubs or result source. */
export class SchedulingEncounterIdentityReader implements EncounterIdentityReaderPort {
  constructor(private readonly schedules: Pick<EncounterScheduleRepository, "findById">) {}

  getById(encounterId: EncounterId): Promise<EncounterIdentity | null> {
    return this.schedules.findById(encounterId);
  }
}

export class RepositoryProviderMatchReader implements ProviderMatchReaderPort {
  constructor(
    private readonly matches: ProviderMatchRepository,
    private readonly connections: ExternalClubConnectionRepository,
  ) {}

  async getByExternalRef(ref: ExternalReference): Promise<ProviderMatch | null> {
    return this.matches.findByExternalId({
      providerKey: ref.providerKey,
      externalMatchId: ref.externalId,
    });
  }

  async listCandidatesForEncounter(input: CandidateMatchQuery): Promise<CandidateMatchReadResult> {
    const clubs = await this.connections.findByTeams(input.organizationId, [
      input.homeTeamId,
      input.awayTeamId,
    ]);
    const home = clubs.get(input.homeTeamId);
    const away = clubs.get(input.awayTeamId);
    if (!home || !away) {
      const sides: Array<"home" | "away"> = [];
      if (!home) sides.push("home");
      if (!away) sides.push("away");
      return {
        status: "clubs_not_connected",
        sides,
      };
    }
    if (home.providerKey !== away.providerKey) {
      return { status: "provider_mismatch" };
    }

    const matches = await this.matches.listBetweenClubs({
      providerKey: home.providerKey,
      homeExternalClubId: home.externalClubId,
      awayExternalClubId: away.externalClubId,
      from: input.window.from,
      to: input.window.to,
    });
    return { status: "ready", matches };
  }
}

/**
 * Reads each candidate from where its competition takes results: manual captures of the
 * Encounter, or synced provider matches between its clubs (ADR-0035).
 */
export class ResultSourceMatchReader implements ProviderMatchReaderPort {
  constructor(
    private readonly synced: ProviderMatchReaderPort,
    private readonly captures: ManualMatchCaptureRepository,
  ) {}

  async getByExternalRef(
    ref: ExternalReference,
    scope: CandidateMatchScope,
  ): Promise<ProviderMatch | null> {
    if (ref.providerKey !== "manual") return this.synced.getByExternalRef(ref, scope);
    const capture = await this.captures.findById(
      scope.organizationId,
      scope.encounterId,
      ref.externalId,
    );
    return capture && manualCaptureToProviderMatch(capture);
  }

  async listCandidatesForEncounter(input: CandidateMatchQuery): Promise<CandidateMatchReadResult> {
    if (input.acceptsProviderMatches) return this.synced.listCandidatesForEncounter(input);
    const captures = await this.captures.listByEncounter(input.organizationId, input.encounterId);
    return {
      status: "ready",
      matches: captures
        .filter(
          ({ home, away, occurredAt }) =>
            home.teamId === input.homeTeamId &&
            away.teamId === input.awayTeamId &&
            compareTime(occurredAt, input.window.from) >= 0 &&
            compareTime(occurredAt, input.window.to) <= 0,
        )
        .map(manualCaptureToProviderMatch),
    };
  }
}

/**
 * Answers "does this actor speak for this Team" from the roster: captain or
 * vice-captain of the Team in the competition, with an approved entry. The
 * roster and entry are read by Team, so a client-supplied Team never grants access.
 */
export class RosterTeamRepresentationReader implements TeamRepresentationPort {
  constructor(
    private readonly deps: {
      readonly profiles: Pick<PlayerProfileRepository, "findByActor">;
      readonly rosters: Pick<CompetitionRosterMembershipRepository, "findByTeamPlayerCompetition">;
      readonly entries: Pick<CompetitionEntryRepository, "findByCompetitionAndTeam">;
    },
  ) {}

  async findRepresentation(
    input: Parameters<TeamRepresentationPort["findRepresentation"]>[0],
  ): Promise<TeamRepresentation | null> {
    const profile = await this.deps.profiles.findByActor(input.actorId);
    if (!profile) return null;
    const membership = await this.deps.rosters.findByTeamPlayerCompetition(
      input.teamId,
      profile.id,
      input.competitionId,
    );
    if (!membership || membership.organizationId !== input.organizationId) return null;
    if (membership.role !== "captain" && membership.role !== "vice_captain") return null;
    const entry = await this.deps.entries.findByCompetitionAndTeam(
      input.organizationId,
      input.competitionId,
      input.teamId,
    );
    if (entry?.status !== "approved") return null;
    return { teamId: input.teamId, role: membership.role };
  }
}
