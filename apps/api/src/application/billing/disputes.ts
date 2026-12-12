import type { DisputeCommand, DisputeResult, DisputeRow } from "@futrob/api-contracts";
import {
  BILLING_PERMISSION,
  BillingForbidden,
  InvalidSubscription,
  type PaymentSettings,
} from "@futrob/billing";
import type { ActorId, AuthorizationPort, ClockPort } from "@futrob/shared-kernel";

type Key = Pick<DisputeRow, "provider" | "externalId">;
interface CaseRegister {
  list(offset: number): Promise<Extract<DisputeResult, { kind: "list" }>>;
  find(key: Key): Promise<DisputeRow & { charge_id: string | null }>;
  log(key: Key, actor: ActorId, kind: string, detail: string): Promise<void>;
  record(
    actor: ActorId,
    input: Extract<DisputeCommand, { action: "record" }>,
    now: Date,
  ): Promise<void>;
  report(key: Key, now: Date): Promise<Extract<DisputeResult, { kind: "report" }>>;
}

export class ManageDisputes {
  constructor(
    private readonly deps: {
      authorization: AuthorizationPort;
      clock: ClockPort;
      settings?: PaymentSettings;
      cases: CaseRegister;
      evidencePdf: (text: string, digest: string) => Promise<string>;
    },
  ) {}
  async execute(actor: ActorId, command: DisputeCommand): Promise<DisputeResult> {
    const { authorization, cases, settings, clock } = this.deps;
    const permission = BILLING_PERMISSION.plansAssign;
    if (!(await authorization.decide({ actorId: actor, permission, scope: {} })).allowed)
      throw new BillingForbidden({
        code: "billing.forbidden",
        message: "Platform superuser required",
        permission,
      });
    if (command.action === "list") return cases.list(command.offset);
    if (command.action === "record") await cases.record(actor, command, clock.now());
    else if (command.action === "note") await cases.log(command, actor, "note", command.detail);
    else {
      const report = await cases.report(command, clock.now());
      if (command.action === "submit") {
        const gateway = settings?.providers[command.provider];
        const current = await cases.find(command);
        if (
          !command.approved ||
          !report.canSubmit ||
          report.digest !== command.digest ||
          !gateway?.submitEvidence ||
          !current.charge_id ||
          current.submitted ||
          current.status !== "open"
        )
          throw new InvalidSubscription({
            code: "billing.invalid_subscription",
            message: "Review current evidence before submission",
          });
        await cases.log(
          command,
          actor,
          "submission_requested",
          JSON.stringify({ digest: report.digest, text: report.text }),
        );
        await gateway.submitEvidence(command.externalId, current.charge_id, report.text, current);
        await cases.log(command, actor, "submitted", report.digest);
      } else {
        await cases.log(command, actor, command.action, report.digest);
        if (command.action === "pdf")
          return { kind: "pdf", base64: await this.deps.evidencePdf(report.text, report.digest) };
        return {
          ...report,
          canSubmit: report.canSubmit && !!settings?.providers[command.provider]?.submitEvidence,
        };
      }
    }
    return { kind: "saved" };
  }
}
