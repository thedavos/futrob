import { randomUUID } from "node:crypto";
import {
  ApproveCompetitionEntryUseCase,
  ChangeCompetitionMembershipRoleUseCase,
  type CompetitionStaffSeatPort,
  CreateCompetitionDraftUseCase,
  ListOrganizationCompetitionsUseCase,
  GetCompetitionDraftUseCase,
  GetDiscoverableCompetitionUseCase,
  GetTeamEntryUseCase,
  JoinCompetitionUseCase,
  ListDiscoverableCompetitionsUseCase,
  RegisterTeamEntryUseCase,
  RejectCompetitionEntryUseCase,
  UpdateCompetitionDraftUseCase,
  PublishCompetitionUseCase,
  OpenCompetitionRegistrationUseCase,
  ApplyToCompetitionUseCase,
  UpdateCompetitionCoverUseCase,
  UpdateCompetitionExploreListingUseCase,
  CloseCompetitionRegistrationUseCase,
  ListCompetitionParticipantsUseCase,
  ListAccessibleCompetitionsUseCase,
  RemoveCompetitionParticipantUseCase,
  InviteTeamCaptainUseCase,
  EnsureEntryInvitationLinkUseCase,
  RegenerateEntryInvitationLinkUseCase,
  RevokeEntryInvitationUseCase,
  ListCompetitionEntryInvitationsUseCase,
  ListMyEntryInvitationsUseCase,
  ResolveEntryInvitationUseCase,
  ResolvePublicEntryInvitationLinkUseCase,
  RecordEntryInvitationAcceptanceUseCase,
  DeclineEntryInvitationUseCase,
  RegisterInvitedEntryUseCase,
  type CompetitionDiscoveryReader,
  type CompetitionPlanLimitsPort,
  type CompetitionSanctionRepository,
  type EntryInvitationRepository,
  type CompetitionEntryRepository,
  type CompetitionMembershipRepository,
  type CompetitionRepository,
} from "@futrob/competitions";
import type {
  OrganizationRepository,
  AuthorizationAuditRepository,
  MembershipRepository,
} from "@futrob/organizations";
import type {
  AuthorizationMutationLockPort,
  AuthorizationPort,
  TransactionPort,
} from "@futrob/shared-kernel";
import type { Pool } from "pg";
import {
  InMemoryCompetitionEntryRepository,
  PostgresCompetitionEntryRepository,
} from "@/adapters/competitions/competition-entry.repositories.ts";
import {
  InMemoryEntryInvitationRepository,
  PostgresEntryInvitationRepository,
  RandomEntryInvitationCodePort,
} from "@/adapters/competitions/entry-invitation.repositories.ts";
import {
  InMemoryCompetitionSanctionRepository,
  PostgresCompetitionSanctionRepository,
} from "@/adapters/competitions/sanction.repositories.ts";
import { InMemoryCompetitionDiscoveryReader } from "@/adapters/competitions/in-memory-discovery.reader.ts";
import { InMemoryCompetitionRepository } from "@/adapters/competitions/in-memory.repository.ts";
import { PostgresCompetitionDiscoveryReader } from "@/adapters/competitions/postgres-discovery.reader.ts";
import { PostgresCompetitionRepository } from "@/adapters/competitions/postgres.repository.ts";
import {
  PostgresCompetitionResultSourceReader,
  RepositoryCompetitionResultSourceReader,
} from "@/adapters/competitions/result-source.readers.ts";
import {
  InMemoryCompetitionQuotaLock,
  PostgresCompetitionQuotaLock,
} from "@/adapters/competitions/competition-quota-lock.ts";
import { contextualCompetitionRolePermissions } from "@/adapters/authorization/contextual-authorization.adapter.ts";
import { ExploreCompetitionsQuery } from "@/application/discovery/explore-competitions.query.ts";

export function createCompetitionsModule(input: {
  readonly pool: Pool | undefined;
  readonly competitions?: CompetitionRepository;
  /** Shared with the staff-seat count, which reads competition staff. */
  readonly memberships: CompetitionMembershipRepository;
  readonly authorization: AuthorizationPort;
  readonly organizationMemberships: MembershipRepository;
  readonly audit: AuthorizationAuditRepository;
  readonly transaction: TransactionPort;
  readonly mutationLock: AuthorizationMutationLockPort;
  readonly organizations: OrganizationRepository;
  readonly planLimits: CompetitionPlanLimitsPort;
  readonly staffSeats: CompetitionStaffSeatPort;
}) {
  const competitions: CompetitionRepository =
    input.competitions ??
    (input.pool
      ? new PostgresCompetitionRepository(input.pool)
      : new InMemoryCompetitionRepository());
  const memberships = input.memberships;
  const entries: CompetitionEntryRepository = input.pool
    ? new PostgresCompetitionEntryRepository(input.pool)
    : new InMemoryCompetitionEntryRepository();
  const discovery: CompetitionDiscoveryReader = input.pool
    ? new PostgresCompetitionDiscoveryReader(input.pool)
    : competitions instanceof InMemoryCompetitionRepository &&
        entries instanceof InMemoryCompetitionEntryRepository
      ? new InMemoryCompetitionDiscoveryReader(competitions, entries)
      : new InMemoryCompetitionDiscoveryReader(
          new InMemoryCompetitionRepository(),
          new InMemoryCompetitionEntryRepository(),
        );
  const listDiscoverable = new ListDiscoverableCompetitionsUseCase(discovery);
  const getDiscoverable = new GetDiscoverableCompetitionUseCase(discovery);
  const shared = { clock: { now: () => new Date() }, ids: { generate: () => randomUUID() } };
  const planLimits = input.planLimits;
  /** Shared by creation and the lifecycle commands that change the active count. */
  const quotaLock = input.pool
    ? new PostgresCompetitionQuotaLock(input.pool)
    : new InMemoryCompetitionQuotaLock();
  const invitations: EntryInvitationRepository = input.pool
    ? new PostgresEntryInvitationRepository(input.pool)
    : new InMemoryEntryInvitationRepository();
  const invitationDeps = {
    authorization: input.authorization,
    competitions,
    invitations,
    codes: new RandomEntryInvitationCodePort(),
    ...shared,
  };
  const sanctions: CompetitionSanctionRepository = input.pool
    ? new PostgresCompetitionSanctionRepository(input.pool)
    : new InMemoryCompetitionSanctionRepository();
  return {
    repository: competitions,
    /** What other contexts may know about where a competition takes its results from. */
    resultSources: input.pool
      ? new PostgresCompetitionResultSourceReader(input.pool)
      : new RepositoryCompetitionResultSourceReader(competitions),
    /** Append-only sanctions (ADR-0028); commands are composed in `sanctions.composition.ts`. */
    sanctionRepository: sanctions,
    discovery,
    membershipRepository: memberships,
    entryRepository: entries,
    quotaLock,
    createDraft: new CreateCompetitionDraftUseCase({
      competitions,
      planLimits,
      authorization: input.authorization,
      transaction: input.transaction,
      quotaLock,
      ...shared,
    }),
    updateCover: new UpdateCompetitionCoverUseCase({
      competitions,
      authorization: input.authorization,
      clock: shared.clock,
    }),
    updateExploreListing: new UpdateCompetitionExploreListingUseCase({
      competitions,
      authorization: input.authorization,
      clock: shared.clock,
    }),
    updateDraft: new UpdateCompetitionDraftUseCase({
      competitions,
      entries,
      planLimits,
      authorization: input.authorization,
      clock: shared.clock,
    }),
    getDraft: new GetCompetitionDraftUseCase(competitions),
    listByOrganization: new ListOrganizationCompetitionsUseCase(competitions),
    listAccessible: new ListAccessibleCompetitionsUseCase({ competitions, memberships }),
    join: new JoinCompetitionUseCase({
      competitions,
      memberships,
      clock: shared.clock,
      staffSeats: input.staffSeats,
    }),
    changeMembershipRole: new ChangeCompetitionMembershipRoleUseCase({
      authorization: input.authorization,
      competitions,
      memberships,
      organizationMemberships: input.organizationMemberships,
      audit: input.audit,
      transaction: input.transaction,
      roleCapabilities: { permissionsForRole: contextualCompetitionRolePermissions },
      mutationLock: input.mutationLock,
      staffSeats: input.staffSeats,
      ...shared,
    }),
    registerTeamEntry: new RegisterTeamEntryUseCase({
      competitions,
      entries,
      planLimits,
      authorization: input.authorization,
      ...shared,
    }),
    listParticipants: new ListCompetitionParticipantsUseCase(entries),
    removeParticipant: new RemoveCompetitionParticipantUseCase({
      competitions,
      entries,
      authorization: input.authorization,
    }),
    publish: new PublishCompetitionUseCase({
      competitions,
      entries,
      authorization: input.authorization,
      clock: shared.clock,
    }),
    getDiscoverable,
    applyToCompetition: new ApplyToCompetitionUseCase({ competitions, entries, ...shared }),
    openRegistration: new OpenCompetitionRegistrationUseCase({
      competitions,
      authorization: input.authorization,
      clock: shared.clock,
    }),
    closeRegistration: new CloseCompetitionRegistrationUseCase({
      competitions,
      authorization: input.authorization,
      clock: shared.clock,
    }),
    getTeamEntry: new GetTeamEntryUseCase(entries),
    approveTeamEntry: new ApproveCompetitionEntryUseCase({
      entries,
      competitions,
      planLimits,
      authorization: input.authorization,
    }),
    rejectTeamEntry: new RejectCompetitionEntryUseCase({
      entries,
      authorization: input.authorization,
    }),
    entryInvitations: {
      repository: invitations,
      invite: new InviteTeamCaptainUseCase(invitationDeps),
      ensureLink: new EnsureEntryInvitationLinkUseCase(invitationDeps),
      regenerateLink: new RegenerateEntryInvitationLinkUseCase(invitationDeps),
      revoke: new RevokeEntryInvitationUseCase(invitationDeps),
      listSent: new ListCompetitionEntryInvitationsUseCase(invitationDeps),
      listMine: new ListMyEntryInvitationsUseCase(invitations),
      resolve: new ResolveEntryInvitationUseCase(invitationDeps),
      resolvePublicLink: new ResolvePublicEntryInvitationLinkUseCase(invitationDeps),
      recordAcceptance: new RecordEntryInvitationAcceptanceUseCase(invitationDeps),
      decline: new DeclineEntryInvitationUseCase(invitationDeps),
      registerEntry: new RegisterInvitedEntryUseCase({
        competitions,
        entries,
        planLimits,
        ...shared,
      }),
    },
    explore: new ExploreCompetitionsQuery({
      list: listDiscoverable,
      get: getDiscoverable,
      organizations: input.organizations,
    }),
  };
}

export type CompetitionsModule = ReturnType<typeof createCompetitionsModule>;
