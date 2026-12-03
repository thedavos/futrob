/** One searched candidate window, already formatted for the reader. */
export interface SearchedRange {
  readonly from: string;
  readonly to: string;
}

/** «a», «a y b», «a, b y c». Hermes lacks `Intl.ListFormat`. */
export function listOf(items: readonly string[], conjunction: string): string {
  if (items.length < 2) return items.join("");
  return `${items.slice(0, -1).join(", ")} ${conjunction} ${items.at(-1)}`;
}
