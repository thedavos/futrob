/** What the registry check needs to know about the repository, so tests can fake it. */
export interface RepositoryFacts {
  fileExists(path: string): boolean;
  /** Command exactly as CI runs it, e.g. `npm run smoke:worker`. */
  ciRuns(command: string): boolean;
  /** Text that configures or implements a lint rule enabled as an error, or null. */
  enabledRuleSource(rule: string): string | null;
}

export interface Adr {
  readonly id: string;
  readonly content: string;
}

const VERIFICATION_LINE = /^- Verificación: (.+(?:\n {2,}\S.*)*)/m;
const REPLACED = /^- Estado: Reemplazada\b/m;
const NONE_WITH_REASON = /^ninguna — \S.{14,}/;
const LINK = /\[[^\]]*\]\(([^)]+)\)/g;
const CODE = /`([^`]+)`/g;
/** Only things a pipeline executes count; a link to a document or to source verifies nothing. */
const EXECUTABLE_FILE = /\.(?:test|spec)\.tsx?$/;

function linkProblem(target: string, facts: RepositoryFacts): string | null {
  if (!target.startsWith("/")) return `el enlace debe partir de la raíz: ${target}`;
  if (!EXECUTABLE_FILE.test(target)) return `no es un archivo de test: ${target}`;
  return facts.fileExists(target.slice(1)) ? null : `no existe ${target}`;
}

function codeProblem(id: string, code: string, facts: RepositoryFacts): string | null {
  if (code.startsWith("npm run ")) {
    return facts.ciRuns(code) ? null : `CI no ejecuta \`${code}\``;
  }
  const source = facts.enabledRuleSource(code);
  if (source === null) return `la regla \`${code}\` no está activa como error`;
  return source.includes(id) ? null : `el mensaje de la regla \`${code}\` no menciona ${id}`;
}

/** Problems with the `- Verificación:` header of one ADR; empty when it is sound. */
export function verificationProblems(adr: Adr, facts: RepositoryFacts): readonly string[] {
  if (REPLACED.test(adr.content)) return [];
  const header = adr.content.split(/^## /m, 1)[0] ?? "";
  const value = header.match(VERIFICATION_LINE)?.[1]?.replace(/\s+/g, " ");
  if (value === undefined) return ["falta la línea «- Verificación:» en la cabecera"];
  if (value.startsWith("ninguna")) {
    return NONE_WITH_REASON.test(value) ? [] : ["«ninguna» necesita un motivo: «ninguna — …»"];
  }

  const links = [...value.matchAll(LINK)].map((match) => match[1] ?? "");
  const codes = [...value.replace(LINK, "").matchAll(CODE)].map((match) => match[1] ?? "");
  if (links.length + codes.length === 0) return ["no enlaza ningún test, regla ni comando de CI"];
  return [
    ...links.map((target) => linkProblem(target, facts)),
    ...codes.map((code) => codeProblem(adr.id, code, facts)),
  ].filter((problem) => problem !== null);
}
