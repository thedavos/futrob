import type { ActorId } from "@futrob/shared-kernel";

export const CHECKOUT_VERSION = "2026-12-18";
export const CHECKOUT_CONSENT = {
  es: "Acepto los términos de servicio, la política de privacidad y la política de reembolsos de Futrob. Autorizo el cobro mensual del plan elegido al precio indicado hasta que cancele en Mis estadísticas (Player Plus) o Plan y uso (Pro y Liga).",
  en: "I accept Futrob’s terms of service, privacy policy and refund policy. I authorize monthly charges for the selected plan at the displayed price until I cancel in My statistics (Player Plus) or Plan & usage (Pro and League).",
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
