import { describe, expect, it } from "vite-plus/test";
import { getDateTimeFormat, getNumberFormat, getRelativeTimeFormat } from "./intl-formatters.ts";

describe("memoized Intl formatters", () => {
  it("reuses one formatter per locale and options", () => {
    const first = getNumberFormat("es", { maximumFractionDigits: 2 });
    expect(getNumberFormat("es", { maximumFractionDigits: 2 })).toBe(first);
    expect(getNumberFormat("en", { maximumFractionDigits: 2 })).not.toBe(first);
    expect(getNumberFormat("es", { maximumFractionDigits: 1 })).not.toBe(first);
  });

  it("formats exactly like a fresh Intl instance", () => {
    const options = { dateStyle: "medium", timeZone: "America/Lima" } as const;
    const instant = new Date("2026-09-05T03:00:00Z");
    expect(getDateTimeFormat("es", options).format(instant)).toBe(
      new Intl.DateTimeFormat("es", options).format(instant),
    );
    expect(getRelativeTimeFormat("en", { numeric: "auto" }).format(-1, "day")).toBe("yesterday");
  });
});
