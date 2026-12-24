/**
 * `/api/*` and `/media/*` answer from their own handlers, without React, so a cold isolate can
 * serve them before parsing the catalogs. Every other path may render an SSR shell.
 */
export function shouldPreloadI18nCatalogs(request: Request): boolean {
  const { pathname } = new URL(request.url);
  return !pathname.startsWith("/api/") && !pathname.startsWith("/media/");
}

/**
 * SSR renders error and not-found shells even when the root loader never ran (a child
 * `beforeLoad` threw), so every catalog must be resident before the first render.
 */
export function createRequestRenderer(deps: {
  readonly loadCatalogs: () => Promise<void>;
  readonly serve: (request: Request) => Response | Promise<Response>;
}): (request: Request) => Promise<Response> {
  return async (request) => {
    if (shouldPreloadI18nCatalogs(request)) await deps.loadCatalogs();
    return deps.serve(request);
  };
}

/**
 * Wraps the SSR stream handler, which Start only calls to render a page. An unknown `/api/*` or
 * `/media/*` path, or a method without a handler, falls through to it with no catalog preloaded.
 */
export function withI18nCatalogs<Context, Output>(
  loadCatalogs: () => Promise<void>,
  render: (context: Context) => Output | Promise<Output>,
): (context: Context) => Promise<Output> {
  return async (context) => {
    await loadCatalogs();
    return render(context);
  };
}
