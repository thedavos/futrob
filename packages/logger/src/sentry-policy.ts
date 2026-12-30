/**
 * SDK-agnostic Sentry policy for every Futrob runtime.
 * Apps wrap their platform SDK around this. Domain code never imports it.
 */

import { z } from "zod";
import type { LogFields } from "./types.ts";

export const FUTROB_SENTRY_SERVICES = ["web", "auth", "api", "mobile"] as const;
export type FutrobSentryService = (typeof FUTROB_SENTRY_SERVICES)[number];

/** Share of requests traced when a service does not set its own rate. */
export const SENTRY_TRACES_SAMPLE_RATE = 0.1;

/**
 * v10 `sendDefaultPii: false` baseline. v11 `dataCollection` collects more
 * unless this is set (docs.sentry.io migration v10-to-v11).
 */
const SENTRY_IP_DENYLIST = ["forwarded", "-ip", "remote-", "via", "-user"] as const;

export const sentryV10DataCollection = {
  userInfo: false,
  cookies: false,
  httpHeaders: {
    request: { deny: [...SENTRY_IP_DENYLIST, "referer"] },
    response: { deny: [...SENTRY_IP_DENYLIST] },
  },
  httpBodies: [],
  urlQueryParams: { deny: [...SENTRY_IP_DENYLIST, "invitation"] },
  genAI: { inputs: false, outputs: false },
  databaseQueryData: false,
  graphQL: { document: false, variables: false },
  queues: false,
};

const REQUEST_ID_HEADER_NAMES = ["x-request-id", "X-Request-ID"] as const;
const REQUEST_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const SENSITIVE_HEADER_NAMES = new Set([
  "authorization",
  "cookie",
  "set-cookie",
  "proxy-authorization",
  "x-api-key",
  "x-csrf-token",
  "x-futrob-actor-id",
]);

const EMAIL_PATTERN = /[^\s@"'<>(),;:]+@[^\s@"'<>(),;:]+\.[a-z]{2,}/gi;
const SENSITIVE_KEY =
  /token|invitation|authorization|bearer|secret|password|cookie|email|credential/i;

/**
 * Codes set by drivers and the platform, never by a refusal: Postgres SQLSTATE (`42P01`), Node
 * system errors (`ECONNREFUSED`), and Node, undici and TLS failures (`ERR_…`, `CERT_…`).
 */
const INFRASTRUCTURE_CODE =
  /^((?=.*\d)[0-9A-Z]{5}|E[A-Z0-9]+|(EAI|ERR|UND_ERR|HPE)_.+|.*_?CERT(_.+)?|UNABLE_TO_(DECODE|DECRYPT|GET|VERIFY)_.+|INVALID_CA)$/;
const expectedFailureSchema = z.object({
  code: z
    .string()
    .min(1)
    .refine((code) => !INFRASTRUCTURE_CODE.test(code)),
});
const extraValueSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const extraSchema = z.record(z.string(), extraValueSchema);
const headerMapSchema = z.record(z.string(), z.string());
const headerTuplesSchema = z.array(z.tuple([z.string(), z.string()]));
const headersSchema = z.union([headerMapSchema, headerTuplesSchema]);
const requestSchema = z
  .object({
    method: z.string().optional(),
    url: z.string().optional(),
    headers: headersSchema.optional(),
  })
  .passthrough();
const userSchema = z
  .object({
    id: z.union([z.string(), z.number()]).optional(),
  })
  .passthrough()
  .nullable();
const breadcrumbSchema = z
  .object({
    data: extraSchema.optional(),
    message: z.string().optional(),
    category: z.string().optional(),
  })
  .passthrough();
const textSchema = z.string();
const attributesSchema = z.record(z.string(), z.unknown());
const spanSchema = z
  .object({ description: z.string().optional(), data: attributesSchema.optional() })
  .passthrough();
const contextsSchema = z
  .object({
    trace: z.object({ data: attributesSchema.optional() }).passthrough().optional(),
  })
  .passthrough();
const transactionBagSchema = z
  .object({
    spans: z.array(spanSchema).optional().catch(undefined),
    contexts: contextsSchema.optional().catch(undefined),
  })
  .passthrough();
const exceptionValueSchema = z.object({ value: z.string().optional() }).passthrough();
const exceptionSchema = z.object({ values: z.array(exceptionValueSchema) }).passthrough();
const eventBagSchema = z
  .object({
    extra: extraSchema.optional().catch(undefined),
    breadcrumbs: z.array(breadcrumbSchema).optional().catch(undefined),
    exception: exceptionSchema.optional().catch(undefined),
  })
  .passthrough();

export interface SentryInitConfig {
  readonly dsn: string;
  readonly environment: string;
  readonly service: FutrobSentryService;
  readonly tracesSampleRate: number;
  readonly release?: string;
}

export interface SentryInitInput {
  readonly dsn?: string | undefined;
  readonly nodeEnv?: string | undefined;
  readonly environment?: string | undefined;
  readonly service: FutrobSentryService;
  /** Raw `SENTRY_TRACES_SAMPLE_RATE` (0..1); absent or invalid keeps the default. */
  readonly tracesSampleRate?: string | undefined;
  readonly release?: string | undefined;
}

export interface SentryHintLike {
  readonly originalException?: unknown;
}

/** Matches `@sentry/core` Primitive so platform ErrorEvent is assignable. */
export type SentryPrimitive = number | string | boolean | bigint | symbol | null | undefined;

type HeaderMap = Readonly<Record<string, string>>;

export interface SentryRequestLike {
  readonly method?: string;
  readonly url?: string;
  readonly headers?: HeaderMap | ReadonlyArray<readonly [string, string]>;
}

export interface SentryUserLike {
  readonly id?: string | number | null;
  readonly email?: string | null;
  readonly ip_address?: string | null;
  readonly username?: string | null;
  readonly name?: string | null;
}

export interface SentryEventLike {
  request?: SentryRequestLike;
  user?: SentryUserLike | null;
  extra?: object;
  breadcrumbs?: readonly object[];
  exception?: object;
  tags?: Record<string, SentryPrimitive>;
}

/** Transaction envelopes carry the request URL in the name, spans and trace context. */
export interface SentryTransactionLike extends SentryEventLike {
  transaction?: string;
  spans?: readonly object[];
  contexts?: object;
}

function parseTracesSampleRate(raw: string | undefined): number {
  const rate = Number(raw?.trim() || Number.NaN);
  return rate >= 0 && rate <= 1 ? rate : SENTRY_TRACES_SAMPLE_RATE;
}

export function buildSentryInitConfig(input: SentryInitInput): SentryInitConfig | undefined {
  const dsn = input.dsn?.trim();
  if (!dsn || input.nodeEnv !== "production") return undefined;
  const release = input.release?.trim() || undefined;
  const base: SentryInitConfig = {
    dsn,
    environment: input.environment?.trim() || "production",
    service: input.service,
    tracesSampleRate: parseTracesSampleRate(input.tracesSampleRate),
  };
  return release ? { ...base, release } : base;
}

/**
 * Expected failures carry a stable wire `code` (TaggedError and auth codes). Driver and network
 * errors carry a `code` too, but they are defects to report.
 */
export function isExpectedFailure(cause: unknown): boolean {
  return expectedFailureSchema.safeParse(cause).success;
}

export function sentryServiceTags(config: SentryInitConfig) {
  return {
    service: config.service,
    environment: config.environment,
  };
}

export function filterAndScrubSentryEvent<T extends SentryEventLike>(
  event: T,
  hint?: SentryHintLike,
): T | null {
  if (isExpectedFailure(hint?.originalException)) return null;
  return scrubSentryEvent(event);
}

export interface SentrySdkOptions {
  readonly dsn: string;
  readonly environment: string;
  readonly release?: string;
  readonly tracesSampleRate: number;
  readonly dataCollection: typeof sentryV10DataCollection;
  readonly traceLifecycle: "static";
  readonly initialScope: { readonly tags: ReturnType<typeof sentryServiceTags> };
}

/** Shared SDK options. Apps pass this to `Sentry.init` / `withSentry` and attach `beforeSend`. */
export function sentrySdkOptions(input: SentryInitInput): SentrySdkOptions | undefined {
  const config = buildSentryInitConfig(input);
  if (!config) return undefined;
  const base: SentrySdkOptions = {
    dsn: config.dsn,
    environment: config.environment,
    tracesSampleRate: config.tracesSampleRate,
    dataCollection: sentryV10DataCollection,
    // v11 streams spans by default and skips beforeSendTransaction; keep
    // transaction mode so invite-token scrubbing still runs.
    traceLifecycle: "static",
    initialScope: { tags: sentryServiceTags(config) },
  };
  return config.release ? { ...base, release: config.release } : base;
}

export function applySentryEventPolicy<T extends SentryEventLike>(
  event: T,
  hint?: SentryHintLike,
): T | null {
  const scrubbed = filterAndScrubSentryEvent(event, hint);
  if (!scrubbed) return null;
  return withRequestIdTag(scrubbed, requestIdFromSentryEvent(scrubbed));
}

/**
 * `beforeSend` never sees transactions. Use this for `beforeSendTransaction`
 * so invite tokens in route names and span URL attributes are filtered too.
 */
export function applySentryTransactionPolicy<T extends SentryTransactionLike>(event: T): T {
  const scrubbed = scrubSentryEvent(event);
  const bag = transactionBagSchema.safeParse(event);
  const spans = bag.success ? bag.data.spans?.map(scrubSpan) : undefined;
  const contexts = bag.success ? scrubContexts(bag.data.contexts) : undefined;
  return {
    ...scrubbed,
    transaction: scrubUrl(event.transaction),
    spans,
    contexts,
  };
}

export function requestIdFromSentryEvent(event: SentryEventLike): string | undefined {
  const headers = headersFromRequest(event.request);
  if (!headers) return undefined;
  for (const name of REQUEST_ID_HEADER_NAMES) {
    const value = headers[name] ?? headers[name.toLowerCase()];
    if (value && REQUEST_ID_PATTERN.test(value)) return value;
  }
  return undefined;
}

export function withRequestIdTag<T extends SentryEventLike>(
  event: T,
  requestId: string | undefined,
): T {
  if (!requestId) return event;
  return {
    ...event,
    tags: { ...event.tags, request_id: requestId },
  };
}

export function scrubSentryEvent<T extends SentryEventLike>(event: T): T {
  const bag = eventBagSchema.safeParse(event);
  const extra = bag.success && bag.data.extra ? redactFields(bag.data.extra) : undefined;
  const breadcrumbs =
    bag.success && bag.data.breadcrumbs
      ? bag.data.breadcrumbs.map((breadcrumb) => ({
          ...breadcrumb,
          message: scrubUrl(breadcrumb.message),
          data: breadcrumb.data ? redactFields(breadcrumb.data) : undefined,
        }))
      : undefined;
  return {
    ...event,
    request: scrubRequest(event.request),
    user: scrubUser(event.user),
    extra,
    breadcrumbs,
    exception: bag.success ? scrubException(bag.data.exception) : undefined,
  };
}

/**
 * Exception messages are sent verbatim. Drizzle appends bound SQL values as
 * `\nparams: …` (an email on sign-in lookups), so drop them and any email
 * left in the chain. Stack frames stay intact.
 */
function scrubException(exception: z.infer<typeof exceptionSchema> | undefined) {
  if (!exception) return undefined;
  return {
    ...exception,
    values: exception.values.map((entry) =>
      entry.value === undefined ? entry : { ...entry, value: scrubErrorMessage(entry.value) },
    ),
  };
}

function scrubErrorMessage(message: string): string {
  return scrubUrl(
    message
      .replace(/\nparams:[\s\S]*$/, "\nparams: [Filtered]")
      .replace(EMAIL_PATTERN, "[Filtered]"),
  );
}

function scrubRequest(request: SentryRequestLike | undefined): SentryRequestLike | undefined {
  if (!request) return undefined;
  const parsed = requestSchema.safeParse(request);
  if (!parsed.success) {
    return { method: request.method, url: scrubUrl(request.url) };
  }
  const headers = redactHeaders(parsed.data.headers);
  const url = scrubUrl(parsed.data.url);
  if (!headers) return { method: parsed.data.method, url };
  return { method: parsed.data.method, url, headers };
}

function scrubUrl(url: string): string;
function scrubUrl(url: string | undefined): string | undefined;
function scrubUrl(url: string | undefined): string | undefined {
  if (!url) return url;
  return url
    .replace(/\/(accept|link)\/[^/?#]+/gi, "/$1/[Filtered]")
    .replace(
      /(^|[?&])([A-Za-z0-9._-]*(?:token|invitation|authorization|bearer|secret|password|cookie|email|credential)[A-Za-z0-9._-]*)=[^&#\s]*/gi,
      "$1$2=[Filtered]",
    );
}

const envelopeTraceSchema = z
  .object({
    trace: z.object({ transaction: z.string().optional() }).passthrough().optional(),
  })
  .passthrough();

export type SentryEnvelopeLike = [header: z.infer<typeof envelopeTraceSchema>, ...items: unknown[]];

/**
 * v11 copies the transaction name onto the envelope header (`trace.transaction`)
 * outside `beforeSendTransaction`. Mutate that header in `beforeEnvelope`.
 */
export function scrubSentryEnvelope(envelope: SentryEnvelopeLike): void {
  const items = z.array(z.unknown()).min(1).safeParse(envelope);
  if (!items.success) return;
  const header = envelopeTraceSchema.safeParse(items.data[0]);
  const transaction = header.success ? header.data.trace?.transaction : undefined;
  if (!transaction) return;
  const scrubbed = scrubUrl(transaction);
  if (scrubbed === transaction) return;
  const original = items.data[0];
  const originalHeader = envelopeTraceSchema.safeParse(original);
  if (!originalHeader.success || !Array.isArray(envelope)) return;
  envelope[0] = {
    ...originalHeader.data,
    trace: originalHeader.data.trace
      ? { ...originalHeader.data.trace, transaction: scrubbed }
      : originalHeader.data.trace,
  };
}

function scrubUser(user: SentryUserLike | null | undefined): SentryUserLike | undefined {
  const parsed = userSchema.safeParse(user);
  if (!parsed.success || parsed.data === null) return undefined;
  const id = parsed.data.id;
  if (id === undefined || id === "") return undefined;
  return { id: String(id) };
}

function headersFromRequest(request: SentryRequestLike | undefined): HeaderMap | undefined {
  if (!request) return undefined;
  const parsed = requestSchema.safeParse(request);
  if (!parsed.success) return undefined;
  return normalizeHeaders(parsed.data.headers);
}

function redactHeaders(headers: z.infer<typeof headersSchema> | undefined): HeaderMap | undefined {
  const normalized = normalizeHeaders(headers);
  if (!normalized) return undefined;
  const next: Record<string, string> = {};
  for (const [key, value] of Object.entries(normalized)) {
    // Referer/Origin carry page URLs such as `/roster-invitations/accept/<token>`.
    next[key] = SENSITIVE_HEADER_NAMES.has(key.toLowerCase()) ? "[Filtered]" : scrubUrl(value);
  }
  return next;
}

function normalizeHeaders(
  headers: z.infer<typeof headersSchema> | undefined,
): Record<string, string> | undefined {
  if (!headers) return undefined;
  return Array.isArray(headers) ? Object.fromEntries(headers) : headers;
}

function redactFields(fields: z.infer<typeof extraSchema>): LogFields {
  return Object.fromEntries(
    Object.entries(fields).map(([key, value]) => {
      if (SENSITIVE_KEY.test(key)) return [key, "[Filtered]"];
      const text = textSchema.safeParse(value);
      return [key, text.success ? scrubUrl(text.data) : value];
    }),
  );
}

function scrubSpan(span: z.infer<typeof spanSchema>) {
  return {
    ...span,
    description: scrubUrl(span.description),
    data: span.data ? scrubAttributes(span.data) : undefined,
  };
}

function scrubContexts(contexts: z.infer<typeof contextsSchema> | undefined) {
  if (!contexts?.trace?.data) return contexts;
  return { ...contexts, trace: { ...contexts.trace, data: scrubAttributes(contexts.trace.data) } };
}

/** Span and trace attributes (`url.full`, `http.target`, array-valued headers, …) carry raw request URLs. */
function scrubAttributes(attributes: z.infer<typeof attributesSchema>) {
  return Object.fromEntries(
    Object.entries(attributes).map(([key, value]) => {
      if (SENSITIVE_KEY.test(key)) return [key, "[Filtered]"];
      const text = textSchema.safeParse(value);
      if (text.success) return [key, scrubUrl(text.data)];
      if (Array.isArray(value)) {
        return [
          key,
          value.map((item) => {
            const parsed = textSchema.safeParse(item);
            return parsed.success ? scrubUrl(parsed.data) : item;
          }),
        ];
      }
      return [key, value];
    }),
  );
}
