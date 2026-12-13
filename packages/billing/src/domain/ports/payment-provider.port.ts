import type { PaymentNotice, PurchaseConsent } from "../policies/checkout-consent.ts";
import type { OrganizationId } from "@futrob/shared-kernel";

export type Processor = "stripe" | "paddle" | "culqi";
export type PaidPlan = "pro" | "league";
export interface PaymentOrder {
  id: string;
  organizationId: OrganizationId;
  country: string;
  provider: Processor;
  plan: PaidPlan;
  price: string;
  phase: "creating" | "pending" | "active" | "past_due" | "closed";
  checkout: string | null;
  url: string | null;
  customer: string | null;
  subscription: string | null;
  paidUntil: Date | null;
  ending: boolean;
}
export interface CardRegistration {
  token: string;
  accepted: true;
  email: string;
  first_name: string;
  last_name: string;
  address: string;
  address_city: string;
  phone_number: string;
}
export interface Receipt {
  reference: string;
  amount: number;
  currency: string;
  paidAt: Date;
  settledByCredit?: boolean;
  intent?: string;
  charge?: string;
  authentication?: string;
}
export interface PaymentSnapshot {
  phase: "pending" | "active" | "past_due" | "closed";
  subscription?: string;
  customer?: string;
  price?: string;
  paidUntil?: Date;
  ending?: boolean;
  receipt?: Receipt;
}
export interface PaymentProviderPort {
  readonly key: Processor;
  readonly prices: Record<PaidPlan, string>;
  readonly publicKey?: string;
  createCheckoutSession(
    order: PaymentOrder,
    card?: CardRegistration,
  ): Promise<Pick<PaymentOrder, "checkout" | "url" | "subscription" | "customer">>;
  inspect(order: PaymentOrder): Promise<PaymentSnapshot>;
  createCustomerPortalSession?(order: PaymentOrder): Promise<string>;
  cancel?(order: PaymentOrder): Promise<void>;
  submitEvidence?(
    id: string,
    charge: string,
    summary: string,
    expected: { amount: number; currency: string; reason: string },
  ): Promise<void>;
  notification?(
    body: string,
    signature: string,
    now: Date,
  ): { event: string; order: string; notice?: PaymentNotice } | null;
}

export interface PaymentStore {
  verifiedEmail(actor: PurchaseConsent["actorId"]): Promise<string | undefined>;
  current(id: OrganizationId): Promise<PaymentOrder | null>;
  reserve(order: PaymentOrder, consent: PurchaseConsent): Promise<void>;
  save(order: PaymentOrder, receipt?: Receipt): Promise<void>;
  receipts(id: OrganizationId): Promise<Receipt[]>;
  notify(provider: Processor, event: string, order: string, notice?: PaymentNotice): Promise<void>;
  due(): Promise<OrganizationId[]>;
}
