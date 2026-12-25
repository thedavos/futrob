import { loadCatalog } from "./shared/presentation/i18n/catalogs.ts";

await Promise.all([loadCatalog("es"), loadCatalog("en")]);

// Most files run without a DOM, so load Testing Library only for those that have one.
if ("document" in globalThis) {
  const [{ configure }] = await Promise.all([
    import("@testing-library/react"),
    import("@testing-library/jest-dom/vitest"),
  ]);
  // `findBy*` and `waitFor` give up after 1 s by default, which a busy CI runner can exceed. They
  // return as soon as the condition holds, so a longer limit only slows down failures.
  configure({ asyncUtilTimeout: 5_000 });
}

const testTimeZones = [
  "UTC",
  "America/Lima",
  "America/Bogota",
  "America/Mexico_City",
  "America/New_York",
  "America/Santiago",
  "America/Sao_Paulo",
  "Europe/London",
  "Europe/Madrid",
  "Asia/Tokyo",
] as const;

if ("supportedValuesOf" in Intl) {
  // SAFETY: test-only stub; the runtime always exposes supportedValuesOf in Node 24.
  Intl.supportedValuesOf = ((key: string) =>
    key === "timeZone" ? [...testTimeZones] : []) as typeof Intl.supportedValuesOf;
}
