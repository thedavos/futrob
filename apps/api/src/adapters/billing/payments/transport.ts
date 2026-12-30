import { parseNotice } from "./notices.ts";
import { createHmac, timingSafeEqual } from "node:crypto";
import { PaymentProviderUnavailable, CheckoutDeclined, type PaymentOrder } from "@futrob/billing";
import { z } from "zod";

/** Refused before processing: bad credentials, missing permission or rate limit. */
const UNPROCESSED_STATUSES = [401, 403, 429];

export function unavailable(): never {
  throw new PaymentProviderUnavailable({
    code: "billing.payment_provider_unavailable",
    message: "Unable to verify the payment",
  });
}
export function url(value: string) {
  const parsed = new URL(value);
  return parsed.protocol === "https:" ? value : unavailable();
}
export function planUrl(origin: string, o: PaymentOrder) {
  if (o.subject.type === "actor") return new URL("/player/statistics?plus=manage", origin).href;
  return new URL("/orgs/" + encodeURIComponent(o.subject.organizationId) + "/settings/plan", origin)
    .href;
}
export function transport(
  fetcher: typeof fetch,
  origin: string,
  key: string,
  extraHeaders: Readonly<Record<string, string>> = {},
) {
  return async (
    path: string,
    body?:
      | URLSearchParams
      | Record<
          string,
          string | boolean | string[] | { order: string } | { price_id: string; quantity: number }[]
        >,
    options: { method?: string; idempotency?: string; beforeCharge?: boolean } = {},
  ) => {
    const form = body instanceof URLSearchParams;
    const headers = new Headers({
      ...extraHeaders,
      Authorization: "Bearer " + key,
      "Content-Type": form ? "application/x-www-form-urlencoded" : "application/json",
    });
    if (options.idempotency) headers.set("Idempotency-Key", options.idempotency);
    const response = await fetcher(origin + path, {
      method: options.method ?? (body ? "POST" : "GET"),
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers,
      body: form ? body.toString() : body ? JSON.stringify(body) : undefined,
    }).catch(unavailable);
    if (!response.ok) {
      const rejected = UNPROCESSED_STATUSES.includes(response.status);
      if ([400, 402, 422].includes(response.status) || (options.beforeCharge && !rejected))
        throw new CheckoutDeclined({
          code: "billing.checkout_declined",
          message: "Checkout declined",
        });
      throw new PaymentProviderUnavailable({
        code: "billing.payment_provider_unavailable",
        message: "Payment provider answered " + response.status,
        rejected,
      });
    }
    const data: unknown = await response.json().catch(unavailable);
    return data;
  };
}
export const epoch = z
  .number()
  .positive()
  .transform((n) => new Date(n < 1e12 ? n * 1000 : n));
export const remoteId = z.string().regex(/^[a-zA-Z0-9_-]+$/);
export function signedNotification(kind: "stripe" | "paddle", secret: string) {
  return (body: string, signature: string, now: Date) => {
    const stripe = kind === "stripe";
    const parts = signature.split(stripe ? "," : ";").map((part) => part.trim().split("="));
    const timestamp = parts.find(([key]) => key === (stripe ? "t" : "ts"))?.[1];
    if (
      !timestamp ||
      !/^\d+$/.test(timestamp) ||
      Math.abs(now.getTime() / 1000 - Number(timestamp)) > 300
    )
      return null;
    const mac = createHmac("sha256", secret)
      .update(timestamp + (stripe ? "." : ":") + body)
      .digest();
    if (
      !parts.some(
        ([key, value]) =>
          key === (stripe ? "v1" : "h1") &&
          value &&
          /^[\da-f]{64}$/i.test(value) &&
          timingSafeEqual(mac, Buffer.from(value, "hex")),
      )
    )
      return null;
    const payload: unknown = JSON.parse(body);
    const notice = parseNotice(kind, body);
    if (notice) return { event: notice.eventId, order: "", notice };
    const metadata = z.object({ order: z.string().optional() }).nullish();
    if (stripe) {
      const details = z.object({ metadata }).nullish();
      const event = z
        .object({
          id: z.string(),
          data: z.object({
            object: z.object({
              metadata,
              subscription_details: details,
              parent: z.object({ subscription_details: details }).nullish(),
            }),
          }),
        })
        .parse(payload);
      const resource = event.data.object;
      return {
        event: event.id,
        order:
          resource.metadata?.order ??
          resource.parent?.subscription_details?.metadata?.order ??
          resource.subscription_details?.metadata?.order ??
          "",
      };
    }
    const event = z
      .object({ event_id: z.string(), data: z.object({ custom_data: metadata }) })
      .parse(payload);
    return { event: event.event_id, order: event.data.custom_data?.order ?? "" };
  };
}
