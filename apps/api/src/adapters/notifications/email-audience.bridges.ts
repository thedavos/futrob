import type { ResolveOrganizationEntitlementsUseCase } from "@futrob/billing";
import type {
  EmailAudience,
  EmailChannelAccessPort,
  EmailRecipientsPort,
} from "@futrob/notifications";
import type { MembershipRepository, OrganizationMembership } from "@futrob/organizations";
import { RESULT_PERMISSION } from "@futrob/results";
import {
  asActorId,
  asTeamId,
  type ActorId,
  type CompetitionId,
  type OrganizationId,
  type Permission,
} from "@futrob/shared-kernel";
import type {
  CompetitionRosterMembershipRepository,
  PlayerProfileBatchReader,
} from "@futrob/teams";

/**
 * Organization rows are read by whoever the organization activity feed admits: the same
 * permission, decided for every member, so an explicit deny wins over the role.
 */
const ORGANIZATION_FEED_PERMISSION = RESULT_PERMISSION.resultApprove;
const MEMBERSHIP_PAGE = 500;

/**
 * Members of an organization allowed one permission in one scope, decided for all of them
 * at once and exactly as `AuthorizationPort.decide` would decide each one.
 */
export interface OrganizationAudienceAccess {
  allowedMembers(input: {
    readonly members: readonly OrganizationMembership[];
    readonly permission: Permission;
    readonly scope: {
      readonly organizationId: OrganizationId;
      readonly competitionId?: CompetitionId | null;
    };
  }): Promise<readonly ActorId[]>;
}

/**
 * Who reads email for an activity audience, matching who reads that row on the web: members
 * allowed to read the organization feed in the fact's competition (its staff included, a deny
 * there excluded), captain and vice-captain of a Team within its competition (ADR-0017), and
 * the actor for a directed row.
 */
export class ActivityAudienceEmailRecipients implements EmailRecipientsPort {
  constructor(
    private readonly deps: {
      readonly memberships: MembershipRepository;
      readonly rosters: CompetitionRosterMembershipRepository;
      readonly profiles: PlayerProfileBatchReader;
      readonly audienceAccess: OrganizationAudienceAccess;
    },
  ) {}

  async actorsFor(audience: EmailAudience): Promise<readonly ActorId[]> {
    switch (audience.audience) {
      case "actor":
        return [asActorId(audience.audienceId)];
      case "organization": {
        const members = await this.deps.memberships.listByOrganization(
          audience.organizationId,
          MEMBERSHIP_PAGE,
        );
        // Decided in the fact's competition, so its own staff are included and a deny there
        // excludes an operator the organization would otherwise admit. One batch for every
        // member, never a decision per member (#403).
        return this.deps.audienceAccess.allowedMembers({
          members,
          permission: ORGANIZATION_FEED_PERMISSION,
          scope: {
            organizationId: audience.organizationId,
            competitionId: audience.competitionId,
          },
        });
      }
      case "team": {
        if (!audience.competitionId) return [];
        const roster = await this.deps.rosters.listByTeam(
          audience.organizationId,
          audience.competitionId,
          asTeamId(audience.audienceId),
        );
        const leaders = roster.filter((member) => member.role !== "player");
        if (leaders.length === 0) return [];
        const profiles = new Map(
          (
            await this.deps.profiles.findByIds([
              ...new Set(leaders.map((member) => member.playerProfileId)),
            ])
          ).map((profile) => [profile.id, profile]),
        );
        return leaders.flatMap((member) => {
          const profile = profiles.get(member.playerProfileId);
          return profile ? [profile.actorId] : [];
        });
      }
    }
  }
}

/** Free is web only; Pro and Liga include email (ADR-0025). */
export class BillingEmailChannelAccess implements EmailChannelAccessPort {
  constructor(private readonly resolve: ResolveOrganizationEntitlementsUseCase) {}

  async allowsEmail(organizationId: OrganizationId): Promise<boolean> {
    const { entitlements } = (await this.resolve.execute(organizationId)).plan;
    return entitlements.features.notificationChannels.includes("email");
  }
}
