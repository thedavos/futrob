import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type * as BrowserSentryModule from "./sentry-browser.ts";
import { loadBrowserSentry, resetBrowserSentryLoaderForTests } from "./sentry-browser-loader.ts";

const enabled = { production: true, dsn: "https://public@sentry.example/1" };

function fakeModule(): typeof BrowserSentryModule {
  return {
    initBrowserSentry: vi.fn<typeof BrowserSentryModule.initBrowserSentry>(),
    captureBrowserError: vi.fn<typeof BrowserSentryModule.captureBrowserError>(),
    browserSentryConfigFromEnv: vi.fn<typeof BrowserSentryModule.browserSentryConfigFromEnv>(),
  };
}

afterEach(() => {
  resetBrowserSentryLoaderForTests();
});

describe("loadBrowserSentry", () => {
  it("does not load the SDK outside production or without a DSN", async () => {
    const importModule = vi.fn(() => Promise.resolve(fakeModule()));
    await expect(
      loadBrowserSentry({ production: false, dsn: enabled.dsn }, importModule),
    ).resolves.toBeNull();
    await expect(loadBrowserSentry({ production: true }, importModule)).resolves.toBeNull();
    expect(importModule).not.toHaveBeenCalled();
  });

  it("loads and initializes the SDK once", async () => {
    const module = fakeModule();
    const importModule = vi.fn(() => Promise.resolve(module));
    await expect(loadBrowserSentry(enabled, importModule)).resolves.toBe(module);
    await expect(loadBrowserSentry(enabled, importModule)).resolves.toBe(module);
    expect(importModule).toHaveBeenCalledTimes(1);
    expect(module.initBrowserSentry).toHaveBeenCalledTimes(1);
  });

  it("resolves null when the chunk fails to load and retries on the next call", async () => {
    const module = fakeModule();
    const importModule = vi
      .fn<() => Promise<typeof BrowserSentryModule>>()
      .mockRejectedValueOnce(new TypeError("Failed to fetch dynamically imported module"))
      .mockResolvedValueOnce(module);
    await expect(loadBrowserSentry(enabled, importModule)).resolves.toBeNull();
    await expect(loadBrowserSentry(enabled, importModule)).resolves.toBe(module);
    expect(importModule).toHaveBeenCalledTimes(2);
  });

  it("resolves null when initialization throws and initializes again on the next call", async () => {
    const module = fakeModule();
    vi.mocked(module.initBrowserSentry)
      .mockImplementationOnce(() => {
        throw new Error("init failed");
      })
      .mockImplementationOnce(() => undefined);
    const importModule = vi.fn(() => Promise.resolve(module));
    await expect(loadBrowserSentry(enabled, importModule)).resolves.toBeNull();
    await expect(loadBrowserSentry(enabled, importModule)).resolves.toBe(module);
    expect(module.initBrowserSentry).toHaveBeenCalledTimes(2);
  });
});
