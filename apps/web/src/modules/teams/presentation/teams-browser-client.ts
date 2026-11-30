import type {
  AcceptRosterInvitationRequest,
  AddMyPlayerGameAccountRequest,
  AssociateMyPlayerExternalClubRequest,
  ChangeRosterRoleRequest,
  CompetitionTeamManagementListQuery,
  ConnectTeamExternalClubRequest,
  CreateRosterInvitationRequestInput,
  RespondToRosterInvitationRequest,
  SetActiveTeamRequest,
  UpdateMyPlayerGameAccountRequest,
} from "@futrob/api-contracts";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";

const teams = () => browserSdkClient().teams;

/**
 * Team management, rosters and the player's own profile through the shared browser SDK
 * (web BFF). Errors arrive as `FutrobApiError`. Storybook swaps this module for
 * `player-story-client.ts`.
 */
export const teamsBrowserClient = {
  listCompetitionManagement: (
    organizationId: string,
    competitionId: string,
    query: CompetitionTeamManagementListQuery = { limit: 25 },
  ) => teams().listCompetitionManagement(organizationId, competitionId, query),
  getCompetitionTeamManagement: (organizationId: string, competitionId: string, teamId: string) =>
    teams().getCompetitionTeamManagement(organizationId, competitionId, teamId),
  changeRosterRole: (
    organizationId: string,
    competitionId: string,
    teamId: string,
    membershipId: string,
    input: ChangeRosterRoleRequest,
  ) => teams().rosters.changeRole(organizationId, competitionId, teamId, membershipId, input),
  closeRoster: (organizationId: string, competitionId: string, teamId: string) =>
    teams().rosters.close(organizationId, competitionId, teamId),
  openRoster: (organizationId: string, competitionId: string, teamId: string) =>
    teams().rosters.open(organizationId, competitionId, teamId),
  connectExternalClub: (
    organizationId: string,
    competitionId: string,
    teamId: string,
    input: ConnectTeamExternalClubRequest,
  ) => teams().externalClubs.connect(organizationId, competitionId, teamId, input),
  createRosterInvitation: (
    organizationId: string,
    competitionId: string,
    teamId: string,
    input: CreateRosterInvitationRequestInput,
  ) => teams().rosterInvitations.create(organizationId, competitionId, teamId, input),
  decideEntry: (
    organizationId: string,
    competitionId: string,
    entryId: string,
    decision: "approve" | "reject",
  ) =>
    decision === "approve"
      ? browserSdkClient().competitions.approveTeamEntry(organizationId, competitionId, entryId)
      : browserSdkClient().competitions.rejectTeamEntry(organizationId, competitionId, entryId),
  getMyProfile: () => teams().players.getProfile(),
  addMyGameAccount: (input: AddMyPlayerGameAccountRequest) => teams().players.addGameAccount(input),
  updateMyGameAccount: (accountId: string, input: UpdateMyPlayerGameAccountRequest) =>
    teams().players.updateGameAccount(accountId, input),
  associateMyExternalClub: (input: AssociateMyPlayerExternalClubRequest) =>
    teams().players.associateExternalClub(input),
  getMyNextEncounter: () => teams().players.getNextEncounter(),
  getMyTeams: () => teams().players.listTeams(),
  setActiveTeam: (input: SetActiveTeamRequest) => teams().players.setActiveTeam(input),
  acceptRosterInvitation: (input: AcceptRosterInvitationRequest) =>
    teams().rosterInvitations.accept(input),
  listMyRosterInvitations: () => teams().rosterInvitations.listMine(),
  respondToRosterInvitation: (invitationId: string, input: RespondToRosterInvitationRequest) =>
    teams().rosterInvitations.respond(invitationId, input),
};
