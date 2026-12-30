export type {
  CompetitionMatchRules,
  ResolutionMode,
} from "./domain/value-objects/resolution-mode.ts";
export { type CompetitionExploreListing } from "./domain/entities/competition.ts";
export {
  COMPETITION_RESULT_SOURCES,
  type CompetitionResultSource,
} from "./domain/value-objects/competition-result-source.ts";
export type {
  Competition,
  CompetitionFormat,
  CompetitionPlatform,
  CompetitionRegion,
  CompetitionStatus,
} from "./domain/entities/competition.ts";
export type {
  CompetitionRankingEligibility,
  CompetitionRules,
} from "./domain/entities/competition-rules.ts";
export type {
  CompetitionMembership,
  CompetitionMembershipRole,
} from "./domain/entities/competition-membership.ts";
export type { CompetitionMembershipRepository } from "./domain/ports/competition-membership.repository.ts";
export {
  COMPETITION_PERMISSION,
  COMPETITION_PERMISSIONS,
  COMPETITION_ROLE_PERMISSIONS,
} from "./domain/policies/competition-permissions.ts";
export { DEFAULT_TEAM_RANGE } from "./domain/value-objects/team-range.ts";
export {
  parseCalendarDate,
  type CalendarDate,
  type CompetitionSchedule,
} from "./domain/value-objects/competition-schedule.ts";
export {
  COMPETITION_COVER_PRESETS,
  DEFAULT_COMPETITION_COVER,
  parseCompetitionCover,
  type CompetitionCover,
  type CompetitionCoverPreset,
} from "./domain/value-objects/competition-cover.ts";
export {
  ACTIVE_COMPETITION_STATUSES,
  isActiveCompetitionStatus,
  canPublish,
  COMPETITION_LIFECYCLE_REASON_MAX_LENGTH,
  availableLifecycleActions,
  isPlayStoppedStatus,
  type CompetitionLifecycleAction,
} from "./domain/policies/competition-lifecycle.ts";
export type {
  CompetitionEncounterProgressPort,
  CompetitionLifecycleAuditEntry,
  CompetitionLifecycleAuditPort,
  CompetitionQuotaLockPort,
} from "./domain/ports/competition-lifecycle.ports.ts";
export {
  DISCOVERABLE_COMPETITION_STATUSES,
  isDiscoverableCompetitionStatus,
} from "./domain/policies/discoverable-competition.ts";
export type {
  CompetitionDiscoveryFilter,
  CompetitionDiscoveryReader,
  CompetitionDiscoverySort,
  DiscoverableCompetitionPage,
  DiscoverableCompetitionRecord,
} from "./domain/ports/competition-discovery.reader.ts";
export {
  selectStageMatchRules,
  type CompetitionStageBand,
} from "./domain/policies/select-stage-match-rules.ts";

export type {
  CompetitionRef,
  CompetitionResultSourceReader,
} from "./domain/ports/competition-result-source.reader.ts";
export type {
  CompetitionDraft,
  CompetitionRepository,
} from "./domain/ports/competition.repository.ts";

export {
  CompetitionNotFound,
  EntryNotFound,
  type ApplyToCompetitionError,
  CompetitionAuthorizationForbidden,
  type JoinCompetitionError,
  type GetDiscoverableCompetitionError,
} from "./domain/errors/competition.errors.ts";

export { CreateCompetitionDraftUseCase } from "./application/create-competition-draft/create-competition-draft.use-case.ts";
export { GetCompetitionDraftUseCase } from "./application/get-competition-draft/get-competition-draft.use-case.ts";
export { ListOrganizationCompetitionsUseCase } from "./application/list-organization-competitions/list-organization-competitions.use-case.ts";
export { JoinCompetitionUseCase } from "./application/join-competition/join-competition.use-case.ts";
export type {
  CompetitionEntry,
  CompetitionEntryStatus,
} from "./domain/entities/competition-entry.ts";
export type { CompetitionEntryRepository } from "./domain/ports/competition-entry.repository.ts";
export type { CompetitionPlanLimitsPort } from "./domain/ports/competition-plan-limits.port.ts";
export { RegisterTeamEntryUseCase } from "./application/register-team-entry/register-team-entry.use-case.ts";
export { ApproveCompetitionEntryUseCase } from "./application/approve-competition-entry/approve-competition-entry.use-case.ts";
export { RejectCompetitionEntryUseCase } from "./application/reject-competition-entry/reject-competition-entry.use-case.ts";
export {
  UpdateCompetitionDraftUseCase,
  type UpdateCompetitionDraftInput,
} from "./application/update-competition-draft/update-competition-draft.use-case.ts";
export {
  ArchiveCompetitionUseCase,
  DeleteCompetitionDraftUseCase,
  FinishCompetitionUseCase,
  PauseCompetitionUseCase,
  ResumeCompetitionUseCase,
} from "./application/competition-lifecycle/competition-lifecycle.use-cases.ts";
export { PublishCompetitionUseCase } from "./application/publish-competition/publish-competition.use-case.ts";
export { UpdateCompetitionCoverUseCase } from "./application/update-competition-cover/update-competition-cover.use-case.ts";
export { UpdateCompetitionExploreListingUseCase } from "./application/update-competition-explore-listing/update-competition-explore-listing.use-case.ts";
export { ApplyToCompetitionUseCase } from "./application/apply-to-competition/apply-to-competition.use-case.ts";
export { OpenCompetitionRegistrationUseCase } from "./application/open-competition-registration/open-competition-registration.use-case.ts";
export { CloseCompetitionRegistrationUseCase } from "./application/close-competition-registration/close-competition-registration.use-case.ts";
export { ListCompetitionParticipantsUseCase } from "./application/list-competition-participants/list-competition-participants.use-case.ts";
export { RemoveCompetitionParticipantUseCase } from "./application/remove-competition-participant/remove-competition-participant.use-case.ts";
export { ChangeCompetitionMembershipRoleUseCase } from "./application/change-competition-membership-role/change-competition-membership-role.use-case.ts";
export type {
  CompetitionStaffSeatPort,
  CompetitionStaffSeatRefusal,
} from "./domain/ports/competition-staff-seat.port.ts";
export { ListDiscoverableCompetitionsUseCase } from "./application/list-discoverable-competitions/list-discoverable-competitions.use-case.ts";
export { GetDiscoverableCompetitionUseCase } from "./application/get-discoverable-competition/get-discoverable-competition.use-case.ts";

export {
  ENTRY_INVITATION_CHANNEL,
  ENTRY_INVITATION_MESSAGE_MAX_LENGTH,
  ENTRY_INVITATION_STATUS,
  type EntryInvitation,
  type EntryInvitationChannel,
  type EntryInvitationStatus,
} from "./domain/entities/entry-invitation.ts";
export { isEntryInvitationExpired } from "./domain/policies/entry-invitation-eligibility.ts";
export {
  EntryInvitationAlreadyDecided,
  type PublicEntryInvitationLinkError,
  type ResolveEntryInvitationError,
} from "./domain/errors/entry-invitation.errors.ts";
export type { EntryInvitationRepository } from "./domain/ports/entry-invitation.repository.ts";
export type { EntryInvitationCodePort } from "./domain/ports/entry-invitation-code.port.ts";
export {
  InviteTeamCaptainUseCase,
  type InviteTeamCaptainInput,
  type InviteTeamCaptainOutput,
} from "./application/entry-invitations/invite-team-captain.use-case.ts";
export {
  EnsureEntryInvitationLinkUseCase,
  RegenerateEntryInvitationLinkUseCase,
  ResolvePublicEntryInvitationLinkUseCase,
} from "./application/entry-invitations/entry-invitation-link.use-cases.ts";
export { RevokeEntryInvitationUseCase } from "./application/entry-invitations/revoke-entry-invitation.use-case.ts";
export {
  ListCompetitionEntryInvitationsUseCase,
  ListMyEntryInvitationsUseCase,
} from "./application/entry-invitations/list-entry-invitations.use-cases.ts";
export {
  DeclineEntryInvitationUseCase,
  RecordEntryInvitationAcceptanceUseCase,
  ResolveEntryInvitationUseCase,
  type EntryInvitationReference,
} from "./application/entry-invitations/respond-to-entry-invitation.use-cases.ts";
export {
  RegisterInvitedEntryUseCase,
  type RegisterInvitedEntryError,
} from "./application/entry-invitations/register-invited-entry.use-case.ts";

export {
  SANCTION_LIMITS,
  SANCTION_TARGET,
  SANCTION_TYPE,
  SANCTION_TYPES,
  isActiveSanction,
  type CompetitionSanction,
  type SanctionRevocation,
  type SanctionTargetType,
  type SanctionType,
} from "./domain/entities/competition-sanction.ts";
export {
  type ImposeSanctionError,
  type RevokeSanctionError,
} from "./domain/errors/sanction.errors.ts";
export { activePointDeductions } from "./domain/policies/sanction-terms.ts";
export type { CompetitionSanctionRepository } from "./domain/ports/competition-sanction.repository.ts";
export type { SanctionTargetReaderPort } from "./domain/ports/sanction-target.reader.ts";
export {
  ImposeSanctionUseCase,
  type ImposeSanctionInput,
} from "./application/sanctions/impose-sanction.use-case.ts";
export {
  RevokeSanctionUseCase,
  type RevokeSanctionInput,
} from "./application/sanctions/revoke-sanction.use-case.ts";
export {
  ListCompetitionSanctionsUseCase,
  ListTeamSanctionsUseCase,
} from "./application/sanctions/list-sanctions.use-cases.ts";
