import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vite-plus/test";
import { parse } from "yaml";

import rootConfig from "../../vite.config.ts";
import { verificationProblems, type RepositoryFacts } from "./adr-verification.ts";
import { ciCommands, errorRuleConfig } from "./repository-facts.ts";

const repoRoot = fileURLToPath(new URL("../../", import.meta.url));
const read = (path: string) => readFileSync(join(repoRoot, path), "utf8");

const lint = rootConfig.lint;

function repositoryFacts(): RepositoryFacts {
  const commands = ciCommands(parse(read(".github/workflows/ci.yml")));
  return {
    fileExists: (path) => existsSync(join(repoRoot, path)),
    ciRuns: (command) => commands.has(command),
    enabledRuleSource(rule) {
      const own = rule.match(/^futrob\/(.+)$/)?.[1];
      const config = errorRuleConfig(lint, rule);
      if (config === null || own === undefined) return config;
      return read(`tools/oxlint/futrob/rules/${own}.ts`);
    },
  };
}

describe("ADR registry", () => {
  const facts = repositoryFacts();
  const files = readdirSync(join(repoRoot, "docs/adr")).filter((file) => /^\d{4}-/.test(file));

  it.each(files)("%s declares how it is verified", (file) => {
    const adr = { id: `ADR-${file.slice(0, 4)}`, content: read(`docs/adr/${file}`) };
    expect(verificationProblems(adr, facts)).toEqual([]);
  });
});

describe("verificationProblems", () => {
  const facts: RepositoryFacts = {
    fileExists: (path) => path === "packages/a/a.test.ts",
    ciRuns: (command) => command === "npm run smoke",
    enabledRuleSource: (rule) => (rule === "futrob/rule" ? "Mensaje (ADR-0001)" : null),
  };
  const problems = (header: string, id = "ADR-0001") =>
    verificationProblems({ id, content: `# ${id}\n\n${header}\n\n## Contexto\n` }, facts);

  it("accepts tests, rules that name the ADR and CI commands, also across lines", () => {
    expect(
      problems(
        "- Estado: Aceptada\n- Verificación: `futrob/rule` ·\n  [a](/packages/a/a.test.ts) · `npm run smoke`",
      ),
    ).toEqual([]);
  });

  it("exempts a replaced ADR and accepts «ninguna» only with a reason", () => {
    expect(problems("- Estado: Reemplazada")).toEqual([]);
    expect(problems("- Verificación: ninguna — solo registra una visión de producto")).toEqual([]);
    expect(problems("- Verificación: ninguna")).toHaveLength(1);
  });

  it.each([
    ["a missing line", "- Estado: Aceptada", "falta la línea"],
    ["prose only", "- Verificación: revisión manual", "no enlaza ningún test"],
    ["a deleted test", "- Verificación: [b](/packages/a/b.test.ts)", "no existe"],
    ["a document", "- Verificación: [doc](/docs/a.md)", "no es un archivo de test"],
    ["a disabled rule", "- Verificación: `futrob/other`", "no está activa"],
    ["a command CI skips", "- Verificación: `npm run other`", "CI no ejecuta"],
  ])("rejects %s", (_name, header, expected) => {
    expect(problems(header)).toEqual([expect.stringContaining(expected)]);
  });

  it("rejects a rule whose message does not lead back to the ADR", () => {
    expect(problems("- Verificación: `futrob/rule`", "ADR-0002")).toEqual([
      expect.stringContaining("no menciona ADR-0002"),
    ]);
  });

  it("ignores a line outside the header", () => {
    const content = "# ADR\n\n- Estado: Aceptada\n\n## Nota\n\n- Verificación: `futrob/rule`\n";
    expect(verificationProblems({ id: "ADR-0001", content }, facts)).toHaveLength(1);
  });
});

describe("errorRuleConfig", () => {
  const rule = "no-restricted-imports";
  const override = {
    files: ["apps/web/**"],
    rules: { [rule]: ["error", { message: "ADR-0034" }] },
  };

  it("reads a rule from the shared rules and from every override", () => {
    expect(errorRuleConfig({ rules: { [rule]: "error" } }, rule)).toContain("error");
    expect(errorRuleConfig({ overrides: [override] }, rule)).toContain("ADR-0034");
  });

  it("finds nothing once the override is gone or the rule only warns", () => {
    expect(errorRuleConfig({ overrides: [] }, rule)).toBeNull();
    expect(
      errorRuleConfig({ rules: { [rule]: ["warn", { message: "ADR-0034" }] } }, rule),
    ).toBeNull();
    expect(errorRuleConfig(undefined, rule)).toBeNull();
  });

  it("stops verifying ADR-0034 when the root config drops its override", () => {
    const overrides = lint?.overrides ?? [];
    const without = overrides.filter((entry) => !JSON.stringify(entry).includes("ADR-0034"));
    expect(without).toHaveLength(overrides.length - 1);
    expect(errorRuleConfig({ ...lint, overrides: without }, rule)).not.toContain("ADR-0034");
  });
});

describe("ciCommands", () => {
  const workflow = (step: object, job: object = {}) => ({
    jobs: { build: { ...job, steps: [{ run: "npm ci && npm run smoke", ...step }] } },
  });

  it("splits the commands of a step that always runs and ignores commented lines", () => {
    expect([...ciCommands(workflow({}))]).toEqual(["npm ci", "npm run smoke"]);
    expect([...ciCommands(workflow({ run: "# npm run build && npm run smoke\ntrue" }))]).toEqual([
      "true",
    ]);
  });

  it.each([
    ["a disabled step", workflow({ if: false })],
    ["a conditional step", workflow({ if: "${{ false }}" })],
    ["a step that cannot fail the job", workflow({ "continue-on-error": true })],
    ["a disabled job", workflow({}, { if: false })],
    ["a job that cannot fail the run", workflow({}, { "continue-on-error": true })],
  ])("does not count %s", (_name, value) => {
    expect(ciCommands(value).size).toBe(0);
  });
});
