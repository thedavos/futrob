import type {
  DisputeRow,
  ExploreCompetitionsQuery,
  ListOrganizationAuditQuery,
  OrganizationInvitationStatusDto,
  GetMyGameProfileQuery,
  GetMyMatchesQuery,
  GetMyRecentMatchPath,
  GetMyStatisticsQuery,
} from "@futrob/api-contracts";

/** Filters that distinguish one activity listing from another in the cache. */
type ActivityQueryKey = {
  readonly organizationId?: string;
  readonly competitionId?: string;
  readonly status?: "open" | "closed";
  readonly requiresAction?: boolean;
  readonly limit?: number;
};

export type MatchCenterScope = {
  readonly actorId: string | null;
  readonly organizationId: string;
  readonly competitionId: string;
  readonly encounterId: string;
};

/** Everything a Player Plus answer depends on; a different value is a different analysis. */
export type PlayerInsightsKeyScope = {
  readonly actorId: string | null;
  /** The linked game accounts (`playerDataScope`), so an edited account starts clean. */
  readonly account: string | null;
  readonly externalClubId: string | null;
  readonly from: string | null;
  readonly to: string | null;
  readonly hasPlayerPlusAccess: boolean;
};

export const queryKeys = {
  connectionProbe: (attempt: number) => ["connection-probe", attempt] as const,
  activities: {
    all: ["activities"] as const,
    organization: (organizationId: string, query: ActivityQueryKey) =>
      [...queryKeys.activities.all, "organization", organizationId, query] as const,
    organizationFeed: (organizationId: string, query: ActivityQueryKey = {}) =>
      [...queryKeys.activities.all, "organization", organizationId, "feed", query] as const,
    mineFeed: (query: ActivityQueryKey = {}) =>
      [...queryKeys.activities.all, "mine", "feed", query] as const,
    mine: (query: ActivityQueryKey) => [...queryKeys.activities.all, "mine", query] as const,
  },
  encounters: {
    all: ["encounters"] as const,
    view: (organizationId: string, encounterId: string) =>
      [...queryKeys.encounters.all, "view", organizationId, encounterId] as const,
    matchCenter: (scope: MatchCenterScope) =>
      [...queryKeys.encounters.all, "match-center", scope] as const,
    competition: (organizationId: string, competitionId: string) =>
      [...queryKeys.encounters.all, "competition", organizationId, competitionId] as const,
    competitionForActor: (organizationId: string, competitionId: string, actorId: string | null) =>
      [...queryKeys.encounters.competition(organizationId, competitionId), actorId] as const,
    candidates: (encounterId: string) =>
      [...queryKeys.encounters.all, "candidates", encounterId] as const,
    /** Results typed in by hand; under `encounters` so a selection command refreshes them. */
    manualCandidates: (organizationId: string, encounterId: string) =>
      [...queryKeys.encounters.all, "manual-candidates", organizationId, encounterId] as const,
    providerSync: (encounterId: string) =>
      [...queryKeys.encounters.all, "provider-sync", encounterId] as const,
    /** Operator dispute queue; under `encounters` so selection commands refresh it. */
    disputes: (organizationId: string, competitionId: string) =>
      [...queryKeys.encounters.all, "disputes", organizationId, competitionId] as const,
    officialSelection: (organizationId: string, encounterId: string, actingTeamId: string) =>
      [
        ...queryKeys.encounters.all,
        "official-selection",
        organizationId,
        encounterId,
        actingTeamId,
      ] as const,
    /** The operator's dossier: never shares a cache entry with a Team read. */
    operatorSelection: (organizationId: string, encounterId: string) =>
      [...queryKeys.encounters.all, "operator-selection", organizationId, encounterId] as const,
  },
  notifications: {
    all: ["notifications"] as const,
    emailPreferences: () => [...queryKeys.notifications.all, "email-preferences"] as const,
  },
  identity: {
    all: ["identity"] as const,
    bootstrap: () => [...queryKeys.identity.all, "bootstrap"] as const,
    onboardingStatus: () => [...queryKeys.identity.all, "onboarding-status"] as const,
    preferences: () => [...queryKeys.identity.all, "preferences"] as const,
    accountDeletion: () => [...queryKeys.identity.all, "account-deletion"] as const,
    sessions: () => [...queryKeys.identity.all, "sessions"] as const,
  },
  players: {
    all: ["players"] as const,
    me: () => [...queryKeys.players.all, "me"] as const,
    meTeams: () => [...queryKeys.players.all, "me", "teams"] as const,
    meRosterInvitations: () => [...queryKeys.players.all, "me", "roster-invitations"] as const,
    meNextEncounter: () => [...queryKeys.players.all, "me", "next-encounter"] as const,
    nextEncounterForActor: (actorId: string | null) =>
      actorId
        ? ([...queryKeys.players.meNextEncounter(), actorId] as const)
        : queryKeys.players.meNextEncounter(),
  },
  organizations: {
    audit: (organizationId: string, query: ListOrganizationAuditQuery) =>
      ["organizations", organizationId, "audit", query] as const,
    auditForActor: (
      organizationId: string,
      query: ListOrganizationAuditQuery,
      actorId: string | null,
    ) => [...queryKeys.organizations.audit(organizationId, query), actorId] as const,
    all: ["organizations"] as const,
    mine: () => [...queryKeys.organizations.all, "mine"] as const,
    postAuthDestination: (userKey?: string) =>
      userKey
        ? ([...queryKeys.organizations.all, "post-auth-destination", userKey] as const)
        : ([...queryKeys.organizations.all, "post-auth-destination"] as const),
    members: (organizationId: string) =>
      [...queryKeys.organizations.all, "members", organizationId] as const,
    /** Prefix for every status of one organization's invitations. */
    invitationsAll: (organizationId: string) =>
      [...queryKeys.organizations.all, "invitations", organizationId] as const,
    invitations: (organizationId: string, status: OrganizationInvitationStatusDto) =>
      [...queryKeys.organizations.invitationsAll(organizationId), status] as const,
    memberGrants: (organizationId: string, actorId: string) =>
      [...queryKeys.organizations.all, "member-grants", organizationId, actorId] as const,
    profile: (organizationId: string) =>
      [...queryKeys.organizations.all, "profile", organizationId] as const,
  },
  billing: {
    all: ["billing"] as const,
    playerPlus: (actorId: string) => [...queryKeys.billing.all, "player-plus", actorId] as const,
    playerPayments: () => [...queryKeys.billing.all, "player-payments"] as const,
    playerPlan: () => [...queryKeys.billing.all, "player-plan"] as const,
    plan: (organizationId: string) => [...queryKeys.billing.all, "plan", organizationId] as const,
    payments: (organizationId: string) =>
      [...queryKeys.billing.all, "payments", organizationId] as const,
    paymentStatus: (organizationId: string, country: string) =>
      [...queryKeys.billing.payments(organizationId), country] as const,
    disputes: () => [...queryKeys.billing.all, "disputes"] as const,
    disputeList: (offset: number) => [...queryKeys.billing.disputes(), "list", offset] as const,
    disputeReport: ({ provider, externalId }: Pick<DisputeRow, "provider" | "externalId">) =>
      [...queryKeys.billing.disputes(), "report", provider, externalId] as const,
    /** Anonymous plan catalog (`/public/plans`); the same for every actor. */
    publicPlans: () => [...queryKeys.billing.all, "public-plans"] as const,
    /** Superuser queue of organizations waiting for a plan. */
    planRequests: () => [...queryKeys.billing.all, "plan-requests"] as const,
  },
  authorization: {
    all: ["authorization"] as const,
    effectiveAccess: (
      scope: {
        readonly organizationId?: string;
        readonly competitionId?: string;
        readonly teamId?: string;
        readonly encounterId?: string;
      },
      permissions?: readonly string[],
    ) => [...queryKeys.authorization.all, "effective-access", scope, permissions] as const,
  },
  competitions: {
    all: ["competitions"] as const,
    mine: () => [...queryKeys.competitions.all, "mine"] as const,
    explore: (query: ExploreCompetitionsQuery) =>
      [...queryKeys.competitions.all, "explore", query] as const,
    /** Signed-out landing list; under `explore` so listing changes refresh it too. */
    exploreOpen: (q: string, platform: string | null) =>
      [...queryKeys.competitions.all, "explore", "open", q, platform] as const,
    exploreDetails: ["competitions", "explore", "detail"] as const,
    exploreDetail: (competitionId: string) =>
      [...queryKeys.competitions.exploreDetails, competitionId] as const,
    exploreRules: (organizationSlug: string, competitionKey: string) =>
      ["public-portal", "rules", organizationSlug, competitionKey] as const,
    exploreApplication: (competitionId: string) =>
      [...queryKeys.competitions.all, "explore", "application", competitionId] as const,
    byOrganization: (organizationId: string) =>
      [...queryKeys.competitions.all, "by-organization", organizationId] as const,
    /** Basic selector portfolio seeded by `/me/bootstrap`; under `byOrganization` so mutations invalidate it too. */
    byOrganizationSelector: (organizationId: string) =>
      [...queryKeys.competitions.byOrganization(organizationId), "selector"] as const,
    draft: (organizationId: string, competitionId: string) =>
      [...queryKeys.competitions.all, "draft", organizationId, competitionId] as const,
    /** Read-only rules view; nested under the draft so draft invalidations refresh it too. */
    rules: (organizationId: string, competitionId: string) =>
      [...queryKeys.competitions.draft(organizationId, competitionId), "rules"] as const,
    participants: (organizationId: string, competitionId: string) =>
      [...queryKeys.competitions.all, "participants", organizationId, competitionId] as const,
    teams: (organizationId: string) =>
      [...queryKeys.competitions.all, "teams", organizationId] as const,
    entryInvitations: (organizationId: string, competitionId: string) =>
      [...queryKeys.competitions.all, "entry-invitations", organizationId, competitionId] as const,
    entryInvitationLink: (organizationId: string, competitionId: string) =>
      [...queryKeys.competitions.entryInvitations(organizationId, competitionId), "link"] as const,
    entryInviteeSearch: (organizationId: string, competitionId: string, query: string) =>
      [
        ...queryKeys.competitions.entryInvitations(organizationId, competitionId),
        "invitee-search",
        query,
      ] as const,
    entryInvitation: (reference: string) =>
      [...queryKeys.competitions.all, "entry-invitation", reference] as const,
    publicEntryInvitationLink: (code: string) =>
      [...queryKeys.competitions.all, "public-entry-invitation-link", code] as const,
    myEntryInvitations: () => [...queryKeys.competitions.all, "my-entry-invitations"] as const,
    /** Every sanctions list of the competition; the Team's own read nests under it. */
    sanctions: (organizationId: string, competitionId: string) =>
      [...queryKeys.competitions.all, "sanctions", organizationId, competitionId] as const,
    teamSanctions: (organizationId: string, competitionId: string, teamId: string) =>
      [...queryKeys.competitions.sanctions(organizationId, competitionId), "team", teamId] as const,
  },
  teams: {
    all: ["teams"] as const,
    competitionManagement: (organizationId: string, competitionId: string) =>
      [...queryKeys.teams.all, "competition-management", organizationId, competitionId] as const,
    /** All cursor pages of the competition team list, shared across club/team name and sanction reads. */
    competitionManagementAll: (organizationId: string, competitionId: string) =>
      [...queryKeys.teams.competitionManagement(organizationId, competitionId), "all"] as const,
    competitionManagementDetail: (organizationId: string, competitionId: string, teamId: string) =>
      [
        ...queryKeys.teams.competitionManagement(organizationId, competitionId),
        "detail",
        teamId,
      ] as const,
  },
  scheduling: {
    all: ["scheduling"] as const,
    currentFixture: (organizationId: string, competitionId: string) =>
      [...queryKeys.scheduling.all, "current-fixture", organizationId, competitionId] as const,
    currentFixtureForActor: (
      organizationId: string,
      competitionId: string,
      actorId: string | null,
    ) => [...queryKeys.scheduling.currentFixture(organizationId, competitionId), actorId] as const,
  },
  statistics: {
    all: ["statistics"] as const,
    me: (query: GetMyStatisticsQuery = {}) =>
      [...queryKeys.statistics.all, "me", "summary", query] as const,
    meMatches: (query: GetMyMatchesQuery) =>
      [...queryKeys.statistics.all, "me", "matches", query] as const,
    competitionTeams: (organizationId: string, competitionId: string) =>
      [...queryKeys.statistics.all, "competition-teams", organizationId, competitionId] as const,
  },
  /** Protected Player Plus analysis; see `purgePlayerInsights` for when it is dropped. */
  playerInsights: {
    all: ["player-insights"] as const,
    report: (scope: PlayerInsightsKeyScope) =>
      [...queryKeys.playerInsights.all, scope, "report"] as const,
    card: (scope: PlayerInsightsKeyScope) =>
      [...queryKeys.playerInsights.all, scope, "card"] as const,
    teammate: (scope: PlayerInsightsKeyScope, teammateId: string) =>
      [...queryKeys.playerInsights.all, scope, "teammate", teammateId] as const,
  },
  gameData: {
    all: ["game-data"] as const,
    clubSearch: (input: {
      readonly query: string;
      readonly platform: string;
      readonly providerKey?: string;
      readonly gameEdition?: string;
    }) => [...queryKeys.gameData.all, "clubs", "search", input] as const,
    meRecentMatches: (externalClubId?: string) =>
      externalClubId
        ? ([...queryKeys.gameData.all, "me", "recent-matches", externalClubId] as const)
        : ([...queryKeys.gameData.all, "me", "recent-matches"] as const),
    meGameProfile: (query: GetMyGameProfileQuery = {}) =>
      [...queryKeys.gameData.all, "me", "game-profile", query] as const,
    meRecentMatch: (
      input: GetMyRecentMatchPath & {
        readonly externalClubId?: string;
      },
    ) => [...queryKeys.gameData.meRecentMatches(), "detail", input] as const,
    providerHealth: (providerKey: string) =>
      [...queryKeys.gameData.all, "providers", providerKey, "health"] as const,
    club: (input: {
      readonly externalClubId: string;
      readonly platform: string;
      readonly providerKey?: string;
      readonly gameEdition?: string;
    }) => [...queryKeys.gameData.all, "clubs", "retrieve", input] as const,
  },
} as const;
