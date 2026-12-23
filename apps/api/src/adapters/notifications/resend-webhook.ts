import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

const SVIX_TOLERANCE_SECONDS = 300;
const WHSEC_PREFIX = "whsec_";

export interface SvixHeaders {
  readonly id: string | undefined;
  readonly timestamp: string | undefined;
  readonly signature: string | undefined;
}

const recipientsFieldSchema = z
  .union([z.array(z.string()), z.string().transform((email) => [email])])
  .optional()
  .default([]);

const resendWebhookPayloadSchema = z.object({
  type: z.string().min(1),
  created_at: z.string().optional(),
  data: z
    .object({
      email_id: z.string().optional(),
      to: recipientsFieldSchema,
      bounce: z
        .object({
          type: z.string().optional(),
          subType: z.string().optional(),
          message: z.string().optional(),
        })
        .optional(),
    })
    .optional(),
});

export interface ParsedResendWebhookEvent {
  readonly eventId: string;
  readonly eventType: string;
  readonly recipients: readonly string[];
  readonly bounceType: string | null;
  readonly providerMessageId: string | null;
}

function decodeWebhookSecret(secret: string): Buffer | null {
  const trimmed = secret.trim();
  if (!trimmed) return null;
  const encoded = trimmed.startsWith(WHSEC_PREFIX) ? trimmed.slice(WHSEC_PREFIX.length) : trimmed;
  if (!encoded) return null;
  const key = Buffer.from(encoded, "base64");
  return key.length > 0 ? key : null;
}

/**
 * Verifies the Svix/Resend HMAC-SHA256 signature over the exact unparsed raw body.
 * Signed content: `${svix-id}.${svix-timestamp}.${rawBody}`.
 */
export function verifyResendWebhookSignature(input: {
  readonly rawBody: string;
  readonly headers: SvixHeaders;
  readonly secret: string;
  readonly now: Date;
}): boolean {
  const { id, timestamp, signature } = input.headers;
  if (!id || !timestamp || !signature) return false;
  if (!/^\d+$/.test(timestamp)) return false;

  const timestampSeconds = Number(timestamp);
  const nowSeconds = input.now.getTime() / 1000;
  if (
    !Number.isFinite(timestampSeconds) ||
    Math.abs(nowSeconds - timestampSeconds) > SVIX_TOLERANCE_SECONDS
  ) {
    return false;
  }

  const secretKey = decodeWebhookSecret(input.secret);
  if (!secretKey) return false;

  const expected = createHmac("sha256", secretKey)
    .update(`${id}.${timestamp}.${input.rawBody}`)
    .digest();

  for (const part of signature.trim().split(/\s+/)) {
    const comma = part.indexOf(",");
    if (comma <= 0) continue;
    const version = part.slice(0, comma);
    const encodedSig = part.slice(comma + 1);
    if (version !== "v1" || !encodedSig) continue;
    const candidate = Buffer.from(encodedSig, "base64");
    if (candidate.length === expected.length && timingSafeEqual(expected, candidate)) {
      return true;
    }
  }
  return false;
}

/** Parses a Resend webhook JSON body after its signature was verified on the raw bytes. */
export function parseResendWebhookPayload(
  rawBody: string,
  eventId: string,
): ParsedResendWebhookEvent | null {
  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return null;
  }
  const parsed = resendWebhookPayloadSchema.safeParse(json);
  if (!parsed.success) return null;

  return {
    eventId,
    eventType: parsed.data.type,
    recipients: parsed.data.data?.to ?? [],
    bounceType: parsed.data.data?.bounce?.type ?? null,
    providerMessageId: parsed.data.data?.email_id ?? null,
  };
}
