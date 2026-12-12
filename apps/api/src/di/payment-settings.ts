import type { PaymentSettings, Processor } from "@futrob/billing";
import { z } from "zod";
import { stripe } from "@/adapters/billing/payments/stripe.ts";
import { paddle } from "@/adapters/billing/payments/paddle.ts";
import { culqi } from "@/adapters/billing/payments/culqi.ts";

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
    const prices = {
      pro: required(prefix + "_PRICE_PRO_MONTHLY"),
      league: required(prefix + "_PRICE_LEAGUE_MONTHLY"),
    };
    if (prices.pro === prices.league || Object.values(prices).some((p) => !/^[-\w]+$/.test(p)))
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
