import type { ActorId } from "@futrob/shared-kernel";

export const CHECKOUT_VERSION = "2026-12-12";
export const CHECKOUT_CONSENT = {
  es: "Acepto los términos, la política de privacidad y la de reembolsos. Autorizo el cobro mensual del plan elegido al precio indicado hasta que cancele en Plan y uso.",
  en: "I accept the terms, privacy and refund policies. I authorize monthly charges for the selected plan at the displayed price until I cancel in Plan & usage.",
} as const;
export interface PurchaseConsent {
  actorId: ActorId;
  acceptedAt: Date;
  locale: "es" | "en";
  clientIp?: string;
  userAgent?: string;
}
export interface PaymentNotice {
  provider: "stripe" | "paddle" | "culqi";
  eventId: string;
  externalId: string;
  kind: "dispute" | "refund";
  reference?: string;
  intent?: string;
  charge?: string;
  amount: number;
  currency: string;
  reason: string;
  deadline?: Date;
  occurred: Date;
  status: string;
  providerStatus?: string;
}
