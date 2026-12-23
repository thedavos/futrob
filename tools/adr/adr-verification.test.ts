import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vite-plus/test";

import { verificationProblems, type RepositoryFacts } from "./adr-verification.ts";

const repoRoot = fileURLToPath(new URL("../../", import.meta.url));
const read = (path: string) => readFileSync(join(repoRoot, path), "utf8");

function repositoryFacts(): RepositoryFacts {
  const rootConfig = read("vite.config.ts");
  // Overrides kept in their own file count only while the root config imports them.
  const overrides = [...rootConfig.matchAll(/from "\.\/(tools\/oxlint\/[^"]+)"/g)];
  const lintConfig = [rootConfig, ...overrides.map((match) => read(match[1] ?? ""))].join("\n");
  const ciCommands = read(".github/workflows/ci.yml")
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("#"))
    .flatMap((line) => line.replace(/^\s*(?:- )?(?:run: )?/, "").split("&&"))
    .map((command) => command.trim());
  return {
    fileExists: (path) => existsSync(join(repoRoot, path)),
    ciRuns: (command) => ciCommands.includes(command),
    enabledRuleSource(rule) {
      const enabled = [`"${rule}": "error"`, `"${rule}": [`].some((entry) =>
        lintConfig.includes(entry),
      );
      if (!enabled) return null;
      const own = rule.match(/^futrob\/(.+)$/)?.[1];
      return own === undefined ? lintConfig : read(`tools/oxlint/futrob/rules/${own}.ts`);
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
