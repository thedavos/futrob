/** Rows one multi-row statement writes at most. */
export const WRITE_BATCH_SIZE = 100;

/** Splits rows into consecutive batches of at most `size`. */
export function inBatches<T>(rows: readonly T[], size: number = WRITE_BATCH_SIZE): readonly T[][] {
  const batches: T[][] = [];
  for (let start = 0; start < rows.length; start += size) {
    batches.push(rows.slice(start, start + size));
  }
  return batches;
}

/**
 * One row per conflict key, because `ON CONFLICT DO UPDATE` refuses to touch a row twice in one
 * statement. `keep` picks which duplicate survives; the position of its first occurrence stays.
 */
export function uniqueByKey<T>(
  rows: readonly T[],
  keyOf: (row: T) => string,
  keep: "first" | "last",
): readonly T[] {
  const byKey = new Map<string, T>();
  for (const row of rows) {
    const key = keyOf(row);
    if (keep === "last" || !byKey.has(key)) byKey.set(key, row);
  }
  return [...byKey.values()];
}

/**
 * `uniqueByKey` in key order. Two transactions that write overlapping keys then lock them in the
 * same order and wait for each other instead of deadlocking.
 */
export function uniqueInKeyOrder<T>(
  rows: readonly T[],
  keyOf: (row: T) => string,
  keep: "first" | "last",
): readonly T[] {
  return [...uniqueByKey(rows, keyOf, keep)].sort((left, right) => {
    const leftKey = keyOf(left);
    const rightKey = keyOf(right);
    if (leftKey === rightKey) return 0;
    return leftKey < rightKey ? -1 : 1;
  });
}
