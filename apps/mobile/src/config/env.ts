/**
 * Mobile app configuration. Values come from Expo env (EXPO_PUBLIC_*),
 * mirroring apps/web/.dev.vars conventions.
 */
const DEFAULT_WEB_ORIGIN = "http://localhost:3000";

export interface MobileEnvSource {
  readonly EXPO_PUBLIC_FUTROB_API_BASE_URL?: string;
  readonly EXPO_PUBLIC_FUTROB_WEB_BASE_URL?: string;
  readonly EXPO_PUBLIC_FUTROB_AUTH_BASE_URL?: string;
}

export interface MobileOrigins {
  readonly apiBaseUrl: string;
  readonly webOrigin: string;
  readonly authOrigin: string;
  readonly authBaseUrl: string;
}

function stripTrailingSlashes(value: string): string {
  return value.replace(/\/+$/, "");
}

/**
 * Derives a safe web origin when `EXPO_PUBLIC_FUTROB_WEB_BASE_URL` is unset:
 * - Bare web BFF origins (e.g. `http://localhost:3000`, `https://futrob.com`) are reused as-is.
 * - Explicit web BFF `/api/v1` URLs strip `/api/v1`.
 * - Direct `apps/api` `/v1` URLs on an `api.` subdomain (e.g. `https://api.futrob.com/v1`)
 *   strip the `api.` subdomain and `/v1` path; other direct `/v1` hosts (e.g. `localhost:8787/v1`)
 *   fall back to `DEFAULT_WEB_ORIGIN` so web links and auth fallback never point at the API host.
 */
function inferWebOriginFromApiBaseUrl(apiBaseUrl: string): string {
  if (/\/api\/v1$/.test(apiBaseUrl)) {
    return stripTrailingSlashes(apiBaseUrl.replace(/\/api\/v1$/, ""));
  }
  if (!/\/v1$/.test(apiBaseUrl)) {
    return apiBaseUrl;
  }
  try {
    const parsed = new URL(apiBaseUrl);
    if (parsed.hostname.startsWith("api.")) {
      return `${parsed.protocol}//${parsed.hostname.slice(4)}${parsed.port ? `:${parsed.port}` : ""}`;
    }
  } catch {
    // Fall through to default local web origin on malformed URLs.
  }
  return DEFAULT_WEB_ORIGIN;
}

export function resolveMobileOrigins(source: MobileEnvSource): MobileOrigins {
  const apiBaseUrl = stripTrailingSlashes(
    source.EXPO_PUBLIC_FUTROB_API_BASE_URL?.trim() || DEFAULT_WEB_ORIGIN,
  );
  const explicitWeb = source.EXPO_PUBLIC_FUTROB_WEB_BASE_URL?.trim();
  const webOrigin = explicitWeb
    ? stripTrailingSlashes(explicitWeb)
    : inferWebOriginFromApiBaseUrl(apiBaseUrl);
  const authOrigin = stripTrailingSlashes(
    source.EXPO_PUBLIC_FUTROB_AUTH_BASE_URL?.trim() || webOrigin,
  );
  return {
    apiBaseUrl,
    webOrigin,
    authOrigin,
    authBaseUrl: `${authOrigin}/api/auth`,
  };
}

const resolved = resolveMobileOrigins({
  EXPO_PUBLIC_FUTROB_API_BASE_URL: process.env.EXPO_PUBLIC_FUTROB_API_BASE_URL,
  EXPO_PUBLIC_FUTROB_WEB_BASE_URL: process.env.EXPO_PUBLIC_FUTROB_WEB_BASE_URL,
  EXPO_PUBLIC_FUTROB_AUTH_BASE_URL: process.env.EXPO_PUBLIC_FUTROB_AUTH_BASE_URL,
});

export const API_BASE_URL: string = resolved.apiBaseUrl;

/** Web app origin for shareable web links (invitations, billing/plan settings) and auth fallback. */
export const WEB_ORIGIN: string = resolved.webOrigin;

/**
 * Better Auth origin (`apps/auth` server).
 * Falls back to `WEB_ORIGIN` so the same-origin web proxy can forward `/api/auth`
 * when `EXPO_PUBLIC_FUTROB_AUTH_BASE_URL` is unset — never deriving `/api/auth` from
 * a direct `apps/api` `/v1` base URL.
 */
export const AUTH_ORIGIN: string = resolved.authOrigin;

export const AUTH_BASE_URL: string = resolved.authBaseUrl;

export function buildOrganizationPlanUrl(
  organizationId: string,
  webOrigin: string = WEB_ORIGIN,
): string {
  return `${stripTrailingSlashes(webOrigin)}/orgs/${encodeURIComponent(organizationId)}/settings/plan`;
}
