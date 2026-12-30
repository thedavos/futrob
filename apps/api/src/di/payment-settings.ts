import { MS_PER_DAY } from "@futrob/shared-kernel";
import { verifiedActorEmail } from "@/adapters/identity/actor-contact.reader.ts";
import type { Pool } from "pg";
import type { EmailSettings } from "./notifications.module.ts";
import {
  purgeOldEvidence,
  observeBillingMail,
  dispatchBillingMail,
} from "@/adapters/billing/payments/communications.ts";
import { ResendEmailSender } from "@/adapters/notifications/resend-email-sender.ts";
import type { PaymentProviderPort, PaymentSettings, Processor } from "@futrob/billing";
import { z } from "zod";
import { stripe } from "@/adapters/billing/payments/stripe.ts";
import { paddle } from "@/adapters/billing/payments/paddle.ts";
import { culqi } from "@/adapters/billing/payments/culqi.ts";

let lastPurge = 0;
export async function runBillingMaintenance(pool: Pool, sender: EmailSettings["sender"]) {
  if (Date.now() - lastPurge > MS_PER_DAY) {
    await purgeOldEvidence(pool);
    lastPurge = Date.now();
  }
  if (sender && sender !== "memory")
    await dispatchBillingMail(pool, sender, (actor) => verifiedActorEmail(pool, actor));
  if (sender instanceof ResendEmailSender && process.env.BILLING_TRACK_DELIVERY === "true")
    await observeBillingMail(pool, (id) => sender.lastEvent(id));
}

const processor = z.enum(["stripe", "paddle", "culqi"]);
export function paymentSettings(
  env: NodeJS.ProcessEnv,
  web: string,
  fetcher: typeof fetch,
): PaymentSettings | undefined {
  if (!env.BILLING_ROUTES) return undefined;
  const routes = z
    .record(z.string().regex(/^([A-Z]{2}|\*)$/), processor)
    .parse(JSON.parse(env.BILLING_ROUTES));
  const mode = z.enum(["test", "live"]).parse(env.BILLING_MODE);
  if (mode === "live" && new URL(web).protocol !== "https:")
    throw new Error("Live billing requires HTTPS");
  const required = (name: string, prefix = "") => {
    const value = env[name]?.trim();
    if (!value || !value.startsWith(prefix))
      throw new Error("Missing or invalid billing setting " + name);
    return value;
  };
  const providers: PaymentSettings["providers"] = {};
  // Keep previous processors enabled for renewals even if they no longer accept new sales.
  const enabled = new Set<Processor>(Object.values(routes));
  for (const old of env.BILLING_LEGACY_PROVIDERS?.split(",") ?? [])
    enabled.add(processor.parse(old.trim()));
  for (const key of enabled) {
    const prefix = key.toUpperCase();
    const plus = env[prefix + "_PRICE_PLAYER_PLUS_MONTHLY"]?.trim();
    const prices: PaymentProviderPort["prices"] = {
      pro: required(prefix + "_PRICE_PRO_MONTHLY"),
      league: required(prefix + "_PRICE_LEAGUE_MONTHLY"),
    };
    if (plus) prices.player_premium = plus;
    if (
      new Set(Object.values(prices)).size !== Object.keys(prices).length ||
      Object.values(prices).some((p) => !/^[-\w]+$/.test(p))
    )
      throw new Error("Invalid monthly prices for " + key);
    if (key === "stripe")
      providers.stripe = stripe(
        fetcher,
        web,
        prices,
        required("STRIPE_SECRET_KEY", "sk_" + mode + "_"),
        required("STRIPE_WEBHOOK_SECRET", "whsec_"),
      );
    if (key === "paddle")
      providers.paddle = paddle(
        fetcher,
        prices,
        required("PADDLE_API_KEY", mode === "test" ? "pdl_sdbx_" : "pdl_live_"),
        required("PADDLE_WEBHOOK_SECRET"),
        mode === "test",
        required("PADDLE_CLIENT_TOKEN", mode === "test" ? "test_" : "live_"),
      );
    if (key === "culqi")
      providers.culqi = culqi(
        fetcher,
        prices,
        required("CULQI_SECRET_KEY", "sk_" + mode + "_"),
        required("CULQI_PUBLIC_KEY", "pk_" + mode + "_"),
      );
  }
  return { routes, providers };
}

export { revenueCatFromEnv } from "@/adapters/billing/revenuecat.ts";
