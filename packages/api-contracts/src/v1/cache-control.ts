/**
 * Cache policy of the anonymous public reads (ADR-0024), shared by `apps/api` and the web BFF.
 * Browsers always revalidate (`max-age=0`); a shared cache may serve a copy for 30 s and a stale
 * one for another 60 s while it refreshes. Official projections run in-process after a result is
 * confirmed, so this is the window in which a spectator can still see the previous table.
 *
 * Only successful bodies use it: error bodies carry the per-request `requestId` and stay
 * `no-store`. On Cloudflare the Workers Cache API expires the web BFF's copies at `s-maxage`
 * and ignores `stale-while-revalidate`; local Miniflare does serve the stale copy.
 */
export const PUBLIC_READ_CACHE_CONTROL =
  "public, max-age=0, s-maxage=30, stale-while-revalidate=60";
