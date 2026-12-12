import type { Processor } from "../ports/payment-provider.port.ts";
export function disputeReview(input: {
  provider: Processor;
  status: string;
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
      : input.linked && input.used
        ? "defend"
        : "review";
  const canSubmit = !!(
    input.provider === "stripe" &&
    input.status === "open" &&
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
