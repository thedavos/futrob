/// <reference types="node" />

import { randomUUID } from "node:crypto";
import { web } from "@e2e-dev/web";
import type { E2EConfig } from "e2e";

const target = process.env.FUTROB_E2E_TARGET ?? "staging";
if (target !== "isolated" && target !== "staging") {
  throw new Error("FUTROB_E2E_TARGET debe ser staging o isolated.");
}
const isolated = target === "isolated";

if (isolated && process.env.FUTROB_E2E_ALLOW_WRITES !== "1") {
  throw new Error(
    "Confirma que el stack local usa Postgres desechable y correo simulado con FUTROB_E2E_ALLOW_WRITES=1.",
  );
}

export default {
  tests:
    isolated && process.env.FUTROB_E2E_SERIES === "1"
      ? ["tests/series/*.e2e.ts"]
      : [
          "tests/public/*.e2e.ts",
          ...(isolated ? ["tests/isolated/*.e2e.ts"] : []),
          ...(process.env.FUTROB_E2E_LEAGUE ? ["tests/portal/*.e2e.ts"] : []),
        ],
  retries: 0,
  output: ".e2e/" + target,
  actionTimeout: 12000,
  assertionTimeout: 10000,
  trace: "off",
  secrets: { signupPassword: process.env.FUTROB_E2E_STAFF_PASSWORD ?? "F1-" + randomUUID() },
  targets: [
    {
      name: target,
      engine: web({ locale: "es-PE", timezoneId: "America/Lima" }),
      app: { url: isolated ? "http://localhost:3000" : "https://staging.futrob.com" },
    },
  ],
} satisfies E2EConfig;
