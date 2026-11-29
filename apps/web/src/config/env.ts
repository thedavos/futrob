export interface AppEnv {
  readonly APP_BASE_URL: string;
  /** Dedicated secret for web BFF calls to apps/api; falls back to `INTERNAL_JOB_SECRET` if unset. */
  readonly BFF_SERVICE_SECRET: string;
  readonly INTERNAL_JOB_SECRET: string;
}

export function parseAppEnv(source: Record<string, string | undefined>): AppEnv {
  const internalJobSecret = source.INTERNAL_JOB_SECRET ?? "";
  const bffServiceSecret = source.BFF_SERVICE_SECRET?.trim() || internalJobSecret;

  if (!source.APP_BASE_URL) {
    console.warn("[env] missing APP_BASE_URL");
  }
  if (!bffServiceSecret) {
    console.warn("[env] missing BFF_SERVICE_SECRET");
  }

  const appBaseUrl = source.APP_BASE_URL ?? "http://localhost:3000";

  return {
    APP_BASE_URL: appBaseUrl,
    BFF_SERVICE_SECRET: bffServiceSecret,
    INTERNAL_JOB_SECRET: internalJobSecret,
  };
}
