import { z } from "zod";
import { competitionStatusSchema, type CompetitionStatusDto } from "@futrob/api-contracts";

/** The status filter lives in the URL, so a shared link or Back reopens the same cut. */
export const organizationCompetitionsSearchSchema = z.object({
  status: competitionStatusSchema.optional().catch(undefined),
});

export type OrganizationCompetitionsSearch = z.infer<typeof organizationCompetitionsSearchSchema>;

/** Lifecycle order, as the organizer meets each status. */
export const COMPETITION_STATUSES = competitionStatusSchema.options;

export function competitionStatusFilter(
  search: OrganizationCompetitionsSearch,
): CompetitionStatusDto | null {
  return search.status ?? null;
}

export function competitionsSearchFromStatus(
  status: CompetitionStatusDto | null,
): OrganizationCompetitionsSearch {
  return { status: status ?? undefined };
}
