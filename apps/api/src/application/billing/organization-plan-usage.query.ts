import type {
  GetOrganizationPlanUseCase,
  OrganizationPlanOverview,
  BillingForbidden,
} from "@futrob/billing";
import type { StaffSeatHoldersPort } from "@futrob/organizations";
import { ok, type ActorId, type OrganizationId, type Result } from "@futrob/shared-kernel";

export interface OrganizationPlanUsage extends OrganizationPlanOverview {
  readonly usage: { readonly activeCompetitions: number; readonly staffMembers: number };
}

/**
 * The plan page needs counts that billing does not own. Each context counts its own
 * resources with the same rules its limit enforcement uses.
 */
export class OrganizationPlanUsageQuery {
  constructor(
    private readonly deps: {
      readonly plan: GetOrganizationPlanUseCase;
      /** Counts with `ACTIVE_COMPETITION_STATUSES`, the statuses the plan limit counts. */
      readonly activeCompetitions: {
        countActive(organizationId: OrganizationId): Promise<number>;
      };
      readonly staffSeatHolders: Pick<StaffSeatHoldersPort, "listHolders">;
    },
  ) {}

  async execute(input: {
    readonly actorId: ActorId;
    readonly organizationId: OrganizationId;
  }): Promise<Result<OrganizationPlanUsage, BillingForbidden>> {
    const overview = await this.deps.plan.execute(input);
    if (!overview.isOk()) return overview;
    const [activeCompetitions, staffSeatHolders] = await Promise.all([
      this.deps.activeCompetitions.countActive(input.organizationId),
      this.deps.staffSeatHolders.listHolders(input.organizationId),
    ]);
    return ok({
      ...overview.value,
      usage: { activeCompetitions, staffMembers: staffSeatHolders.size },
    });
  }
}
