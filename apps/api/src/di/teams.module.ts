import { randomUUID } from "node:crypto";
import {
  AddPlayerGameAccountUseCase,
  AddToRosterUseCase,
  AcceptRosterInvitationUseCase,
  AssociatePlayerExternalClubUseCase,
  ChangeRosterRoleUseCase,
  CloseRosterUseCase,
  ConnectTeamExternalClubUseCase,
  CreateRosterInvitationUseCase,
  CreateApplicantTeamUseCase,
  ClaimApplicantCaptaincyUseCase,
  CreateTeamUseCase,
  EnsurePlayerProfileUseCase,
  GetActiveTeamUseCase,
  GetPlayerProfileUseCase,
  SearchPlayersUseCase,
  GetTeamExternalClubUseCase,
  GetTeamUseCase,
  ListMyRosterInvitationsUseCase,
  ListRosterForTeamUseCase,
  ListOrganizationTeamsUseCase,
  ListRostersForPlayerUseCase,
  LinkProviderExternalPlayerIdUseCase,
  OpenRosterUseCase,
  RespondToRosterInvitationUseCase,
  SetActiveTeamUseCase,
  UpdatePlayerGameAccountUseCase,
  type ActiveTeamPreferenceRepository,
  type CompetitionRosterBatchReader,
  type CompetitionRosterMembershipRepository,
  type CompetitionRosterStateBatchReader,
  type CompetitionRosterStateRepository,
  type ExternalClubConnectionRepository,
  type ExternalClubCrestRepository,
  type ExternalClubTeamReaderPort,
  type PlayerExternalClubAssociationRepository,
  type PlayerDirectoryReader,
  type PlayerGameAccountBatchReader,
  type PlayerGameAccountRepository,
  type OrganizationRosterActorReader,
  type PlayerProfileBatchReader,
  type PlayerProfileRepository,
  type RosterCapacityPort,
  type RosterEntryGatePort,
  type RosterInvitationRepository,
  type RosterInvitationTokenPort,
  type RosterMutationPort,
  type TeamRepository,
} from "@futrob/teams";
import type { CompetitionRepository } from "@futrob/competitions";
import type { Pool } from "pg";
import type { AuthorizationPort, TransactionPort } from "@futrob/shared-kernel";
import {
  InMemoryExternalClubConnectionRepository,
  PostgresExternalClubConnectionRepository,
  PostgresExternalClubTeamReader,
  RepositoryExternalClubTeamReader,
} from "@/adapters/teams/external-club-connection.repository.ts";
import {
  CompetitionRulesRosterCapacityPort,
  InMemoryCompetitionRosterStateRepository,
  RepositoryCompetitionPlatformReader,
  PostgresCompetitionRosterStateRepository,
} from "@/adapters/teams/roster-state.repository.ts";
import {
  InMemoryPlayerExternalClubAssociationRepository,
  InMemoryPlayerGameAccountRepository,
  InMemoryPlayerProfileRepository,
} from "@/adapters/teams/in-memory.repository.ts";
import {
  PostgresPlayerExternalClubAssociationRepository,
  PostgresPlayerGameAccountRepository,
  PostgresPlayerProfileRepository,
} from "@/adapters/teams/postgres.repository.ts";
import {
  PostgresPlayerDirectoryReader,
  RepositoryPlayerDirectoryReader,
} from "@/adapters/teams/player-directory.reader.ts";
import { InMemoryRosterInvitationRepository } from "@/adapters/teams/roster-invitation.in-memory.repository.ts";
import { PostgresRosterInvitationRepository } from "@/adapters/teams/roster-invitation.repository.ts";
import { Sha256RosterInvitationTokenPort } from "@/adapters/teams/roster-invitation-token.port.ts";
import {
  InMemoryRosterMutationPort,
  PostgresRosterMutationPort,
} from "@/adapters/teams/roster-mutation.port.ts";
import {
  InMemoryOrganizationRosterActorReader,
  PostgresOrganizationRosterActorReader,
} from "@/adapters/teams/organization-roster-actor.reader.ts";
import {
  InMemoryActiveTeamPreferenceRepository,
  InMemoryCompetitionRosterMembershipRepository,
  InMemoryTeamRepository,
  PostgresActiveTeamPreferenceRepository,
  PostgresCompetitionRosterMembershipRepository,
  PostgresTeamRepository,
} from "@/adapters/teams/team-roster.repositories.ts";

export function createTeamsModule(input: {
  readonly pool: Pool | undefined;
  readonly competitions: CompetitionRepository;
  readonly authorization: AuthorizationPort;
  readonly transaction: TransactionPort;
  readonly entryGate: RosterEntryGatePort;
}) {
  let profiles: PlayerProfileRepository & PlayerProfileBatchReader;
  let accounts: PlayerGameAccountRepository & PlayerGameAccountBatchReader;
  let associations: PlayerExternalClubAssociationRepository;
  let teams: TeamRepository;
  let rosters: CompetitionRosterMembershipRepository & CompetitionRosterBatchReader;
  let rosterActors: OrganizationRosterActorReader;
  let preferences: ActiveTeamPreferenceRepository;
  let rosterStates: CompetitionRosterStateRepository & CompetitionRosterStateBatchReader;
  let connections: ExternalClubConnectionRepository & ExternalClubCrestRepository;
  let rosterInvitations: RosterInvitationRepository;
  let rosterInvitationTokens: RosterInvitationTokenPort;
  let rosterMutations: RosterMutationPort;
  let directory: PlayerDirectoryReader;
  if (input.pool) {
    profiles = new PostgresPlayerProfileRepository(input.pool);
    accounts = new PostgresPlayerGameAccountRepository(input.pool);
    associations = new PostgresPlayerExternalClubAssociationRepository(input.pool);
    teams = new PostgresTeamRepository(input.pool);
    rosters = new PostgresCompetitionRosterMembershipRepository(input.pool);
    rosterActors = new PostgresOrganizationRosterActorReader(input.pool);
    preferences = new PostgresActiveTeamPreferenceRepository(input.pool);
    rosterStates = new PostgresCompetitionRosterStateRepository(input.pool);
    connections = new PostgresExternalClubConnectionRepository(input.pool);
    rosterInvitations = new PostgresRosterInvitationRepository(input.pool);
    rosterMutations = new PostgresRosterMutationPort(input.pool, input.transaction);
    directory = new PostgresPlayerDirectoryReader(input.pool);
  } else {
    const inMemoryProfiles = new InMemoryPlayerProfileRepository();
    profiles = inMemoryProfiles;
    const inMemoryAccounts = new InMemoryPlayerGameAccountRepository();
    accounts = inMemoryAccounts;
    associations = new InMemoryPlayerExternalClubAssociationRepository();
    teams = new InMemoryTeamRepository();
    const inMemoryRosters = new InMemoryCompetitionRosterMembershipRepository();
    rosters = inMemoryRosters;
    rosterActors = new InMemoryOrganizationRosterActorReader(inMemoryRosters, inMemoryProfiles);
    preferences = new InMemoryActiveTeamPreferenceRepository();
    rosterStates = new InMemoryCompetitionRosterStateRepository();
    connections = new InMemoryExternalClubConnectionRepository(teams);
    rosterInvitations = new InMemoryRosterInvitationRepository();
    rosterMutations = new InMemoryRosterMutationPort();
    directory = new RepositoryPlayerDirectoryReader({
      accounts: inMemoryAccounts,
      profiles,
      associations,
    });
  }
  rosterInvitationTokens = new Sha256RosterInvitationTokenPort();
  const externalClubTeams: ExternalClubTeamReaderPort = input.pool
    ? new PostgresExternalClubTeamReader(input.pool)
    : new RepositoryExternalClubTeamReader(teams, connections);
  const shared = { clock: { now: () => new Date() }, ids: { generate: () => randomUUID() } };
  const capacity: RosterCapacityPort = new CompetitionRulesRosterCapacityPort(input.competitions);
  const eventPublisher = {
    publish: async () => {},
    publishMany: async () => {},
  };
  const ensurePlayerProfile = new EnsurePlayerProfileUseCase({ profiles, ...shared });
  const addToRoster = new AddToRosterUseCase({
    teams,
    rosters,
    rosterStates,
    capacity,
    entryGate: input.entryGate,
    accounts,
    authorization: input.authorization,
    mutations: rosterMutations,
    ...shared,
  });
  return {
    ensurePlayerProfile,
    addPlayerGameAccount: new AddPlayerGameAccountUseCase({ accounts, ...shared }),
    updatePlayerGameAccount: new UpdatePlayerGameAccountUseCase({ accounts }),
    linkProviderExternalPlayerId: new LinkProviderExternalPlayerIdUseCase({ accounts }),
    associatePlayerExternalClub: new AssociatePlayerExternalClubUseCase({
      profiles,
      associations,
      clock: shared.clock,
    }),
    getPlayerProfile: new GetPlayerProfileUseCase(profiles, accounts, associations),
    searchPlayers: new SearchPlayersUseCase(directory),
    createTeam: new CreateTeamUseCase({ teams, authorization: input.authorization, ...shared }),
    createApplicantTeam: new CreateApplicantTeamUseCase({ teams, ...shared }),
    claimApplicantCaptaincy: new ClaimApplicantCaptaincyUseCase({
      teams,
      rosters,
      rosterStates,
      capacity,
      entryGate: input.entryGate,
      accounts,
      ensurePlayerProfile,
      mutations: rosterMutations,
      ...shared,
    }),
    getTeam: new GetTeamUseCase(teams),
    listByOrganization: new ListOrganizationTeamsUseCase(teams),
    addToRoster,
    listRosterForTeam: new ListRosterForTeamUseCase(rosters),
    changeRosterRole: new ChangeRosterRoleUseCase({
      authorization: input.authorization,
      rosters,
      mutations: rosterMutations,
      entryGate: input.entryGate,
    }),
    closeRoster: new CloseRosterUseCase({
      teams,
      rosterStates,
      clock: shared.clock,
      eventPublisher,
      authorization: input.authorization,
      mutations: rosterMutations,
      entryGate: input.entryGate,
    }),
    openRoster: new OpenRosterUseCase({
      teams,
      rosterStates,
      authorization: input.authorization,
      mutations: rosterMutations,
      entryGate: input.entryGate,
    }),
    connectTeamExternalClub: new ConnectTeamExternalClubUseCase({
      teams,
      connections,
      eventPublisher,
      authorization: input.authorization,
    }),
    getTeamExternalClub: new GetTeamExternalClubUseCase(connections),
    listRostersForPlayer: new ListRostersForPlayerUseCase(rosters),
    setActiveTeam: new SetActiveTeamUseCase({
      profiles,
      rosters,
      preferences,
      clock: shared.clock,
    }),
    getActiveTeam: new GetActiveTeamUseCase(preferences),
    createRosterInvitation: new CreateRosterInvitationUseCase({
      teams,
      invitations: rosterInvitations,
      profiles,
      accounts,
      tokens: rosterInvitationTokens,
      authorization: input.authorization,
      entryGate: input.entryGate,
      competitionPlatforms: new RepositoryCompetitionPlatformReader(input.competitions),
      ...shared,
    }),
    listMyRosterInvitations: new ListMyRosterInvitationsUseCase({
      clock: shared.clock,
      invitations: rosterInvitations,
    }),
    respondToRosterInvitation: new RespondToRosterInvitationUseCase({
      teams,
      rosters,
      rosterStates,
      capacity,
      entryGate: input.entryGate,
      invitations: rosterInvitations,
      accounts,
      ensurePlayerProfile,
      mutations: rosterMutations,
      authorization: input.authorization,
      ...shared,
    }),
    acceptRosterInvitation: new AcceptRosterInvitationUseCase({
      teams,
      rosters,
      rosterStates,
      capacity,
      entryGate: input.entryGate,
      profiles,
      invitations: rosterInvitations,
      tokens: rosterInvitationTokens,
      ensurePlayerProfile,
      accounts,
      ids: shared.ids,
      clock: shared.clock,
      mutations: rosterMutations,
      authorization: input.authorization,
    }),
    externalClubConnections: connections,
    /** Provider-verified crests of connected clubs (ADR-0024), written only by the server. */
    externalClubCrests: connections,
    externalClubTeams,
    /** Roster write exclusion, shared with commands that freeze a roster (entry rejection). */
    rosterMutations,
    repositories: {
      profiles,
      teams,
      rosters,
      rosterActors,
      rosterStates,
      connections,
      accounts,
      capacity,
      rosterInvitations,
      rosterInvitationTokens,
      associations,
    },
  };
}

export type TeamsModule = ReturnType<typeof createTeamsModule>;
