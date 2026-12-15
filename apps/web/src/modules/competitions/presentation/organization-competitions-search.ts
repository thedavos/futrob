import { z } from "zod";
import {
  competitionStatusSchema,
  type CompetitionDto,
  type CompetitionStatusDto,
} from "@futrob/api-contracts";

/** Primary status tabs on the organization competitions index. */
export const COMPETITION_STATUS_TABS = ["all", "active", "drafts", "finished"] as const;
export type CompetitionStatusTab = (typeof COMPETITION_STATUS_TABS)[number];

/** The filters live in the URL, so a shared link or Back reopens the same cut. */
export const organizationCompetitionsSearchSchema = z.object({
  tab: z.enum(COMPETITION_STATUS_TABS).optional().catch(undefined),
  status: competitionStatusSchema.optional().catch(undefined),
  q: z.string().max(120).optional().catch(undefined),
});

export type OrganizationCompetitionsSearch = z.infer<typeof organizationCompetitionsSearchSchema>;

/** Lifecycle order, as the organizer meets each status. */
export const COMPETITION_STATUSES = competitionStatusSchema.options;

const ACTIVE_STATUSES = new Set<CompetitionStatusDto>(["registration", "published", "paused"]);
const FINISHED_STATUSES = new Set<CompetitionStatusDto>(["finished", "archived"]);

export function matchesCompetitionTab(
  status: CompetitionStatusDto,
  tab: CompetitionStatusTab,
): boolean {
  switch (tab) {
    case "all":
      return true;
    case "active":
      return ACTIVE_STATUSES.has(status);
    case "drafts":
      return status === "draft";
    case "finished":
      return FINISHED_STATUSES.has(status);
    default: {
      const _exhaustive: never = tab;
      return _exhaustive;
    }
  }
}

export function matchesCompetitionQuery(competition: CompetitionDto, query: string): boolean {
  const normalized = query.trim().toLocaleLowerCase();
  if (normalized.length === 0) return true;
  return (
    competition.name.toLocaleLowerCase().includes(normalized) ||
    competition.gameEdition.toLocaleLowerCase().includes(normalized)
  );
}

export function activeCompetitionTab(search: OrganizationCompetitionsSearch): CompetitionStatusTab {
  if (search.tab) return search.tab;
  if (search.status === "draft") return "drafts";
  return "all";
}

export function normalizeCompetitionsSearch(
  search: OrganizationCompetitionsSearch,
): OrganizationCompetitionsSearch {
  const trimmedQuery = search.q?.trim();
  return {
    tab: search.tab && search.tab !== "all" ? search.tab : undefined,
    status: search.status ?? undefined,
    q: trimmedQuery && trimmedQuery.length > 0 ? search.q : undefined,
  };
}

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
