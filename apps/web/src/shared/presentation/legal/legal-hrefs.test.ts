import { describe, expect, it } from "vite-plus/test";
import { createTranslator } from "@/shared/presentation/i18n/translate.ts";
import { formatLegalUpdatedOn, LEGAL_UPDATED_ON, legalNavItems } from "./legal-hrefs.ts";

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
    expect(LEGAL_UPDATED_ON).toBe("2026-12-12");
    expect(formatLegalUpdatedOn("es")).toBe("12 de diciembre de 2026");
    expect(formatLegalUpdatedOn("en")).toBe("December 12, 2026");
  });
});
