const UNKNOWN_OPERATION = "other";

const TRANSACTION_CONTROL = /^(begin|commit|rollback|savepoint|release|set|start)\b/i;
const STRING_LITERALS_AND_COMMENTS = /'(?:[^']|'')*'|--[^\n]*|\/\*[\s\S]*?\*\//g;
const COMMON_TABLE_NAMES = /\b([a-z_]\w*)\s+as\s+(?:(?:not\s+)?materialized\s+)?\(/gi;
/** `INSERT INTO t`, `DELETE FROM t` or `UPDATE t`, not `DO UPDATE` nor a `FOR UPDATE` lock. */
const WRITE =
  /(?<!\b(?:do|for|key)\s+)\b(insert\s+into|delete\s+from|update)\s+(?:only\s+)?"?([a-z_]\w*)/i;
/** A name after `FROM` or `JOIN` that is not a function call. */
const READ = /\b(?:from|join)\s+(?:only\s+|lateral\s+)?"?([a-z_]\w*)\b"?(?!\s*\()/gi;

/**
 * Names a statement by its verb and first table, such as `select official_results`. This is
 * the only thing about a statement that logs and diagnostics may carry: the SQL text and its
 * parameters never leave this function, and string literals are dropped before looking.
 */
export function queryOperationName(text: string): string {
  const sql = text.replaceAll(STRING_LITERALS_AND_COMMENTS, " ").trim();
  const control = TRANSACTION_CONTROL.exec(sql)?.[1];
  if (control) return control.toLowerCase();

  // A `WITH … SELECT` that feeds a write is named by the write.
  const write = WRITE.exec(sql);
  if (write?.[1] && write[2]) {
    return `${write[1].split(/\s/)[0]} ${write[2]}`.toLowerCase();
  }
  if (!/\bselect\b/i.test(sql)) return UNKNOWN_OPERATION;
  const commonTables = new Set(
    [...sql.matchAll(COMMON_TABLE_NAMES)].map((match) => match[1]?.toLowerCase()),
  );
  for (const match of sql.matchAll(READ)) {
    const table = match[1]?.toLowerCase();
    if (table && !commonTables.has(table)) return `select ${table}`;
  }
  return "select";
}
