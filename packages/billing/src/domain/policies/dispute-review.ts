import type { Processor } from "../ports/payment-provider.port.ts";
export const STRIPE_RESPONSE_STATUS = "needs_response";
export function disputeReview(input: {
  provider: Processor;
  status: string;
  providerStatus: string | null;
  submitted: boolean;
  deadline: Date | null;
  now: Date;
  linked: boolean;
  signed: boolean;
  used: boolean;
  refunded: boolean;
  charge: string | null;
}) {
  const closed = ["won", "lost", "closed"].includes(input.status);
  const recommendation = closed
    ? "resolved"
    : input.refunded
      ? "refunded"
      : input.providerStatus !== "warning_needs_response" && input.linked && input.used
        ? "defend"
        : "review";
  const canSubmit = !!(
    input.provider === "stripe" &&
    input.status === "open" &&
    input.providerStatus === STRIPE_RESPONSE_STATUS &&
    input.signed &&
    input.charge &&
    input.deadline &&
    input.deadline > input.now &&
    !input.submitted &&
    input.linked &&
    !input.refunded
  );
  return { recommendation, canSubmit } as const;
}
