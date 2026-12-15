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

/** Only played, deduplicated appearances in the current selection, newest first. */
export function comparePlayerForm(
  samples: readonly Sample[],
  partial: boolean,
  appearancesBeforeGap: number | null = null,
) {
  if (partial || (appearancesBeforeGap !== null && appearancesBeforeGap < 10))
    return { status: "partial" as const };
  if (samples.length < 10) return { status: "insufficient" as const, count: samples.length };
  const current = samples.slice(0, 5);
  const previous = samples.slice(5, 10);
  const roles = [...new Set(samples.slice(0, 10).map((s) => s.role))].map((role) => {
    const rows = samples.slice(0, 10).filter((s) => s.role === role);
    return { role, count: rows.length, rating: mean(rows, "rating") };
  });
  return {
    status: "ready" as const,
    current: summarize(current),
    previous: summarize(previous),
    roles,
  };
}
