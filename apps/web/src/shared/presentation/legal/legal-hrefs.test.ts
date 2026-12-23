import { describe, expect, it } from "vite-plus/test";
import { createTranslator } from "@/shared/presentation/i18n/translate.ts";
import {
  formatLegalUpdatedOn,
  LEGAL_HREFS,
  LEGAL_PUBLIC_ORIGIN,
  LEGAL_UPDATED_ON,
  legalNavItems,
  publicLegalUrl,
} from "./legal-hrefs.ts";

describe("legal hrefs", () => {
  it("labels the footer and account menu in Spanish and English", () => {
    expect(legalNavItems(createTranslator("es")).map((item) => item.label)).toEqual([
      "Términos de servicio",
      "Política de privacidad",
      "Reembolsos",
    ]);
    expect(legalNavItems(createTranslator("en")).map((item) => item.label)).toEqual([
      "Terms of service",
      "Privacy policy",
      "Refunds",
    ]);
  });

  it("formats the last-updated date in UTC for both locales", () => {
    expect(LEGAL_UPDATED_ON).toBe("2026-12-18");
    expect(formatLegalUpdatedOn("es")).toBe("18 de diciembre de 2026");
    expect(formatLegalUpdatedOn("en")).toBe("December 18, 2026");
  });

  it("uses futrob.com as the official public legal origin and exposes the public deletion route", () => {
    expect(LEGAL_PUBLIC_ORIGIN).toBe("https://futrob.com");
    expect(publicLegalUrl(LEGAL_HREFS.privacy)).toBe("https://futrob.com/privacy");
    expect(LEGAL_HREFS.publicAccountDeletion).toBe("/account/delete");
  });
});
