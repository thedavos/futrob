// @vitest-environment jsdom

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { Locale } from "./catalogs.ts";
import { I18nProvider, useI18n } from "./i18n-provider.tsx";

const catalogLoads = vi.hoisted(() => ({ fail: false, calls: [] as string[] }));

vi.mock("./catalogs.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./catalogs.ts")>();
  return {
    ...actual,
    loadCatalog: async (locale: Locale) => {
      catalogLoads.calls.push(`load:${locale}`);
      if (catalogLoads.fail) throw new Error("chunk failed");
      return actual.loadCatalog(locale);
    },
  };
});

let switchLocale: ((locale: Locale) => Promise<void>) | undefined;

function Probe() {
  const { locale, setLocale, t } = useI18n();
  switchLocale = setLocale;
  return <p data-locale={locale}>{t("locale.label")}</p>;
}

function renderProvider() {
  const persistLocale = vi.fn(async (locale: Locale) => {
    catalogLoads.calls.push(`persist:${locale}`);
  });
  render(
    <I18nProvider initialLocale="es" persistLocale={persistLocale}>
      <Probe />
    </I18nProvider>,
  );
  return persistLocale;
}

afterEach(() => {
  cleanup();
  catalogLoads.fail = false;
  catalogLoads.calls = [];
  switchLocale = undefined;
});

describe("I18nProvider.setLocale", () => {
  it("loads the next catalog before persisting and switching locale", async () => {
    renderProvider();
    const spanishLabel = screen.getByText(/./).textContent;

    await act(() => switchLocale!("en"));

    expect(catalogLoads.calls).toEqual(["load:en", "persist:en"]);
    expect(screen.getByText(/./)).toHaveAttribute("data-locale", "en");
    expect(screen.getByText(/./).textContent).not.toBe(spanishLabel);
  });

  it("keeps the current locale and skips persisting when the catalog fails to load", async () => {
    const persistLocale = renderProvider();
    catalogLoads.fail = true;

    await act(async () => {
      await expect(switchLocale!("en")).rejects.toThrow("chunk failed");
    });

    expect(persistLocale).not.toHaveBeenCalled();
    expect(screen.getByText(/./)).toHaveAttribute("data-locale", "es");
  });
});
