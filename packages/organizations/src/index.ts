export {
  normalizeOrganizationName,
  type Organization,
  type OrganizationChanges,
} from "./domain/entities/organization.ts";
export {
  INVITATION_STATUS,
  invitationStatusAt,
  compareInvitationListOrder,
  REDEEM_POLICY,
  type InvitationStatus,
  type InvitationListPosition,
  type OrganizationInvitation,
  type RedeemPolicy,
} from "./domain/entities/organization-invitation.ts";
export type { OrganizationMembership } from "./domain/entities/organization-membership.ts";
export type {
  MemberCompetitionAccess,
  MemberCompetitionAssignment,
  MemberCompetitionRole,
  OrganizationMemberRecord,
} from "./domain/entities/organization-member-record.ts";
export {
  DEFAULT_ORGANIZATION_LOGO,
  organizationLogoKeyPrefix,
  parseOrganizationLogo,
  type OrganizationLogo,
  type OrganizationLogoInput,
  type OrganizationLogoKey,
} from "./domain/value-objects/organization-logo.ts";
export {
  ORGANIZATION_SLUG_MAX_LENGTH,
  ORGANIZATION_SLUG_MIN_LENGTH,
  organizationSlugCandidates,
  parseOrganizationSlug,
  parseStoredOrganizationSlug,
  RESERVED_ORGANIZATION_SLUGS,
  slugifyOrganizationText,
  type OrganizationSlug,
} from "./domain/value-objects/organization-slug.ts";
export type {
  AccessGrant,
  AuthorizationAuditEntry,
  GrantEffect,
  PlatformRoleAssignment,
} from "./domain/entities/access-grant.ts";

export type {
  CompetitionInviteRole,
  InviteRole,
  OrgMembershipRole,
  OrganizationInviteRole,
} from "./domain/value-objects/organization-membership-role.ts";
export {
  isCompetitionInviteRole,
  isInviteRole,
  isOrganizationInviteRole,
} from "./domain/value-objects/organization-membership-role.ts";
export {
  MEMBER_DIRECTORY_CATALOG_LIMIT,
  MEMBER_DIRECTORY_MEMBER_LIMIT,
} from "./domain/policies/member-directory-limits.ts";
export {
  ORGANIZATION_PERMISSION,
  ORGANIZATION_PERMISSIONS,
  ORGANIZATION_ROLE_PERMISSIONS,
} from "./domain/policies/organization-permissions.ts";
export type {
  MembershipSummary,
  PostAuthDestination,
} from "./domain/value-objects/post-auth-destination.ts";

export type {
  InvitationRepository,
  MultiRedemptionClaim,
  OrganizationInvitationListQuery,
} from "./domain/ports/invitation.repository.ts";
export type { InvitationTokenPort } from "./domain/ports/invitation-token.port.ts";
export type { MembershipRepository } from "./domain/ports/membership.repository.ts";
export type { OrganizationMemberAccessSummarizer } from "./domain/ports/organization-member-access.summarizer.ts";
export type { OrganizationRepository } from "./domain/ports/organization.repository.ts";
export type { StaffSeatLimitPort } from "./domain/ports/staff-seat-limit.port.ts";
export type { StaffSeatHoldersPort } from "./domain/ports/staff-seat-holders.port.ts";
export { CheckStaffSeatUseCase } from "./application/staff-seats.ts";
export { OrganizationStaffLimitReached } from "./domain/errors/staff-seat.errors.ts";
export type {
  AccessGrantRepository,
  AuthorizationAuditRepository,
  PlatformRoleRepository,
} from "./domain/ports/access-grant.repository.ts";

export {
  InvitationNotFound,
  InvitationInvalid,
  InvitationExpired,
  InvitationRevoked,
  InvitationExhausted,
  InvitationAlreadyDecided,
  OrganizationNotFound,
  OrganizationForbidden,
  InvalidInvitationRole,
  InvalidInvitationRedeemPolicy,
  type AcceptInvitationError,
  type CreateInvitationError,
} from "./domain/errors/invitation.errors.ts";

export {
  InvalidOrganizationLogo,
  InvalidOrganizationName,
  InvalidOrganizationSlug,
  InvalidOrganizationTimeZone,
  OrganizationCreationKeyConflict,
  OrganizationNameConflict,
  OrganizationSlugConflict,
  type CreateOrganizationError,
} from "./domain/errors/organization.errors.ts";
export {
  OrganizationMemberDirectoryCatalogLimitReached,
  OrganizationMemberDirectoryLimitReached,
  type ListOrganizationMembersError,
} from "./domain/errors/organization-member.errors.ts";
export {
  AccessGrantNotFound,
  AuthorizationForbidden,
  AuthorizationScopeNotFound,
  LastSuperuserProtected,
  PlatformRoleNotFound,
  LastOrganizerProtected,
  OrganizationMembershipNotFound,
  type ManageAccessGrantError,
  type ManageOrganizationRoleError,
  type ManageSuperuserError,
} from "./domain/errors/authorization.errors.ts";

export {
  CreateOrganizationUseCase,
  type CreateOrganizationInput,
  type CreateOrganizationResult,
} from "./application/create-organization/create-organization.use-case.ts";
export {
  CheckOrganizationNameUseCase,
  type CheckOrganizationNameInput,
  type CheckOrganizationNameResult,
} from "./application/check-organization-name/check-organization-name.use-case.ts";
export {
  CheckOrganizationSlugUseCase,
  type CheckOrganizationSlugInput,
  type CheckOrganizationSlugResult,
} from "./application/check-organization-slug/check-organization-slug.use-case.ts";
export {
  GetOrganizationProfileUseCase,
  type GetOrganizationProfileInput,
} from "./application/get-organization-profile/get-organization-profile.use-case.ts";
export {
  UpdateOrganizationProfileUseCase,
  type UpdateOrganizationProfileError,
  type UpdateOrganizationProfileInput,
} from "./application/update-organization-profile/update-organization-profile.use-case.ts";
export {
  SetOrganizationLogoUseCase,
  type SetOrganizationLogoError,
  type SetOrganizationLogoInput,
} from "./application/set-organization-logo/set-organization-logo.use-case.ts";
export {
  ListMembershipsForActorUseCase,
  type ListMembershipsForActorInput,
} from "./application/list-memberships-for-actor/list-memberships-for-actor.use-case.ts";
export {
  ListOrganizationMembersUseCase,
  type ListOrganizationMembersInput,
  type ListOrganizationMembersResult,
} from "./application/list-organization-members/list-organization-members.use-case.ts";
export {
  CreateInvitationUseCase,
  type CreateInvitationInput,
  type CreateInvitationResult,
} from "./application/create-invitation/create-invitation.use-case.ts";
export {
  AcceptInvitationUseCase,
  type AcceptInvitationInput,
  type AcceptedInvitation,
} from "./application/accept-invitation/accept-invitation.use-case.ts";
export {
  ListOrganizationInvitationsUseCase,
  ORGANIZATION_INVITATION_LIST_LIMIT,
  RevokeOrganizationInvitationUseCase,
  type ListOrganizationInvitationsInput,
  type ListOrganizationInvitationsResult,
  type RevokeOrganizationInvitationError,
  type RevokeOrganizationInvitationInput,
} from "./application/manage-organization-invitations/manage-organization-invitations.use-case.ts";
export {
  InspectCompetitionInvitationUseCase,
  type InspectCompetitionInvitationError,
  type InspectCompetitionInvitationInput,
  type InspectedCompetitionInvitation,
} from "./application/inspect-competition-invitation/inspect-competition-invitation.use-case.ts";
export {
  InspectInvitationUseCase,
  type InspectInvitationError,
  type InspectInvitationInput,
  type InspectedInvitation,
} from "./application/inspect-invitation/inspect-invitation.use-case.ts";
export { resolvePostAuthDestination } from "./application/resolve-post-auth-destination/resolve-post-auth-destination.ts";
export {
  GetEffectiveAccessUseCase,
  type GetEffectiveAccessInput,
} from "./application/get-effective-access/get-effective-access.use-case.ts";
export {
  GetEffectiveAccessBatchUseCase,
  type GetEffectiveAccessBatchInput,
} from "./application/get-effective-access/get-effective-access-batch.use-case.ts";
export { RequirePermissionUseCase } from "./application/require-permission/require-permission.use-case.ts";
export { ListOrganizationAuditUseCase } from "./application/list-organization-audit/list-organization-audit.use-case.ts";
export type {
  OrganizationAuditEntry,
  OrganizationAuditCursor,
  OrganizationAuditQuery,
  OrganizationAuditReadQuery,
  OrganizationAuditCompetitionReaderPort,
  OrganizationAuditPage,
  OrganizationAuditReaderPort,
  OrganizationAuditSourcePort,
  OrganizationOperationAuditEntry,
  OrganizationOperationAuditRepository,
} from "./domain/ports/organization-audit.reader.ts";
export {
  DeleteAccessGrantUseCase,
  ListAccessGrantsUseCase,
  UpsertAccessGrantUseCase,
  type UpsertAccessGrantInput,
} from "./application/manage-access-grant/manage-access-grant.use-case.ts";
export { ListMemberAccessGrantsUseCase } from "./application/manage-access-grant/list-member-access-grants.use-case.ts";
export {
  AssignSuperuserUseCase,
  ChangeOrganizationRoleUseCase,
  RevokeSuperuserUseCase,
} from "./application/manage-roles/manage-roles.use-case.ts";
