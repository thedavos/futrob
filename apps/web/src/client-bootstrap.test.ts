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

    // Second failure keeps the banner and re-enables retry.
    loadCatalog.mockRejectedValueOnce(new Error("still offline"));
    retryButton?.click();
    await vi.waitFor(() => {
      expect(retryButton?.disabled).toBe(false);
    });
    expect(hydrate).not.toHaveBeenCalled();
    expect(document.querySelector("h1")?.textContent).toBe("Competiciones FC Clubs");

    // Successful retry removes the banner before hydrating so React sees the untouched SSR DOM.
    loadCatalog.mockResolvedValueOnce(es);
    retryButton?.click();
    await vi.waitFor(() => {
      expect(hydrate).toHaveBeenCalledTimes(1);
    });
    expect(bannerPresentDuringHydrate).toBe(false);
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });

  it("uses English recovery copy when the SSR document is in English", async () => {
    const loadCatalog = vi.fn().mockRejectedValueOnce(new Error("chunk failed"));
    const hydrate = vi.fn();

    await bootstrapClient({
      doc: document,
      locale: "en",
      loadCatalog,
      hydrate,
    });

    const alert = document.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain("Try again");
    expect(hydrate).not.toHaveBeenCalled();
  });
});
