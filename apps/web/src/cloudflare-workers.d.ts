/**
 * Ambient module for the Cloudflare Vite virtual binding import.
 */

declare module "cloudflare:workers" {
  export const env: {
    MEDIA_BUCKET?: import("./shared/infrastructure/media/media-storage.ts").MediaBucket;
    JOB_QUEUE?: import("./workers/provider-sync-job.producer.ts").ProviderSyncJobQueue;
    APP_BASE_URL?: string;
    FUTROB_API_BASE_URL?: string;
    /** apps/auth origin, such as `https://auth.futrob.com`. */
    FUTROB_AUTH_BASE_URL?: string;
    /** Shared with apps/auth; lets it trust the client IP web forwards. */
    AUTH_PROXY_SECRET?: string;
    /** Shared with apps/api for web BFF traffic (user actor calls, anonymous BFF reads, rate limits). */
    BFF_SERVICE_SECRET?: string;
    /** Shared with apps/api for scheduled cron & queue jobs. */
    INTERNAL_JOB_SECRET?: string;
    ENVIRONMENT?: string;
    /** `production` in cloudflare.config.ts; `.dev.vars` sets `development` so Sentry stays off. */
    NODE_ENV?: string;
    /** Sentry reports only when this is set and NODE_ENV is `production`. */
    SENTRY_DSN?: string;
    SENTRY_ENVIRONMENT?: string;
    SENTRY_RELEASE?: string;
  };
  /** Keeps the invocation alive for `promise` after the response is returned. */
  export function waitUntil(promise: Promise<unknown>): void;
}

/** Workers extends the Cache API with the zone's default cache. */
interface CacheStorage {
  readonly default?: Cache;
}
