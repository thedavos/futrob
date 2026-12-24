import { readFileSync } from "node:fs";

// A localhost URL alone cannot distinguish the disposable stack from a developer
// server using shared Postgres. Bind every writing suite to the active launcher.
export function requireIsolatedStack() {
  const runId = process.env.FUTROB_E2E_RUN_ID;
  if (
    !runId ||
    process.env.FUTROB_E2E_TARGET !== "isolated" ||
    process.env.FUTROB_E2E_ALLOW_WRITES !== "1" ||
    process.env.AUTH_EMAIL_DELIVERY !== "log" ||
    !readFileSync(".agents/skills/verify-futrob/.run/lock", "utf8")
      .split("\n")
      .includes("run_id=" + runId)
  ) {
    throw new Error(
      "Usa npm run test:e2e:onboarding o npm run test:e2e:series con el entorno desechable.",
    );
  }
}
