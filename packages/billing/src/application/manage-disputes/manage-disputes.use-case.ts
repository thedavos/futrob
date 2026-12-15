import type { ActorId, AuthorizationPort, ClockPort } from "@futrob/shared-kernel";
import { BillingForbidden, InvalidSubscription } from "../../domain/errors/billing.errors.ts";
import { BILLING_PERMISSION } from "../../domain/policies/billing-permissions.ts";
import { disputeReview, STRIPE_RESPONSE_STATUS } from "../../domain/policies/dispute-review.ts";
import type {
  DisputeEntry,
  DisputeKey,
  DisputeRegister,
  DisputeSummary,
} from "../../domain/ports/dispute-register.port.ts";
import type { PaymentSettings } from "../payments/payments.use-case.ts";

export type ManageDisputesInput =
  | { action: "list"; offset: number }
  | (DisputeEntry & { action: "record" })
  | (DisputeKey & { action: "note"; detail: string })
  | (DisputeKey & { action: "report" | "pdf" })
  | (DisputeKey & { action: "submit"; approved: true; digest: string });

export type ManageDisputesResult =
  | { kind: "list"; cases: DisputeSummary[]; more: boolean }
  | ({ kind: "report"; text: string; digest: string } & ReturnType<typeof disputeReview>)
  | { kind: "pdf"; base64: string }
  | { kind: "saved" };

export class ManageDisputes {
  constructor(
    private readonly deps: {
      authorization: AuthorizationPort;
      clock: ClockPort;
      settings?: PaymentSettings;
      cases: DisputeRegister;
      evidencePdf: (text: string, digest: string) => Promise<string>;
    },
  ) {}
  async execute(actor: ActorId, command: ManageDisputesInput): Promise<ManageDisputesResult> {
    const { authorization, cases, settings, clock } = this.deps;
    const permission = BILLING_PERMISSION.plansAssign;
    if (!(await authorization.decide({ actorId: actor, permission, scope: {} })).allowed)
      throw new BillingForbidden({
        code: "billing.forbidden",
        message: "Platform superuser required",
        permission,
      });
    if (command.action === "list") return { kind: "list", ...(await cases.list(command.offset)) };
    if (command.action === "record") await cases.record(actor, command, clock.now());
    else if (command.action === "note") await cases.log(command, actor, "note", command.detail);
    else {
      const { item, text, digest, signed, linked, used, refunded } = await cases.report(command);
      const gateway = settings?.providers[command.provider];
      const decision = disputeReview({
        provider: command.provider,
        status: item.status,
        providerStatus: item.providerStatus,
        now: clock.now(),
        deadline: item.deadline ? new Date(item.deadline) : null,
        charge: item.charge,
        submitted: item.submitted,
        signed,
        linked,
        used,
        refunded,
      });
      const canSubmit = decision.canSubmit && text.length <= 19000 && !!gateway?.submitEvidence;
      if (command.action === "submit") {
        const current = await cases.find(command);
        if (
          !command.approved ||
          !canSubmit ||
          digest !== command.digest ||
          !gateway?.submitEvidence ||
          !current.charge ||
          current.charge !== item.charge ||
          current.providerStatus !== STRIPE_RESPONSE_STATUS ||
          current.amount !== item.amount ||
          current.currency !== item.currency ||
          current.reason !== item.reason ||
          current.deadline !== item.deadline ||
          current.submitted ||
          current.status !== "open"
        )
          throw new InvalidSubscription({
            code: "billing.invalid_subscription",
            message: "Review current evidence before submission",
          });
        await cases.log(command, actor, "submission_requested", JSON.stringify({ digest, text }));
        await gateway.submitEvidence(command.externalId, current.charge, text, current);
        await cases.log(command, actor, "submitted", digest);
      } else {
        await cases.log(command, actor, command.action, digest);
        if (command.action === "pdf")
          return { kind: "pdf", base64: await this.deps.evidencePdf(text, digest) };
        return {
          kind: "report",
          text,
          digest,
          canSubmit,
          recommendation: decision.recommendation,
        };
      }
    }
    return { kind: "saved" };
  }
}
