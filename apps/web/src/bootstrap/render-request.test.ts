import { describe, expect, it } from "vite-plus/test";
import {
  createRequestRenderer,
  shouldPreloadI18nCatalogs,
  withI18nCatalogs,
} from "./render-request.ts";

const get = (path: string) => new Request(`https://futrob.test${path}`);
const DIRECT_PATHS = [
  "/api/v1/public/plans",
  "/api/auth/get-session",
  "/media/organization-logos/org-1/logo.png",
];
const SSR_PATHS = ["/", "/o/liga-lima", "/liga-lima/apertura", "/no/such/page", "/apis", "/media"];

function recorder() {
  const events: string[] = [];
  return {
    events,
    loadCatalogs: async () => {
      await Promise.resolve();
      events.push("catalogs");
    },
  };
}

describe("catalog preload by path", () => {
  it.each(DIRECT_PATHS)("serves %s without loading a catalog", async (path) => {
    const { events, loadCatalogs } = recorder();
    const render = createRequestRenderer({
      loadCatalogs,
      serve: () => {
        events.push("serve");
        return new Response("ok");
      },
    });

    expect(shouldPreloadI18nCatalogs(get(path))).toBe(false);
    expect(await (await render(get(path))).text()).toBe("ok");
    expect(events).toEqual(["serve"]);
  });

  it.each(SSR_PATHS)("loads the catalogs before serving %s", async (path) => {
    const { events, loadCatalogs } = recorder();
    const render = createRequestRenderer({
      loadCatalogs,
      serve: () => {
        events.push("serve");
        return new Response("ok");
      },
    });

    expect(shouldPreloadI18nCatalogs(get(path))).toBe(true);
    await render(get(path));
    expect(events).toEqual(["catalogs", "serve"]);
  });

  it("ignores a query string that names a direct path", () => {
    expect(shouldPreloadI18nCatalogs(get("/?next=/api/v1/me"))).toBe(true);
  });

  it("loads the catalogs before a shell rendered for an unknown /api path", async () => {
    const { events, loadCatalogs } = recorder();
    const renderShell = withI18nCatalogs(loadCatalogs, (path: string) => {
      events.push(`shell:${path}`);
      return new Response("not found", { status: 404 });
    });
    const render = createRequestRenderer({
      loadCatalogs,
      serve: (request) => renderShell(new URL(request.url).pathname),
    });

    expect((await render(get("/api/v1/unknown"))).status).toBe(404);
    expect(events).toEqual(["catalogs", "shell:/api/v1/unknown"]);
  });
});
