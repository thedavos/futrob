import type { OxlintConfig } from "vite-plus/lint";
import { z } from "zod";

const conditionSchema = z.union([z.string(), z.boolean()]).optional();
const stepSchema = z.object({
  run: z.string().optional(),
  if: conditionSchema,
  "continue-on-error": conditionSchema,
});
const workflowSchema = z.object({
  jobs: z.record(
    z.string(),
    z.object({
      if: conditionSchema,
      "continue-on-error": conditionSchema,
      steps: z.array(stepSchema).default([]),
    }),
  ),
});

/** A condition or a tolerated failure means the command may not block a pull request. */
function alwaysBlocks(entry: Pick<z.infer<typeof stepSchema>, "if" | "continue-on-error">) {
  return entry.if === undefined && !entry["continue-on-error"];
}

/** Commands of a parsed GitHub workflow that run, and can fail, on every execution. */
export function ciCommands(workflow: z.input<typeof workflowSchema>): ReadonlySet<string> {
  const steps = Object.values(workflowSchema.parse(workflow).jobs)
    .filter(alwaysBlocks)
    .flatMap((job) => job.steps.filter(alwaysBlocks));
  return new Set(
    steps.flatMap((step) =>
      (step.run ?? "")
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.length > 0 && !line.startsWith("#"))
        .flatMap((line) => line.split("&&").map((command) => command.trim())),
    ),
  );
}

/** Every error-level setting of a rule in the effective lint config as text, or null. */
export function errorRuleConfig(lint: OxlintConfig | undefined, rule: string): string | null {
  const settings = [lint?.rules, ...(lint?.overrides ?? []).map((override) => override.rules)]
    .map((rules) => rules?.[rule])
    .filter((setting) => (Array.isArray(setting) ? setting[0] : setting) === "error");
  return settings.length === 0 ? null : JSON.stringify(settings);
}
