import { createOrganizationAudit } from "./organization-audit.composition.ts";
import { createCompetitionLifecycle } from "./competition-lifecycle.composition.ts";
import { createRateLimitCheck } from "./rate-limits.composition.ts";
import type { AppModules, CreateModulesInput } from "./app-modules.ts";
export type { AppModules, CreateModulesInput } from "./app-modules.ts";
import { createTransactionPort } from "@/adapters/persistence/pg-transaction.ts";
import {
  CompetitionRosterEntryGate,
  DeferredRosterEntryGate,
} from "@/adapters/teams/roster-entry-gate.port.ts";
import { NoopEventPublisher } from "@/adapters/events/noop-event-publisher.ts";
import {
  InMemoryCompetitionMembershipRepository,
  InMemoryCompetitionRepository,
} from "@/adapters/competitions/in-memory.repository.ts";
import { PostgresCompetitionMembershipRepository } from "@/adapters/competitions/postgres-membership.repository.ts";
import {
  PostgresStaffSeatAdmissionLock,
  StaffSeatHoldersBridge,
  UNSERIALIZED_STAFF_SEAT_ADMISSIONS,
} from "@/adapters/organizations/staff-seat-holders.bridge.ts";
import { PostgresCompetitionRepository } from "@/adapters/competitions/postgres.repository.ts";
import { CryptoIdGenerator, SystemClock } from "@/adapters/organizations/crypto-ports.ts";
import { InMemoryActorContactReader } from "@/adapters/identity/actor-contact.reader.ts";
import { createBillingModule, withPlanUsage } from "./billing.module.ts";
import {
  PostgresActiveCompetitionCount,
  RepositoryActiveCompetitionCount,
} from "@/adapters/competitions/active-competition-count.query.ts";
import { createIdentityModule } from "./identity.module.ts";
import { createAccountDeletion } from "./account-deletion.composition.ts";
import { createOrganizationMemberDirectory } from "./organization-members.composition.ts";
import { createOrganizationsModule } from "./organizations.module.ts";
import { createEntryInvitations } from "./entry-invitations.composition.ts";
import { createCompetitionsModule } from "./competitions.module.ts";
import { createTeamsModule } from "./teams.module.ts";
import { CompetitionApplicationFlow } from "@/application/competitions/competition-application.flow.ts";
import { CompetitionInvitationAcceptanceFlow } from "@/application/competitions/competition-invitation-acceptance.flow.ts";
import { createAuthorizationModule, type AuthorizationModule } from "./authorization.module.ts";
import { DeferredAuthorizationPort } from "./deferred-authorization.port.ts";
import { createTeamManagement } from "./team-management.composition.ts";
import { createMatchOperations } from "./match-operations.composition.ts";
import { PlayerInsightsFlow } from "@/application/analytics/player-insights.flow.ts";
import { OnboardingCompletionFlow } from "@/application/identity/onboarding-completion.flow.ts";

/**
 * Composition root for apps/api — wires core domain modules, delegates match
 * operations (`scheduling`/`game-data`/`results`/`statistics`/`portal`) to
 * `createMatchOperations`, then binds cross-cutting flows (audit, onboarding).
 */
export function createModules(input: CreateModulesInput): AppModules {
  const { pool, authInternal } = input;
  const ids = new CryptoIdGenerator();
  const clock = input.clock ?? new SystemClock();
  const transaction = createTransactionPort(pool);
  const deferredAuthorization = new DeferredAuthorizationPort();
  const entryGate = new DeferredRosterEntryGate();
  const eventPublisher = new NoopEventPublisher();

  const billing = createBillingModule(pool, deferredAuthorization, {
    transaction,
    clock,
    ids,
    payments: input.payments,
    mobileStore: input.mobileStore,
    cachePlanCatalog: input.cachePlanCatalog ?? false,
  });
  const competitionMemberships = pool
    ? new PostgresCompetitionMembershipRepository(pool)
    : new InMemoryCompetitionMembershipRepository();
  const organizations = createOrganizationsModule({
    pool,
    authorization: deferredAuthorization,
    staffSeats: billing.planLimits.staffSeats,
    staffSeatHolders: (organizationMemberships) =>
      new StaffSeatHoldersBridge({
        admissions: pool
          ? new PostgresStaffSeatAdmissionLock(pool)
          : UNSERIALIZED_STAFF_SEAT_ADMISSIONS,
        organizationMemberships,
        competitionMemberships,
      }),
    transaction,
    clock,
  });
  const identity = createIdentityModule({ pool });
  const competitionRepository = pool
    ? new PostgresCompetitionRepository(pool)
    : new InMemoryCompetitionRepository();
  const teams = createTeamsModule({
    pool,
    competitions: competitionRepository,
    authorization: deferredAuthorization,
    transaction,
    entryGate,
  });
  const competitions = createCompetitionsModule({
    pool,
    competitions: competitionRepository,
    memberships: competitionMemberships,
    authorization: deferredAuthorization,
    organizationMemberships: organizations.repositories.memberships,
    audit: organizations.repositories.audit,
    transaction,
    mutationLock: organizations.repositories.mutationLock,
    organizations: organizations.repositories.organizations,
    planLimits: billing.planLimits.competitions,
    staffSeats: {
      lockForAdmission: (organizationId) =>
        organizations.repositories.staffSeatHolders.lockForAdmission(organizationId),
      refusal: async (organizationId, actorId) => {
        const seat = await organizations.checkStaffSeat.execute({
          organizationId,
          candidateActorId: actorId,
        });
        return seat.isOk() ? null : seat.error;
      },
    },
  });
  entryGate.bind(new CompetitionRosterEntryGate(competitions.entryRepository));

  let authorizationModule: AuthorizationModule | undefined;
  const matchOps = createMatchOperations({
    pool,
    fetcher: input.fetcher,
    eaClubsBaseUrl: input.eaClubsBaseUrl,
    providerMatches: input.providerMatches,
    clock,
    ids,
    transaction,
    eventPublisher,
    authorization: deferredAuthorization,
    bindAuthorization: (scheduling) => {
      authorizationModule = createAuthorizationModule({
        organizations,
        competitions,
        teams,
        transaction,
        scheduling,
        staffSeats: billing.planLimits.staffSeats,
      });
      deferredAuthorization.bind(authorizationModule.port);
      return authorizationModule.port;
    },
    billing,
    organizations,
    identity,
    competitions,
    teams,
    email: input.email,
    resultsSystemActorId: input.resultsSystemActorId,
    schedulingSystemActorId: input.schedulingSystemActorId,
  });
  if (!authorizationModule) {
    throw new Error("createModules: authorization module was not bound");
  }
  const authorization = authorizationModule;

  const teamManagement = createTeamManagement({
    authorization: deferredAuthorization,
    competitions,
    teams,
  });
  const competitionApplications = new CompetitionApplicationFlow({
    transaction,
    getDiscoverable: competitions.getDiscoverable,
    apply: competitions.applyToCompetition,
    createApplicantTeam: teams.createApplicantTeam,
    claimCaptaincy: teams.claimApplicantCaptaincy,
    entries: competitions.entryRepository,
    teams: teams.repositories.teams,
    profiles: teams.repositories.profiles,
    rosters: teams.repositories.rosters,
    activity: matchOps.activityFeed.entries,
  });
  const entryInvitations = createEntryInvitations({
    transaction,
    writer: matchOps.activityFeed.notifications.writer,
    entryActivity: matchOps.activityFeed.entries,
    competitions,
    teams,
    organizations: organizations.repositories.organizations,
  });
  const listOrganizationMembers = createOrganizationMemberDirectory({
    authorization: deferredAuthorization,
    organizations,
    identity,
    competitions,
    teams,
  });

  const billingWithUsage = withPlanUsage(
    billing,
    pool
      ? new PostgresActiveCompetitionCount(pool)
      : new RepositoryActiveCompetitionCount(competitionRepository),
    organizations.repositories,
  );

  const modules = {
    rateLimits: createRateLimitCheck({
      pool: input.rateLimitPool ?? pool,
      clock,
      settings: input.rateLimit,
    }),
    accountDeletion: createAccountDeletion({
      playerPlus: billingWithUsage.playerPlus,
      pool,
      clock,
      ids,
      transaction,
      authInternal,
      contacts:
        identity.contacts instanceof InMemoryActorContactReader ? identity.contacts : undefined,
      emailSender: matchOps.activityFeed.notifications.email.sender,
      webBaseUrl: input.email?.webBaseUrl,
    }),
    activityCommands: matchOps.activityFeed.commands,
    authorization,
    billing: billingWithUsage,
    playerInsights: new PlayerInsightsFlow({
      playerPlus: billingWithUsage.playerPlus,
      playerProfile: teams.getPlayerProfile,
      gameProfile: matchOps.gameData.getPlayerGameProfile,
    }),
    competitionApplications,
    competitions,
    entryInvitations,
    sanctions: matchOps.sanctions,
    officialSelection: matchOps.officialSelection,
    swissRoundCommands: matchOps.swissRoundCommands,
    fixtureTieCommands: matchOps.fixtureTieCommands,
    runScheduleChangeExpiry: matchOps.runScheduleChangeExpiry,
    runUpcomingMatchReminders: matchOps.runUpcomingMatchReminders,
    runConfirmationExpiry: matchOps.runConfirmationExpiry,
    recalculateRescheduledCandidates: matchOps.recalculateRescheduledCandidates,
    gameData: matchOps.gameData,
    ...matchOps.encounterReads,
    listCompetitionDisputes: matchOps.listCompetitionDisputes,
    identity,
    notifications: matchOps.activityFeed.notifications,
    organizations: { ...organizations, listOrganizationMembers },
    publicPortal: matchOps.publicPortal,
    results: matchOps.results,
    encounterOpenSelection: matchOps.encounterOpenSelection,
    scheduling: matchOps.scheduling,
    statistics: matchOps.statistics,
    teams,
    teamManagement,
    transaction,
    voidOfficialResultAndUnproject: matchOps.voidOfficialResultAndUnproject,
  };
  const audit = createOrganizationAudit(
    { pool, authorization: deferredAuthorization, clock, ids, transaction },
    modules,
  );
  const competitionLifecycle = createCompetitionLifecycle({
    authorization: deferredAuthorization,
    clock,
    ids,
    transaction,
    operations: audit.operations,
    competitions,
    scheduling: matchOps.scheduling,
    results: matchOps.results,
  });
  return {
    ...modules,
    audit,
    competitionLifecycle,
    competitionInvitations: new CompetitionInvitationAcceptanceFlow(modules),
    onboardingCompletion: new OnboardingCompletionFlow(modules),
  };
}
