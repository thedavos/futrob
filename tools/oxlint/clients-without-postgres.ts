import type { OxlintOverride } from "vite-plus/lint";

const message = "Clients must not open Postgres connections; go through apps/api (ADR-0034).";

/** Only apps/api and apps/auth talk to Postgres (ADR-0034). */
export const clientsWithoutPostgres: OxlintOverride = {
  files: ["apps/web/**", "apps/mobile/**", "apps/cli/**"],
  rules: {
    "no-restricted-imports": [
      "error",
      {
        paths: [
          { name: "pg", message },
          { name: "postgres", message },
        ],
      },
    ],
  },
};
