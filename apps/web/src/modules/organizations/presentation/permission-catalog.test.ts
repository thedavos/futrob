import { describe, expect, it } from "vite-plus/test";
import { BILLING_PERMISSION } from "@futrob/billing";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import { RESULT_PERMISSION } from "@futrob/results";
import { ENCOUNTER_PERMISSION } from "@futrob/scheduling";
import { STATISTICS_PERMISSION } from "@futrob/statistics";
import { TEAM_PERMISSION } from "@futrob/teams";
import type { Catalog } from "@/shared/presentation/i18n/catalogs.ts";
import { en } from "@/shared/presentation/i18n/catalog.en.ts";
import { es } from "@/shared/presentation/i18n/catalog.es.ts";
import { DELEGABLE_PERMISSION_GROUPS, permissionCopy } from "./permission-catalog.ts";

const EVERY_PERMISSION = [
  ORGANIZATION_PERMISSION,
  COMPETITION_PERMISSION,
  ENCOUNTER_PERMISSION,
  RESULT_PERMISSION,
  TEAM_PERMISSION,
  STATISTICS_PERMISSION,
  BILLING_PERMISSION,
].flatMap((constants) => Object.values(constants));

const DOTTED_KEY = /[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*/;

const CATALOGS: readonly (readonly [string, Catalog])[] = [
  ["es", es],
  ["en", en],
];

describe.each(CATALOGS)("permission copy in %s", (_locale, catalog) => {
  it.each(EVERY_PERMISSION)("names and describes %s without its key", (permission) => {
    const copy = permissionCopy(permission);
    for (const key of [copy.label, copy.description]) {
      const message = catalog[key];
      expect(typeof message).toBe("string");
      expect(String(message).trim()).not.toBe("");
      expect(String(message)).not.toMatch(DOTTED_KEY);
    }
    expect(copy.label).not.toBe("permissions.unknown.label");
  });

  it("labels every delegable group", () => {
    for (const group of DELEGABLE_PERMISSION_GROUPS) {
      expect(String(catalog[group.label]).trim()).not.toBe("");
    }
  });
});

describe("permission copy for a permission this build does not know", () => {
  it("falls back to the generic advanced-permission label", () => {
    const copy = permissionCopy("tournaments.brackets.reseed");

    expect(es[copy.label]).toBe("Permiso avanzado");
    expect(en[copy.label]).toBe("Advanced permission");
  });
});
