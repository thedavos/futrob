import { compareByTime, TIME_SORT_DIRECTION } from "@futrob/shared-kernel";
import { z } from "zod";
import {
  competitionStatusSchema,
  type CompetitionDto,
  type CompetitionStatusDto,
} from "@futrob/api-contracts";

export const COMPETITION_GROUPS = ["active", "drafts", "finished"] as const;
export type CompetitionGroup = (typeof COMPETITION_GROUPS)[number];
export const COMPETITION_STATUS_TABS = ["all", ...COMPETITION_GROUPS] as const;
export type CompetitionStatusTab = (typeof COMPETITION_STATUS_TABS)[number];

/** The filters live in the URL, so a shared link or Back reopens the same cut. */
export const organizationCompetitionsSearchSchema = z.object({
  tab: z.enum(COMPETITION_STATUS_TABS).optional().catch(undefined),
  status: competitionStatusSchema.optional().catch(undefined),
  sort: z.enum(["name", "teams"]).optional().catch(undefined),
  collapsed: z.array(z.enum(COMPETITION_GROUPS)).max(3).optional().catch(undefined),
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
  return competition.name.toLocaleLowerCase().includes(normalized);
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
    status: search.status,
    sort: search.sort,
    collapsed: search.collapsed,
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

export function groupCompetitions(
  competitions: readonly CompetitionDto[],
  search: OrganizationCompetitionsSearch,
  locale: string,
) {
  const visible = competitions.filter(
    (item) =>
      (search.status
        ? item.status === search.status
        : matchesCompetitionTab(item.status, activeCompetitionTab(search))) &&
      matchesCompetitionQuery(item, search.q ?? ""),
  );
  const recent = compareByTime<CompetitionDto>(
    (item) => new Date(item.updatedAt),
    TIME_SORT_DIRECTION.desc,
  );
  const names = new Intl.Collator(locale, { numeric: true, sensitivity: "base" });
  visible.sort((a, b) => {
    if (search.sort === "name") return names.compare(a.name, b.name);
    if (search.sort === "teams")
      return (b.approvedTeamsCount ?? -1) - (a.approvedTeamsCount ?? -1) || recent(a, b);
    return recent(a, b);
  });
  return COMPETITION_GROUPS.map((group) => ({
    group,
    items: visible.filter((item) => matchesCompetitionTab(item.status, group)),
  })).filter((section) => section.items.length > 0);
}
