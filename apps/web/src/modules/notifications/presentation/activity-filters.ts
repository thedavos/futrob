import { z } from "zod";
import type { ActivityEntryDto } from "@futrob/api-contracts";
import { calendarDaysBetween } from "@futrob/shared-kernel";

export const activityFilters = ["all", "pending", "matches", "invitations"] as const;
export type ActivityFilter = (typeof activityFilters)[number];

export const organizationActivityFilters = ["all", "action", "matches", "entries"] as const;
export type OrganizationActivityFilter = (typeof organizationActivityFilters)[number];

export const playerActivitySearchSchema = z.object({
  filter: z.enum(activityFilters).optional().catch(undefined),
});

const operatorActivityFilters = z.object({
  filter: z.enum(organizationActivityFilters).optional().catch(undefined),
});

export function isExpired(entry: ActivityEntryDto, now: Date): boolean {
  return (
    entry.status === "open" &&
    entry.expiresAt !== null &&
    new Date(entry.expiresAt).getTime() <= now.getTime()
  );
}

export function isActionable(entry: ActivityEntryDto, now: Date): boolean {
  return entry.status === "open" && entry.requiresAction && !isExpired(entry, now);
}

export function matchesActivityFilter(entry: ActivityEntryDto, filter: ActivityFilter, now: Date) {
  switch (filter) {
    case "all":
      return true;
    case "pending":
      return isActionable(entry, now);
    case "matches":
      return entry.resourceType === "encounter";
    case "invitations":
      return entry.kind === "roster_invitation" || entry.kind === "entry_invitation";
  }
}

export function matchesOrganizationActivityFilter(
  entry: ActivityEntryDto,
  filter: OrganizationActivityFilter,
  now: Date,
): boolean {
  switch (filter) {
    case "all":
      return true;
    case "action":
      return isActionable(entry, now);
    case "matches":
      return entry.resourceType === "encounter";
    case "entries":
      return (
        entry.kind === "competition_entry" ||
        entry.kind === "entry_invitation" ||
        entry.kind === "roster_invitation" ||
        entry.kind === "competition_published" ||
        (entry.kind === "organizer_decision" && entry.resourceType !== "encounter")
      );
  }
}

/** Calendar groups use the viewer's local time and a Monday start for the competition week. */
export function activityDayGroup(at: Date, now: Date) {
  const days = calendarDaysBetween(at, now);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return days <= (now.getDay() + 6) % 7 ? "week" : "earlier";
}

export const competitionActivitySearchSchema = operatorActivityFilters.extend({
  order: z.literal("oldest").optional().catch(undefined),
});
export type CompetitionActivitySearch = z.infer<typeof competitionActivitySearchSchema>;

export const organizationActivitySearchSchema = operatorActivityFilters.extend({
  view: z.literal("competition").optional().catch(undefined),
  competition: z.string().trim().min(1).optional().catch(undefined),
});
export type OrganizationActivitySearch = z.infer<typeof organizationActivitySearchSchema>;
