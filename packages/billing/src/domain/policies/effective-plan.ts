import { addDays } from "@futrob/shared-kernel";
import type { Subscription } from "../entities/subscription.ts";

export function subscriptionGrantsPlan(subscription: Subscription, now: Date): boolean {
  // Cap automated access even during an outage. Manual grants have no provider period.
  if (
    "paidUntil" in subscription &&
    subscription.paidUntil &&
    now >= addDays(subscription.paidUntil, 7)
  )
    return false;
  switch (subscription.state.status) {
    case "active":
    case "past_due":
      return true;
    case "trialing":
      // Historical personal trials remain readable for audit only.
      return (
        subscription.subject.type === "organization" &&
        subscription.state.trialEndsAt.getTime() > now.getTime()
      );
    case "canceled":
      return false;
  }
}
