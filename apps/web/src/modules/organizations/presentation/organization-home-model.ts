import type { CompetitionDto, CompetitionStatusDto, TeamDto } from "@futrob/api-contracts";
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
export const ORGANIZATION_HOME_ACTIVITY_LIMIT = 6;

export function countActiveCompetitions(competitions: readonly CompetitionDto[]): number {
  return competitions.filter((competition) => matchesCompetitionTab(competition.status, "active"))
    .length;
}

export function countDraftCompetitions(competitions: readonly CompetitionDto[]): number {
  return competitions.filter((competition) => matchesCompetitionTab(competition.status, "drafts"))
    .length;
}

export type OrganizationHomeActivity =
  | {
      readonly kind: "competition";
      readonly id: string;
      readonly name: string;
      readonly status: CompetitionStatusDto;
      readonly at: string;
    }
  | {
      readonly kind: "team";
      readonly id: string;
      readonly name: string;
      readonly at: string;
    };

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

/** Competitions use `updatedAt`; teams use `createdAt`. There is no activity log to attribute an actor. */
export function recentOrganizationActivity(
  competitions: readonly CompetitionDto[],
  teams: readonly TeamDto[],
  limit = ORGANIZATION_HOME_ACTIVITY_LIMIT,
): readonly OrganizationHomeActivity[] {
  const items: OrganizationHomeActivity[] = [
    ...competitions.map((competition) => ({
      kind: "competition" as const,
      id: competition.id,
      name: competition.name,
      status: competition.status,
      at: competition.updatedAt,
    })),
    ...teams.map((team) => ({
      kind: "team" as const,
      id: team.id,
      name: team.name,
      at: team.createdAt,
    })),
  ];
  return [...items]
    .sort(compareByTime((item) => new Date(item.at), TIME_SORT_DIRECTION.desc))
    .slice(0, limit);
}
