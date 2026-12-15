import type { ActorId } from "@futrob/shared-kernel";
import type { Processor } from "./payment-provider.port.ts";

export interface DisputeKey {
  provider: Processor;
  externalId: string;
}

type CaseState = "open" | "review" | "won" | "lost" | "closed";
interface DisputeDetails extends DisputeKey {
  amount: number;
  currency: string;
  reason: string;
}
export interface DisputeEntry extends DisputeDetails {
  status: CaseState | "refund";
  reference: string;
  deadline?: string;
}
export interface DisputeSummary extends DisputeDetails {
  status: CaseState;
  reference: string | null;
  deadline: string | null;
  submitted: boolean;
  recorded: string;
}
export interface DisputeSnapshot extends DisputeSummary {
  charge: string | null;
  providerStatus: string | null;
}
export interface DisputeEvidence {
  item: DisputeSnapshot;
  text: string;
  digest: string;
  signed: boolean;
  linked: boolean;
  used: boolean;
  refunded: boolean;
}
export interface DisputeRegister {
  list(offset: number): Promise<{ cases: DisputeSummary[]; more: boolean }>;
  find(key: DisputeKey): Promise<DisputeSnapshot>;
  record(actor: ActorId, input: DisputeEntry, now: Date): Promise<void>;
  log(
    key: DisputeKey,
    actor: ActorId,
    kind: "note" | "report" | "pdf" | "submission_requested" | "submitted",
    detail: string,
  ): Promise<void>;
  report(key: DisputeKey): Promise<DisputeEvidence>;
}
