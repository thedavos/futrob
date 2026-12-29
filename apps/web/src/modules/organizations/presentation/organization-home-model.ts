import type { CompetitionDto } from "@futrob/api-contracts";
import { compareByTime, TIME_SORT_DIRECTION } from "@futrob/shared-kernel";
import { z } from "zod";
import { matchesCompetitionTab } from "@/modules/competitions/presentation/organization-competitions-search.ts";

export const organizationHomeSearchSchema = z.object({
  homeTab: z.enum(["active", "drafts", "all"]).optional().catch(undefined),
});
export type HomeTab =
  | NonNullable<z.infer<typeof organizationHomeSearchSchema>["homeTab"]>
  | "recent";

export const ORGANIZATION_HOME_LIST_LIMIT = 5;

export function countActiveCompetitions(competitions: readonly CompetitionDto[]): number {
  return competitions.filter((competition) => matchesCompetitionTab(competition.status, "active"))
    .length;
}

export function countDraftCompetitions(competitions: readonly CompetitionDto[]): number {
  return competitions.filter((competition) => matchesCompetitionTab(competition.status, "drafts"))
    .length;
}

export function recentOrganizationCompetitions(
  competitions: readonly CompetitionDto[],
  limit = ORGANIZATION_HOME_LIST_LIMIT,
): readonly CompetitionDto[] {
  return [...competitions]
    .sort(compareByTime((competition) => new Date(competition.updatedAt), TIME_SORT_DIRECTION.desc))
    .slice(0, limit);
}

export function homeCompetitions(competitions: readonly CompetitionDto[], tab: HomeTab) {
  if (tab === "recent") return recentOrganizationCompetitions(competitions);
  return recentOrganizationCompetitions(
    competitions.filter((c) => matchesCompetitionTab(c.status, tab)),
    competitions.length,
  );
}
