// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { es } from "@/shared/presentation/i18n/catalog.es.ts";
import { bootstrapClient } from "./client-bootstrap.ts";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("bootstrapClient", () => {
  it("hydrates immediately once the initial locale catalog loads", async () => {
    const loadCatalog = vi.fn().mockResolvedValue(es);
    const hydrate = vi.fn();

    const hydrated = await bootstrapClient({
      doc: document,
      locale: "es",
      loadCatalog,
      hydrate,
    });

    expect(hydrated).toBe(true);
    expect(loadCatalog).toHaveBeenCalledWith("es");
    expect(hydrate).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });

  it("preserves localized SSR content when the initial catalog fails and hydrates cleanly after retry", async () => {
    document.body.innerHTML = "<main><h1>Competiciones FC Clubs</h1></main>";
    const loadCatalog = vi.fn().mockRejectedValueOnce(new Error("chunk failed"));
    let bannerPresentDuringHydrate = true;
    const hydrate = vi.fn(() => {
      bannerPresentDuringHydrate = document.querySelector("[data-futrob-catalog-retry]") !== null;
    });

    const hydrated = await bootstrapClient({
      doc: document,
      locale: "es",
      loadCatalog,
      hydrate,
    });

    expect(hydrated).toBe(false);
    expect(hydrate).not.toHaveBeenCalled();
    expect(document.querySelector("h1")?.textContent).toBe("Competiciones FC Clubs");

    const alert = document.querySelector('[role="alert"]');
    expect(alert).not.toBeNull();
    const retryButton = alert?.querySelector("button");
    expect(retryButton?.textContent).toBe("Reintentar");

    // Successful retry removes the banner before hydrating so React sees the untouched SSR DOM.
    loadCatalog.mockResolvedValueOnce(es);
    retryButton?.click();
    await vi.waitFor(() => {
      expect(hydrate).toHaveBeenCalledTimes(1);
    });
    expect(bannerPresentDuringHydrate).toBe(false);
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });

  it("offers an explicit localized page reload when the catalog retry also fails", async () => {
    document.body.innerHTML = "<main><h1>Competiciones FC Clubs</h1></main>";
    const loadCatalog = vi
      .fn()
      .mockRejectedValueOnce(new Error("404 old chunk"))
      .mockRejectedValueOnce(new Error("404 old chunk"));
    const hydrate = vi.fn();
    const reload = vi.fn();

    await bootstrapClient({
      doc: document,
      locale: "es",
      loadCatalog,
      hydrate,
      reload,
    });

    const button = document.querySelector('[role="alert"] button');
    expect(button?.textContent).toBe("Reintentar");

    // First click retries the chunk import; failing again switches to an explicit page reload.
    (button as HTMLButtonElement | null)?.click();
    await vi.waitFor(() => {
      expect(button?.textContent).toBe("Recargar página");
    });
    expect(hydrate).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    expect(document.querySelector("h1")?.textContent).toBe("Competiciones FC Clubs");

    // Clicking the reload action fetches a fresh document instead of retrying the missing chunk.
    (button as HTMLButtonElement | null)?.click();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(loadCatalog).toHaveBeenCalledTimes(2);
    expect(hydrate).not.toHaveBeenCalled();
  });

  it("uses English recovery copy for both retry and reload when the SSR document is in English", async () => {
    const loadCatalog = vi
      .fn()
      .mockRejectedValueOnce(new Error("chunk failed"))
      .mockRejectedValueOnce(new Error("chunk gone"));
    const hydrate = vi.fn();
    const reload = vi.fn();

    await bootstrapClient({
      doc: document,
      locale: "en",
      loadCatalog,
      hydrate,
      reload,
    });

    const button = document.querySelector('[role="alert"] button');
    expect(button?.textContent).toBe("Try again");

    (button as HTMLButtonElement | null)?.click();
    await vi.waitFor(() => {
      expect(button?.textContent).toBe("Reload page");
    });
    (button as HTMLButtonElement | null)?.click();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(hydrate).not.toHaveBeenCalled();
  });
});
