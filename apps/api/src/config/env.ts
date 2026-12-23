import { DEFAULT_PRODUCT_POOL_LIMITS } from "@/adapters/persistence/postgres.ts";

export interface ApiEnv {
  readonly nodeEnv: string;
  /** True only when `NODE_ENV=development` is explicitly set (missing NODE_ENV stays fail-closed). */
  readonly explicitDevelopmentMode: boolean;
  readonly port: number;
  readonly databaseUrl: string | undefined;
  /** Maximum product Postgres pool connections (1..100); defaults to 15. */
  readonly dbPoolMax: number;
  /** Longest one product statement may run, in ms (1000..60000). */
  readonly dbStatementTimeoutMs: number;
  /** `Server-Timing` on responses: explicit development, or `SERVER_TIMING_ENABLED=true` in staging. */
  readonly serverTimingEnabled: boolean;
  readonly eaClubsBaseUrl: string;
  /** Secret for cron/admin internal jobs (`/internal/.../run`, dispatch, sync). */
  readonly internalJobSecret: string;
  /**
   * Secret for web BFF traffic (actor calls, anonymous BFF reads, rate-limit checks).
   * Falls back to `internalJobSecret` when unset so local/legacy configs keep working.
   */
  readonly bffServiceSecret: string;
  /** True when `BFF_SERVICE_SECRET` was explicitly configured independently. */
  readonly hasDedicatedBffSecret: boolean;
  /** Origin of `apps/auth` (private network in production) for internal ops & direct Bearer verification. */
  readonly futrobAuthBaseUrl: string | undefined;
  /** Shared with `apps/auth` for `/internal/actors/*` operations (account deletion, session revocation). */
  readonly authInternalSecret: string | undefined;
  /** Header set by the API load balancer with the client IP (for direct mobile Bearer rate limits). */
  readonly trustedIpHeader: string | undefined;
  readonly resultsSystemActorId: string | undefined;
  readonly schedulingSystemActorId: string | undefined;
  readonly initialSuperuserActorId: string | undefined;
  /** Resend API key (ADR-0031); without it email stays in memory or pending. */
  readonly resendApiKey: string | undefined;
  /** Svix signing secret for Resend webhooks (`RESEND_WEBHOOK_SECRET`, `whsec_...`). */
  readonly resendWebhookSecret: string | undefined;
  /** Sender on the verified domain, such as `Futrob <avisos@futrob.com>`. */
  readonly emailFrom: string | undefined;
  /** Web origin of email links. */
  readonly webBaseUrl: string;
  /** HMAC key for web BFF rate-limit fingerprints (ADR-0034); without it the check answers 503. */
  readonly rateLimitFingerprintSecret: string | undefined;
}

export const DEFAULT_WEB_BASE_URL = "http://localhost:3000";

const DEFAULT_PORT = 8787;
const DEFAULT_DB_POOL_MAX = 15;
const MAX_DB_POOL_SIZE = 100;
const MIN_STATEMENT_TIMEOUT_MS = 1_000;
const MAX_STATEMENT_TIMEOUT_MS = 60_000;
const DEFAULT_EA_CLUBS_BASE_URL = "https://proclubs.ea.com/api/fc";

function parseDbPoolMax(raw: string | undefined): number {
  const parsed = Number.parseInt(raw ?? "", 10);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= MAX_DB_POOL_SIZE
    ? parsed
    : DEFAULT_DB_POOL_MAX;
}

function parseStatementTimeout(raw: string | undefined): number {
  const parsed = Number(raw?.trim() || Number.NaN);
  return Number.isInteger(parsed) &&
    parsed >= MIN_STATEMENT_TIMEOUT_MS &&
    parsed <= MAX_STATEMENT_TIMEOUT_MS
    ? parsed
    : DEFAULT_PRODUCT_POOL_LIMITS.statementTimeoutMillis;
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): ApiEnv {
  const port = Number.parseInt(source.PORT ?? "", 10);
  const internalJobSecret = source.INTERNAL_JOB_SECRET ?? "";
  const explicitBffSecret = source.BFF_SERVICE_SECRET?.trim() || "";

  return {
    nodeEnv: source.NODE_ENV ?? "development",
    explicitDevelopmentMode: source.NODE_ENV?.trim() === "development",
    port: Number.isFinite(port) && port > 0 ? port : DEFAULT_PORT,
    databaseUrl: source.DATABASE_URL || undefined,
    dbPoolMax: parseDbPoolMax(source.DB_POOL_MAX),
    dbStatementTimeoutMs: parseStatementTimeout(source.DB_STATEMENT_TIMEOUT_MS),
    serverTimingEnabled:
      source.NODE_ENV?.trim() === "development" || source.SERVER_TIMING_ENABLED === "true",
    eaClubsBaseUrl: source.EA_CLUBS_BASE_URL || DEFAULT_EA_CLUBS_BASE_URL,
    internalJobSecret,
    bffServiceSecret: explicitBffSecret || internalJobSecret,
    hasDedicatedBffSecret: Boolean(explicitBffSecret && explicitBffSecret !== internalJobSecret),
    futrobAuthBaseUrl: source.FUTROB_AUTH_BASE_URL?.trim() || undefined,
    authInternalSecret: source.AUTH_INTERNAL_SECRET?.trim() || undefined,
    trustedIpHeader: source.API_TRUSTED_IP_HEADER?.trim().toLowerCase() || undefined,
    resultsSystemActorId: source.RESULTS_SYSTEM_ACTOR_ID || undefined,
    schedulingSystemActorId: source.SCHEDULING_SYSTEM_ACTOR_ID || undefined,
    initialSuperuserActorId: source.INITIAL_SUPERUSER_ACTOR_ID || undefined,
    resendApiKey: source.RESEND_API_KEY || undefined,
    resendWebhookSecret: source.RESEND_WEBHOOK_SECRET?.trim() || undefined,
    emailFrom: source.EMAIL_FROM || undefined,
    webBaseUrl: source.WEB_BASE_URL || DEFAULT_WEB_BASE_URL,
    rateLimitFingerprintSecret: source.RATE_LIMIT_FINGERPRINT_SECRET || undefined,
  };
}
