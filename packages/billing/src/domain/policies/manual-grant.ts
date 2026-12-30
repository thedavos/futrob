import type { OrganizationSubscription } from "../entities/subscription.ts";
import { ORGANIZATION_PLAN_KEYS, type OrganizationPlanKey } from "../value-objects/plan-key.ts";

/**
 * Whether a plan assigned by hand already includes `planKey`, so paying for it would charge for
 * nothing or downgrade the organization. A trial or an unpaid grant can still be bought.
 */
export function manualGrantIncludes(
  subscription: OrganizationSubscription,
  planKey: OrganizationPlanKey,
): boolean {
  if (subscription.paidUntil || subscription.state.status !== "active") return false;
  return (
    ORGANIZATION_PLAN_KEYS.indexOf(subscription.planKey) >= ORGANIZATION_PLAN_KEYS.indexOf(planKey)
  );
}
