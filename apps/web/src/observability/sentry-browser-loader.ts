import type * as BrowserSentryModule from "./sentry-browser.ts";

type BrowserSentry = typeof BrowserSentryModule;

export interface BrowserSentryLoaderEnv {
  readonly production: boolean;
  readonly dsn?: string;
}

let browserSentryPromise: Promise<BrowserSentry | null> | null = null;

function loaderEnvFromImportMeta(): BrowserSentryLoaderEnv {
  return { production: import.meta.env.PROD, dsn: import.meta.env.VITE_SENTRY_DSN };
}

/**
 * Loads and initializes the browser Sentry SDK lazily in production when a DSN
 * is configured. Keeping this indirection free of `@sentry/browser` keeps the
 * SDK out of the critical hydration entry chunk.
 *
 * Never rejects: a failed chunk load (offline, stale deploy) or a throwing
 * `initBrowserSentry()` resolves `null` and clears the cache so the next caller can try again. Observability must not
 * add unhandled rejections of its own.
 */
export function loadBrowserSentry(
  env: BrowserSentryLoaderEnv = loaderEnvFromImportMeta(),
  importModule: () => Promise<BrowserSentry> = () => import("./sentry-browser.ts"),
): Promise<BrowserSentry | null> {
  if (!env.production || !env.dsn) return Promise.resolve(null);
  browserSentryPromise ??= importModule()
    .then((module) => {
      module.initBrowserSentry();
      return module;
    })
    .catch(() => {
      browserSentryPromise = null;
      return null;
    });
  return browserSentryPromise;
}

/** Reports through the lazily loaded SDK; dropped when Sentry is off or fails to load. */
export function captureBrowserErrorLazily(cause: unknown, context?: Record<string, string>): void {
  void loadBrowserSentry().then((module) => module?.captureBrowserError(cause, context));
}

/** Test seam: forget the cached load. */
export function resetBrowserSentryLoaderForTests(): void {
  browserSentryPromise = null;
}
