interface Sample {
  readonly role: string;
  readonly appearance: {
    readonly rating: number | null;
    readonly goals: number | null;
    readonly assists: number | null;
    readonly passesMade: number | null;
    readonly passAttempts: number | null;
  };
}

function sum(rows: readonly Sample[], key: keyof Sample["appearance"]) {
  let total = 0;
  for (const { appearance } of rows) {
    const value = appearance[key];
    if (value === null) return null;
    total += value;
  }
  return total;
}
function mean(rows: readonly Sample[], key: "rating" | "goals" | "assists") {
  const total = sum(rows, key);
  return total === null ? null : total / rows.length;
}
function summarize(rows: readonly Sample[]) {
  const attempts = sum(rows, "passAttempts");
  const made = sum(rows, "passesMade");
  return {
    rating: mean(rows, "rating"),
    goals: mean(rows, "goals"),
    assists: mean(rows, "assists"),
    accuracy: attempts && made !== null ? made / attempts : null,
  };
}

/** Appearances the comparison needs: two blocks of `FORM_BLOCK_SIZE`. */
export const FORM_COMPARISON_APPEARANCES = 10;
const FORM_BLOCK_SIZE = 5;

type Block = ReturnType<typeof summarize>;

function change(current: number | null, previous: number | null, scale = 1) {
  if (current === null || previous === null) return null;
  // Drops binary noise such as 0.8 - 0.7 = 0.10000000000000009.
  return Number(((current - previous) * scale).toFixed(4));
}

function deltaBetween(current: Block, previous: Block) {
  return {
    rating: change(current.rating, previous.rating),
    goals: change(current.goals, previous.goals),
    assists: change(current.assists, previous.assists),
    accuracyPoints: change(current.accuracy, previous.accuracy, 100),
  };
}

/**
 * Only played, deduplicated appearances in the current selection, newest first.
 * `insufficient` means too few appearances; `partial` means missing data could change the
 * blocks. `periodCovered` is false when the window starts after the selected period does.
 */
export function comparePlayerForm(
  samples: readonly Sample[],
  partial: boolean,
  appearancesBeforeGap: number | null = null,
  periodCovered = true,
) {
  const count = samples.length;
  const sample = {
    count,
    required: FORM_COMPARISON_APPEARANCES,
    missing: Math.max(0, FORM_COMPARISON_APPEARANCES - count),
    periodCovered,
  };
  if (partial) return { status: "partial" as const, reason: "provider_error" as const, ...sample };
  if (appearancesBeforeGap !== null && appearancesBeforeGap < FORM_COMPARISON_APPEARANCES)
    return { status: "partial" as const, reason: "missing_lineup" as const, ...sample };
  if (count < FORM_COMPARISON_APPEARANCES) return { status: "insufficient" as const, ...sample };
  const compared = samples.slice(0, FORM_COMPARISON_APPEARANCES);
  const current = summarize(compared.slice(0, FORM_BLOCK_SIZE));
  const previous = summarize(compared.slice(FORM_BLOCK_SIZE));
  const roles = [...new Set(compared.map((s) => s.role))].map((role) => {
    const rows = compared.filter((s) => s.role === role);
    return { role, count: rows.length, rating: mean(rows, "rating") };
  });
  return {
    status: "ready" as const,
    current,
    previous,
    delta: deltaBetween(current, previous),
    roles,
  };
}
