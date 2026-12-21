import { describe, expect, it, vi } from "vite-plus/test";
import { en } from "./catalog.en.ts";
import { es } from "./catalog.es.ts";
import {
  createCatalogStore,
  loadCatalog,
  type Locale,
  type Message,
  type MessageKey,
  type MessageParamsByKey,
} from "./catalogs.ts";
import { resolveLocale } from "./locale.ts";
import { createTranslator } from "./translate.ts";
import { localizedHead } from "./localized-head.ts";

describe("onboarding i18n", () => {
  it("keeps the English catalog in exact key parity with Spanish", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(es).sort());
  });

  it("keeps message shape, placeholders and non-empty copy in parity across locales", () => {
    // Track numeric parameters too. Formatting a marker with Number() would lose its name.
    function inspect(message: Message, count: number) {
      const keys = new Set<string>();
      const params = new Proxy<Record<string, string | number>>(
        {},
        {
          get(_, name: string) {
            keys.add(name);
            return name === "count" ? count : `⟦${name}⟧`;
          },
        },
      );
      const text = typeof message === "function" ? message(params) : message;
      const interpolated = text.match(/⟦[^⟧]+⟧|\{[a-zA-Z][a-zA-Z0-9]*\}/g) ?? [];
      return { text, names: [...new Set([...keys, ...interpolated])].sort() };
    }

    const mismatches = (Object.keys(es) as MessageKey[]).flatMap((key) => {
      const [source, target] = [es[key], en[key]];
      if (typeof source !== typeof target) return [`${key}: message kind differs`];
      for (const count of [0, 1, 2]) {
        const left = inspect(source, count);
        const right = inspect(target, count);
        if (!left.text.trim() || !right.text.trim()) return [`${key}: empty copy`];
        if (left.names.join() !== right.names.join()) {
          return [`${key} (${count}): es ${left.names.join()} ≠ en ${right.names.join()}`];
        }
      }
      return [];
    });
    expect(mismatches).toEqual([]);
  });

  it("lazily loads and caches each locale catalog", async () => {
    expect(await loadCatalog("es")).toBe(es);
    expect(await loadCatalog("en")).toBe(en);
  });

  it("dedupes concurrent catalog loads and forgets a failed load so a retry imports again", async () => {
    const importEn = vi
      .fn<() => Promise<typeof en>>()
      .mockRejectedValueOnce(new Error("chunk failed"))
      .mockResolvedValue(en);
    const store = createCatalogStore({ es: () => Promise.resolve(es), en: importEn });

    const first = store.load("en");
    expect(store.load("en")).toBe(first);
    await expect(first).rejects.toThrow("chunk failed");
    expect(store.get("en")).toBeUndefined();

    expect(await store.load("en")).toBe(en);
    expect(store.get("en")).toBe(en);
    expect(await store.load("en")).toBe(en);
    expect(importEn).toHaveBeenCalledTimes(2);
  });

  it("falls back to Spanish for an unsupported or missing locale", () => {
    expect(resolveLocale(undefined)).toBe("es");
    expect(resolveLocale("fr")).toBe("es");
    expect(resolveLocale("en-US")).toBe("en");
    expect(resolveLocale("es_PE")).toBe("es");
    expect(resolveLocale("en")).toBe("en");
  });

  it.each([
    ["es", "2 clubs encontrados."],
    ["en", "2 clubs found."],
  ] satisfies readonly [Locale, string][])(
    "interpolates and pluralizes messages in %s",
    (locale, expected) => {
      expect(createTranslator(locale)("onboarding.club.search.results", { count: 2 })).toBe(
        expected,
      );
    },
  );

  it("returns the localized safe fallback for an unknown API error code", () => {
    expect(createTranslator("es").error("provider.unknown")).toBe(
      "No pudimos completar la operación. Inténtalo de nuevo.",
    );
    expect(createTranslator("en").error("provider.unknown")).toBe(
      "We couldn't complete the operation. Try again.",
    );
  });

  it("requires parameters for dynamic messages at compile time", () => {
    const t = createTranslator("en");
    const retryParamsContract: Equal<
      MessageParamsByKey["onboarding.review.retry"],
      { readonly seconds: number }
    > = true;
    expect(t("onboarding.review.retry", { seconds: 3 })).toBe("Try again in 3s");
    expect(retryParamsContract).toBe(true);
  });

  it("builds localized route titles for server rendering", () => {
    const head = localizedHead("onboarding.account.title");
    expect(head({ matches: [{ loaderData: "es" }] })).toEqual({
      meta: [{ title: "¿Con qué cuenta juegas? | Futrob" }],
    });
    expect(head({ matches: [{ loaderData: "en" }] })).toEqual({
      meta: [{ title: "Which account do you play with? | Futrob" }],
    });
    expect(head({ matches: [] })).toEqual({
      meta: [{ title: "¿Con qué cuenta juegas? | Futrob" }],
    });
  });

  it("supports localized meta description and robots noindex in localizedHead", () => {
    const loginHead = localizedHead("auth.login.documentTitle", {
      descriptionKey: "auth.login.metaDescription",
    });
    expect(loginHead({ matches: [{ loaderData: "es" }] })).toEqual({
      meta: [
        { title: "Iniciar sesión | Futrob" },
        {
          name: "description",
          content: "Inicia sesión en Futrob para continuar gestionando tus competiciones.",
        },
      ],
    });
    expect(loginHead({ matches: [{ loaderData: "en" }] })).toEqual({
      meta: [
        { title: "Sign in | Futrob" },
        {
          name: "description",
          content: "Sign in to Futrob to keep managing your competitions.",
        },
      ],
    });

    const resetHead = localizedHead("auth.resetPassword.documentTitle", { noindex: true });
    expect(resetHead({ matches: [{ loaderData: "en" }] })).toEqual({
      meta: [{ title: "New password | Futrob" }, { name: "robots", content: "noindex" }],
    });
  });
});

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
