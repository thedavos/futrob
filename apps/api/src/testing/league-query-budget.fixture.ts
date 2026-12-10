import type { ProviderPlayerMatchStats } from "@futrob/game-data";
import type { OfficialResult } from "@futrob/results";
import type { FixtureEncounter } from "@futrob/scheduling";
import {
  asActorId,
  asTeamId,
  type ActorId,
  type EncounterId,
  type TeamId,
} from "@futrob/shared-kernel";
import type { Pool } from "pg";
import { PostgresProviderMatchRepository } from "@/adapters/game-data/persistence/postgres.repository.ts";
import {
  AWAY,
  AWAY_CAPTAIN,
  COMPETITION,
  HOME,
  HOME_CAPTAIN,
  OPERATOR,
  ORG,
  providerMatch,
  seedComposition,
  slot,
} from "@/di/official-selection.composition.fixture.ts";
import { seedActors } from "@/testing/seed-actors.ts";

/** A 20-Team league with full rosters, the shape issue #403 measures. */
export const LEAGUE_TEAMS = 20;
const PLAYERS_PER_TEAM = 11;
/** Organization members besides the operator: the email audience of every result. */
const STAFF_MEMBERS = 40;
const CREATED_AT = new Date("2026-09-14T00:00:00.000Z");

const stageRules = {
  officialMatchesPerEncounter: 1 as const,
  resolutionMode: "independent_matches" as const,
  winPoints: 3,
  drawPoints: 1,
  lossPoints: 0,
  allowRescheduling: false,
  maxReschedulesPerTeam: 0,
  minimumRescheduleNoticeHours: 0,
  rescheduleProposalExpiryHours: 12,
  rescheduleRequiresOpponentApproval: false,
  rescheduleRequiresOrganizerApproval: false,
};

interface Squad {
  readonly teamId: TeamId;
  readonly clubId: string;
  readonly captain: ActorId;
  /** Provider ids of the lineup; the last one has no game account anywhere. */
  readonly lineup: readonly string[];
}

function lineupStats(externalPlayerId: string, externalClubId: string): ProviderPlayerMatchStats {
  const seed = externalPlayerId.length;
  return {
    externalPlayerId,
    displayName: externalPlayerId,
    externalClubId,
    position: "midfielder",
    minutesPlayed: 90,
    goals: seed % 3,
    assists: seed % 2,
    shots: 3,
    passAttempts: 30,
    passesMade: 25,
    tackleAttempts: 5,
    tacklesMade: 3,
    saves: 0,
    yellowCards: 0,
    redCards: 0,
    isMvp: false,
    rating: 7,
  };
}

/**
 * Seeds the league on Postgres: 20 Teams of 11 players each with game accounts (most pinned
 * on the roster, two found only by the global lookup, one unknown), 40 staff members, the
 * round-robin fixture and every official result but the last `open` encounters, projected
 * once by the full rebuild.
 */
export async function seedLeague(pool: Pool, open: number) {
  const matches = new PostgresProviderMatchRepository(pool);
  const squads: Squad[] = [];
  const extraActors: string[] = [];
  for (let index = 0; index < LEAGUE_TEAMS; index += 1) {
    const teamId = index === 0 ? HOME : index === 1 ? AWAY : asTeamId(`team-${index}`);
    const captain =
      index === 0 ? HOME_CAPTAIN : index === 1 ? AWAY_CAPTAIN : asActorId(`captain-${index}`);
    if (index > 1) extraActors.push(captain);
    const lineup: string[] = [];
    for (let player = 0; player < PLAYERS_PER_TEAM; player += 1) {
      lineup.push(`ea-${index}-${player}`);
      if (player > 0) extraActors.push(`player-${index}-${player}`);
    }
    squads.push({
      teamId,
      clubId: index === 0 ? "club-home" : index === 1 ? "club-away" : `club-${index}`,
      captain,
      lineup,
    });
  }
  for (let member = 0; member < STAFF_MEMBERS; member += 1) extraActors.push(`staff-${member}`);
  await seedActors(pool, ...extraActors);

  const { modules } = await seedComposition({ pool, matches, priorMatches: [] });
  const draft = await modules.competitions.repository.findById(ORG, COMPETITION);
  if (!draft) throw new Error("competition draft missing");
  await modules.competitions.repository.saveDraft({
    competition: draft.competition,
    rules: { ...draft.rules, regularStage: stageRules, knockoutStage: null },
  });
  await pool.query(`UPDATE competitions SET status = 'published' WHERE id = $1`, [COMPETITION]);
  for (let member = 0; member < STAFF_MEMBERS; member += 1) {
    await modules.organizations.repositories.memberships.add({
      organizationId: ORG,
      actorId: asActorId(`staff-${member}`),
      role: member % 2 === 0 ? "staff" : "organizer",
      createdAt: CREATED_AT,
    });
  }

  const repositories = modules.teams.repositories;
  for (const [index, squad] of squads.entries()) {
    if (index > 1) {
      await repositories.teams.save({
        id: squad.teamId,
        organizationId: ORG,
        name: `Team ${index}`,
        createdAt: CREATED_AT,
        createdByActorId: OPERATOR,
        creationKey: null,
      });
      await modules.competitions.entryRepository.save({
        id: `entry-${squad.teamId}`,
        organizationId: ORG,
        competitionId: COMPETITION,
        teamId: squad.teamId,
        status: "approved",
        createdAt: CREATED_AT,
        creationKey: null,
      });
      await modules.teams.externalClubConnections.upsert({
        teamId: squad.teamId,
        providerKey: "ea-clubs",
        externalClubId: squad.clubId,
        externalClubName: `Team ${index}`,
        gameEdition: "FC 26",
        platform: "common-gen5",
      });
    }
    for (const [player, externalPlayerId] of squad.lineup.entries()) {
      // Player 10 has no account anywhere: it stays unmatched.
      if (player === PLAYERS_PER_TEAM - 1) continue;
      const actorId = player === 0 ? squad.captain : asActorId(`player-${index}-${player}`);
      const profile = await repositories.profiles.saveIfAbsent({
        id: `profile-${actorId}`,
        actorId,
        createdAt: CREATED_AT,
      });
      const account = await repositories.accounts.saveIfAbsent({
        id: `account-${externalPlayerId}`,
        playerProfileId: profile.id,
        identifier: externalPlayerId,
        normalizedIdentifier: externalPlayerId,
        providerExternalPlayerId: externalPlayerId,
        platform: "playstation",
        gameEdition: "fc26",
        createdAt: CREATED_AT,
      });
      // Players 8 and 9 play without a pinned account: only the global lookup finds them.
      const pinned = player < 8 ? account.id : null;
      const existing = await repositories.rosters.findByTeamPlayerCompetition(
        squad.teamId,
        profile.id,
        COMPETITION,
      );
      if (existing) {
        await repositories.rosters.update({ ...existing, gameAccountId: pinned });
        continue;
      }
      await repositories.rosters.add({
        id: `roster-${actorId}`,
        organizationId: ORG,
        competitionId: COMPETITION,
        teamId: squad.teamId,
        playerProfileId: profile.id,
        gameAccountId: pinned,
        role: player === 0 ? "captain" : player === 1 ? "vice_captain" : "player",
        createdAt: CREATED_AT,
      });
    }
  }

  const generated = await modules.scheduling.generateFixture.execute({
    actorId: OPERATOR,
    organizationId: ORG,
    competitionId: COMPETITION,
    generationVersion: 1,
    startsAt: new Date("2031-01-05T20:00:00.000Z"),
    roundIntervalDays: 7,
    homeAndAway: false,
    seed: squads.map((squad) => squad.teamId),
  });
  if (generated.isErr()) throw generated.error;
  const plan = await modules.scheduling.fixturePlans.findById(ORG, COMPETITION, generated.value.id);
  if (!plan) throw new Error("plan missing");
  const encounters = plan.stages[0]!.rounds.flatMap((round) => round.encounters);
  const squadByTeam = new Map(squads.map((squad) => [squad.teamId, squad]));
  const squadsOf = (encounter: FixtureEncounter) => {
    if (encounter.home.kind !== "team" || encounter.away.kind !== "team") {
      throw new Error("league encounters are Team vs Team");
    }
    return {
      home: squadByTeam.get(encounter.home.teamId)!,
      away: squadByTeam.get(encounter.away.teamId)!,
    };
  };

  const played = encounters.slice(0, encounters.length - open);
  for (const [index, encounter] of played.entries()) {
    const { home, away } = squadsOf(encounter);
    const result: OfficialResult = {
      id: `seeded-result-${index}`,
      encounterId: encounter.id,
      organizationId: ORG,
      competitionId: COMPETITION,
      revision: 1,
      status: "approved",
      approvedAt: encounter.scheduledStartAt,
      approvedBy: OPERATOR,
      approvalBasis: "operator_resolution",
      selectionId: null,
      proposalId: null,
      slots: [
        {
          officialSlot: 1,
          source: "provider",
          providerMatchRef: { providerKey: "ea-clubs", externalId: `seeded-${index}` },
          homeExternalClubId: home.clubId,
          awayExternalClubId: away.clubId,
          homeGoals: index % 4,
          awayGoals: index % 3,
          occurredAt: new Date(encounter.scheduledStartAt.getTime() + 600_000),
          gameEdition: "FC 26",
          platform: "common-gen5",
          homeTeamId: home.teamId,
          awayTeamId: away.teamId,
          players: [
            ...home.lineup.map((id) => lineupStats(id, home.clubId)),
            ...away.lineup.map((id) => lineupStats(id, away.clubId)),
          ],
        },
      ],
    };
    await modules.results.results.append(result);
  }
  const rebuilt = await modules.statistics.useCases.rebuildCompetitionStatistics.execute({
    organizationId: ORG,
    competitionId: COMPETITION,
  });
  if (rebuilt.isErr()) throw new Error(rebuilt.error.code);

  let uniqueMatch = 0;
  /** Syncs a provider match for the encounter and has its home captain propose it. */
  const propose = async (encounterId: EncounterId) => {
    const encounter = encounters.find((item) => item.id === encounterId)!;
    const { home, away } = squadsOf(encounter);
    const externalId = `live-${(uniqueMatch += 1)}`;
    const base = providerMatch(externalId);
    await matches.upsertMany([
      {
        ...base,
        occurredAt: new Date(encounter.scheduledStartAt.getTime() + 600_000),
        home: { ...base.home, externalClubId: home.clubId, goals: 2 },
        away: { ...base.away, externalClubId: away.clubId, goals: 1 },
        players: [
          ...home.lineup.map((id) => lineupStats(id, home.clubId)),
          ...away.lineup.map((id) => lineupStats(id, away.clubId)),
        ],
      },
    ]);
    await modules.results.associateEncounterCandidates.execute({
      organizationId: ORG,
      encounterId,
    });
    const proposed = await modules.officialSelection.propose.execute({
      actorId: home.captain,
      organizationId: ORG,
      encounterId,
      actingTeamId: home.teamId,
      selections: slot(externalId),
      expectedVersion: 0,
      commandKey: `propose-${encounterId}`,
    });
    if (!proposed.isOk()) throw new Error(`propose failed: ${proposed.error.code}`);
    return { proposed: proposed.value, home, away };
  };

  /** Confirmation by the away captain: the rival approves the proposal. */
  const confirmCommand = async (encounterId: EncounterId) => {
    const { proposed, away } = await propose(encounterId);
    return () =>
      modules.officialSelection.confirm.execute({
        actorId: away.captain,
        organizationId: ORG,
        encounterId,
        actingTeamId: away.teamId,
        proposalId: proposed.proposal!.id,
        expectedVersion: proposed.selection.version,
        commandKey: `confirm-${encounterId}`,
      });
  };

  /** The away captain disputes; the operator reviews it and then approves the proposal. */
  const resolveCommand = async (encounterId: EncounterId) => {
    const { proposed, away } = await propose(encounterId);
    const opened = await modules.officialSelection.openDispute.execute({
      actorId: away.captain,
      organizationId: ORG,
      encounterId,
      actingTeamId: away.teamId,
      expectedVersion: proposed.selection.version,
      reason: "Score differs",
      commandKey: `dispute-${encounterId}`,
    });
    if (!opened.isOk()) throw new Error(`dispute failed: ${opened.error.code}`);
    const reviewed = await modules.officialSelection.reviewDispute.execute({
      actorId: OPERATOR,
      organizationId: ORG,
      encounterId,
      expectedVersion: opened.value.selection.version,
      commandKey: `review-${encounterId}`,
    });
    if (!reviewed.isOk()) throw new Error(`review failed: ${reviewed.error.code}`);
    return () =>
      modules.officialSelection.resolveDispute.execute({
        actorId: OPERATOR,
        organizationId: ORG,
        encounterId,
        expectedVersion: reviewed.value.selection.version,
        decision: { type: "approve_proposal", proposalId: proposed.proposal!.id },
        reason: "Evidence checked",
        commandKey: `resolve-${encounterId}`,
      });
  };

  return {
    modules,
    open: encounters.slice(encounters.length - open).map((encounter) => encounter.id),
    confirmCommand,
    resolveCommand,
  };
}
