import type { DisputeRow } from "@futrob/api-contracts";
import { addDays, compareTime } from "@futrob/shared-kernel";

export const providers = { stripe: "Stripe", culqi: "Culqi", paddle: "Paddle" };
export const statuses = ["open", "review", "won", "lost", "closed"] as const;
export const groups = ["soon", "later", "overdue", "submitted", "review", "finished"] as const;
export type DeadlineGroup = (typeof groups)[number];
export function groupOf(row: DisputeRow, now: number): DeadlineGroup {
  if (row.status === "review") return "review";
  if (row.status !== "open") return "finished";
  if (row.submitted) return "submitted";
  if (!row.deadline) return "later";
  const due = Date.parse(row.deadline);
  if (due <= now) return "overdue";
  return due <= addDays(new Date(now), 3).getTime() ? "soon" : "later";
}
export function groupCases(rows: readonly DisputeRow[], now: number) {
  const sections = groups.map((group) => ({
    group,
    items: rows.filter((r) => groupOf(r, now) === group),
  }));
  for (const section of sections)
    if (section.group === "soon" || section.group === "later")
      section.items.sort((a, b) =>
        a.deadline && b.deadline
          ? compareTime(new Date(a.deadline), new Date(b.deadline))
          : Number(!a.deadline) - Number(!b.deadline),
      );
  return sections.filter((s) => s.items.length);
}
export function formatAmount(amount: number, currency: string, locale: string) {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    currencyDisplay: "code",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount / 100);
}
// The billing register stores hundredths. Parse decimal digits without rounding a float.
export function minorAmount(value: string) {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(value.trim());
  if (!match) return undefined;
  const result = Number(match[1] + (match[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(result) ? result : undefined;
}
