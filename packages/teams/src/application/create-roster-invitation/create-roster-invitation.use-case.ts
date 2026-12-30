import {
  err,
  ok,
  type ClockPort,
  type AuthorizationPort,
  type CompetitionId,
  type IdGeneratorPort,
  type OrganizationId,
  type Result,
  type TeamId,
  type ActorId,
} from "@futrob/shared-kernel";
import type { RosterMembershipRole } from "../../domain/entities/competition-roster-membership.ts";
import {
  normalizeGameAccountIdentifier,
  type PlayerGameAccount,
} from "../../domain/entities/player-game-account.ts";
import {
  isRosterMembershipRole,
  ROSTER_INVITATION_STATUS,
  type RosterInvitationRedeemPolicy,
  type RosterInvitationStatus,
} from "../../domain/entities/roster-invitation.ts";
import {
  InvalidRosterInvitationRole,
  RosterInviteeAmbiguous,
  RosterInviteeNotFound,
  type CreateRosterInvitationError,
} from "../../domain/errors/roster-invitation.errors.ts";
import { TeamNotFound } from "../../domain/errors/team.errors.ts";
import type { CompetitionPlatformReader } from "../../domain/ports/competition-platform.reader.ts";
import type { PlayerGameAccountRepository } from "../../domain/ports/player-game-account.repository.ts";
import type { PlayerProfileRepository } from "../../domain/ports/player-profile.repository.ts";
import type { RosterEntryGatePort } from "../../domain/ports/roster-entry-gate.port.ts";
import type { RosterInvitationRepository } from "../../domain/ports/roster-invitation.repository.ts";
import type { RosterInvitationTokenPort } from "../../domain/ports/roster-invitation-token.port.ts";
import type { TeamRepository } from "../../domain/ports/team.repository.ts";
import {
  permissionToGrantRosterRole,
  TEAM_PERMISSION,
} from "../../domain/policies/team-permissions.ts";
import { rosterEntryInactiveError } from "../require-roster-entry-live.ts";
import { teamPermissionError } from "../require-team-permission.ts";

const DEFAULT_EXPIRES_IN_MS = 7 * 24 * 60 * 60 * 1000;

export interface CreateRosterInvitationInput {
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
  readonly teamId: TeamId;
  readonly role?: RosterMembershipRole;
  readonly invitedByActorId: ActorId;
  readonly invitedByDisplayName?: string | null;
  readonly inviteeIdentifier?: string | null;
  readonly message?: string | null;
  readonly expiresInMs?: number;
  readonly redeemPolicy?: RosterInvitationRedeemPolicy;
}

export interface CreateRosterInvitationResult {
  readonly invitationId: string;
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
  readonly teamId: TeamId;
  readonly role: RosterMembershipRole;
  readonly status: RosterInvitationStatus;
  readonly inviteeIdentifier: string | null;
  readonly expiresAt: Date;
  readonly createdAt: Date;
  readonly token: string;
}

function normalizeOptionalText(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export class CreateRosterInvitationUseCase {
  constructor(
    private readonly deps: {
      readonly teams: TeamRepository;
      readonly invitations: RosterInvitationRepository;
      readonly profiles: PlayerProfileRepository;
      readonly accounts: PlayerGameAccountRepository;
      readonly clock: ClockPort;
      readonly ids: IdGeneratorPort;
      readonly tokens: RosterInvitationTokenPort;
      readonly authorization: AuthorizationPort;
      readonly entryGate: RosterEntryGatePort;
      readonly competitionPlatforms: CompetitionPlatformReader;
    },
  ) {}

  async execute(
    input: CreateRosterInvitationInput,
  ): Promise<Result<CreateRosterInvitationResult, CreateRosterInvitationError>> {
    const forbidden = await teamPermissionError({
      authorization: this.deps.authorization,
      actorId: input.invitedByActorId,
      permission: TEAM_PERMISSION.invitationsManage,
      scope: {
        organizationId: input.organizationId,
        competitionId: input.competitionId,
        teamId: input.teamId,
      },
    });
    if (forbidden) return err(forbidden);
    const role = input.role ?? "player";
    if (!isRosterMembershipRole(role)) {
      return err(
        new InvalidRosterInvitationRole({
          code: "teams.invalid_roster_role",
          message: "Roster invitation role must be player, captain, or vice_captain",
          role,
        }),
      );
    }

    if (role !== "player") {
      const cannotGrant = await teamPermissionError({
        authorization: this.deps.authorization,
        actorId: input.invitedByActorId,
        permission: permissionToGrantRosterRole(role),
        scope: {
          organizationId: input.organizationId,
          competitionId: input.competitionId,
          teamId: input.teamId,
        },
      });
      if (cannotGrant) return err(cannotGrant);
    }

    const team = await this.deps.teams.findById(input.organizationId, input.teamId);
    if (!team) {
      return err(
        new TeamNotFound({
          code: "teams.not_found",
          message: "Team not found",
        }),
      );
    }
    const inactive = await rosterEntryInactiveError(this.deps.entryGate, input);
    if (inactive) return err(inactive);

    const inviteeIdentifier = normalizeOptionalText(input.inviteeIdentifier);
    let inviteeActorId: ActorId | null = null;
    if (inviteeIdentifier) {
      const invitee = await this.resolveInvitee(input, inviteeIdentifier);
      if (!invitee.isOk()) return err(invitee.error);
      inviteeActorId = invitee.value;
    }
    const invitedByGamertag = await this.resolveInviterGamertag(input.invitedByActorId);

    const now = this.deps.clock.now();
    const expiresInMs = input.expiresInMs ?? DEFAULT_EXPIRES_IN_MS;
    const expiresAt = new Date(now.getTime() + expiresInMs);
    const invitationId = this.deps.ids.generate();
    const token = this.deps.tokens.generateToken();
    const tokenHash = this.deps.tokens.hashToken(token);

    // A directed invitation targets one recipient, and a role above player is never shared
    // through a link anyone can redeem; multi redemption applies to plain player links only.
    const redeemPolicy =
      inviteeActorId || role !== "player" ? "single" : (input.redeemPolicy ?? "single");

    await this.deps.invitations.create({
      id: invitationId,
      organizationId: input.organizationId,
      competitionId: input.competitionId,
      teamId: input.teamId,
      role,
      tokenHash,
      status: ROSTER_INVITATION_STATUS.pending,
      invitedByActorId: input.invitedByActorId,
      invitedByDisplayName: normalizeOptionalText(input.invitedByDisplayName),
      invitedByGamertag,
      inviteeActorId,
      inviteeIdentifier,
      message: normalizeOptionalText(input.message),
      expiresAt,
      acceptedByActorId: null,
      respondedAt: null,
      createdAt: now,
      redeemPolicy,
    });

    return ok({
      invitationId,
      organizationId: input.organizationId,
      competitionId: input.competitionId,
      teamId: input.teamId,
      role,
      status: ROSTER_INVITATION_STATUS.pending,
      inviteeIdentifier,
      expiresAt,
      createdAt: now,
      token,
    });
  }

  /**
   * The player who declared the identifier. The same one can exist on several platforms, so
   * when it matches several players only those on the competition's platform count, and if
   * that still leaves more than one the invitation is refused rather than sent to a guess.
   */
  private async resolveInvitee(
    scope: Pick<CreateRosterInvitationInput, "organizationId" | "competitionId">,
    identifier: string,
  ): Promise<Result<ActorId, RosterInviteeNotFound | RosterInviteeAmbiguous>> {
    const accounts = await this.deps.accounts.findByNormalizedIdentifier(
      normalizeGameAccountIdentifier(identifier),
    );
    let actorIds = await this.actorsOf(accounts);
    if (actorIds.length > 1) {
      const platform = await this.deps.competitionPlatforms.findPlatform(
        scope.organizationId,
        scope.competitionId,
      );
      const samePlatform = await this.actorsOf(
        accounts.filter((account) => account.platform === platform),
      );
      if (samePlatform.length > 0) actorIds = samePlatform;
    }
    const [actorId, ...others] = actorIds;
    if (!actorId) {
      return err(
        new RosterInviteeNotFound({
          code: "teams.invitee_not_found",
          message: "No player is registered with that game identifier",
          identifier,
        }),
      );
    }
    if (others.length > 0) {
      return err(
        new RosterInviteeAmbiguous({
          code: "teams.invitee_identifier_conflict",
          message: "Several players are registered with that game identifier",
          identifier,
        }),
      );
    }
    return ok(actorId);
  }

  private async actorsOf(accounts: readonly PlayerGameAccount[]): Promise<ActorId[]> {
    const profileIds = [...new Set(accounts.map((account) => account.playerProfileId))];
    const profiles = await Promise.all(profileIds.map((id) => this.deps.profiles.findById(id)));
    return profiles.flatMap((profile) => (profile ? [profile.actorId] : []));
  }

  private async resolveInviterGamertag(invitedByActorId: ActorId): Promise<string | null> {
    const profile = await this.deps.profiles.findByActor(invitedByActorId);
    if (!profile) return null;
    const accounts = await this.deps.accounts.listByProfile(profile.id);
    return accounts[0]?.identifier ?? null;
  }
}
