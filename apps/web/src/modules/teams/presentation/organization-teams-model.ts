import { z } from "zod";
import type {
  CompetitionDto,
  CompetitionEntryDto,
  CompetitionEntryStatusDto,
  TeamDto,
} from "@futrob/api-contracts";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";

export type TeamParticipation = {
  readonly competitionId: string;
  readonly competitionName: string;
  readonly cover?: CompetitionDto["cover"];
  readonly status: CompetitionEntryStatusDto;
};

/**
 * Participation of every team across the competitions that loaded.
 * `complete` is false when a competition's participants could not be read, so a team
 * without entries is then unknown rather than "not registered".
 */
export type TeamParticipationIndex = {
  readonly byTeam: ReadonlyMap<string, readonly TeamParticipation[]>;
  readonly complete: boolean;
};

export type CompetitionParticipantsResult =
  | { readonly kind: "loading" }
  | { readonly kind: "error" }
  | { readonly kind: "forbidden" }
  | { readonly kind: "data"; readonly participants: readonly CompetitionEntryDto[] };

export type CompetitionsListState = "loading" | "error" | "forbidden" | "ready";

export type ParticipationFilterReadiness = "ready" | "loading" | "error" | "forbidden";

const groupOrder = ["pending", "approved", "rejected", "unavailable", "none"] as const;
export type TeamGroup = (typeof groupOrder)[number];
export const teamsSearchSchema = z.object({
  q: z.string().optional(),
  status: z.enum(["pending", "approved", "rejected", "none"]).optional().catch(undefined),
  competition: z.string().optional(),
  collapsed: z.array(z.enum(groupOrder)).max(groupOrder.length).optional().catch(undefined),
  expanded: z.string().optional(),
});
export type TeamsSearch = z.infer<typeof teamsSearchSchema>;
export type TeamStatusFilter = "all" | NonNullable<TeamsSearch["status"]>;

export type OrganizationTeamsFilter = {
  readonly query: string;
  readonly status: TeamStatusFilter;
  readonly competitionId: string;
};

export type TeamStatusSummary =
  | { readonly kind: "pending"; readonly count: number }
  | { readonly kind: "approved"; readonly count: number }
  | { readonly kind: "rejected"; readonly count: number }
  | { readonly kind: "none" }
  | { readonly kind: "unavailable" };

const STATUS_ORDER = {
  pending: 0,
  approved: 1,
  rejected: 2,
} as const satisfies Record<CompetitionEntryStatusDto, number>;

function searchValue(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase()
    .trim();
}

/** The API returns every team of the organization, so searching by name is purely local. */
export function filterTeamsByName(teams: readonly TeamDto[], query: string): readonly TeamDto[] {
  const needle = searchValue(query);
  if (needle.length === 0) return teams;
  return teams.filter((team) => searchValue(team.name).includes(needle));
}

export function filterOrganizationTeams(
  teams: readonly TeamDto[],
  filter: OrganizationTeamsFilter,
  index: TeamParticipationIndex,
): readonly TeamDto[] {
  const byName = filterTeamsByName(teams, filter.query);
  const filterByCompetition = filter.competitionId !== "all" && filter.competitionId.length > 0;
  if (!filterByCompetition && filter.status === "all") return byName;

  return byName.filter((team) => {
    const entries = index.byTeam.get(team.id) ?? [];
    if (filter.status === "none") {
      return !filterByCompetition && index.complete && entries.length === 0;
    }
    const scopedEntries = filterByCompetition
      ? entries.filter((entry) => entry.competitionId === filter.competitionId)
      : entries;
    if (filterByCompetition && scopedEntries.length === 0) {
      return false;
    }
    if (filter.status !== "all") {
      return scopedEntries.some((entry) => entry.status === filter.status);
    }
    return true;
  });
}

/**
 * Determines whether the currently active participation filter (competition and/or entry status)
 * has enough data to treat an empty result or count as definitive. Name-only search never depends
 * on participation reads and is always `"ready"`.
 */
export function getParticipationFilterReadiness(
  filter: OrganizationTeamsFilter,
  competitions: readonly CompetitionDto[],
  results: readonly CompetitionParticipantsResult[],
  competitionsState: CompetitionsListState,
): ParticipationFilterReadiness {
  const filterByCompetition = filter.competitionId !== "all" && filter.competitionId.length > 0;
  if (!filterByCompetition && filter.status === "all") {
    return "ready";
  }
  if (competitionsState !== "ready") {
    return competitionsState;
  }
  if (filterByCompetition) {
    if (filter.status === "none") {
      return "ready";
    }
    const competitionIndex = competitions.findIndex(
      (competition) => competition.id === filter.competitionId,
    );
    if (competitionIndex === -1) {
      return "ready";
    }
    const result = results[competitionIndex];
    if (!result || result.kind === "loading") return "loading";
    if (result.kind === "error") return "error";
    if (result.kind === "forbidden") return "forbidden";
    return "ready";
  }
  if (results.some((result) => result.kind === "loading")) return "loading";
  if (results.some((result) => result.kind === "error")) return "error";
  if (results.some((result) => result.kind === "forbidden")) return "forbidden";
  return "ready";
}

export function buildTeamParticipationIndex(
  competitions: readonly CompetitionDto[],
  results: readonly CompetitionParticipantsResult[],
  /** False while the competition list itself is unknown (loading, failed or refused). */
  competitionsKnown = true,
): TeamParticipationIndex {
  const byTeam = new Map<string, TeamParticipation[]>();
  let complete = competitionsKnown;
  competitions.forEach((competition, index) => {
    const result = results[index];
    if (result?.kind !== "data") {
      complete = false;
      return;
    }
    for (const entry of result.participants) {
      const list = byTeam.get(entry.teamId) ?? [];
      list.push({
        competitionId: competition.id,
        competitionName: competition.name,
        cover: competition.cover,
        status: entry.status,
      });
      byTeam.set(entry.teamId, list);
    }
  });
  for (const list of byTeam.values()) {
    list.sort(
      (a, b) =>
        STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
        a.competitionName.localeCompare(b.competitionName),
    );
  }
  return { byTeam, complete };
}

export type DirectoryTeam = {
  readonly team: TeamDto;
  readonly entries: readonly TeamParticipation[];
  readonly summary: TeamStatusSummary;
};

/** Each team appears once. Missing reads can hide a pending entry, so only
 * confirmed pending teams can be classified until the selected scope is complete. */
export function groupOrganizationTeams(
  teams: readonly TeamDto[],
  index: TeamParticipationIndex,
  competitionId: string,
  complete: boolean,
) {
  const buckets = new Map<TeamGroup, DirectoryTeam[]>();
  let pendingEntries = 0;
  for (const team of teams) {
    const all = index.byTeam.get(team.id) ?? [];
    const entries =
      competitionId === "all" ? all : all.filter((entry) => entry.competitionId === competitionId);
    const summary = summarizeTeamStatus(entries, complete);
    if (summary.kind === "pending") pendingEntries += summary.count;
    const key = complete || summary.kind === "pending" ? summary.kind : "unavailable";
    const rows = buckets.get(key) ?? [];
    rows.push({ team, entries, summary });
    buckets.set(key, rows);
  }
  return {
    groups: groupOrder.flatMap((group) => {
      const items = buckets.get(group);
      return items ? [{ group, items }] : [];
    }),
    pendingEntries: complete ? pendingEntries : null,
  };
}

export function summarizeTeamStatus(
  entries: readonly TeamParticipation[],
  complete: boolean,
): TeamStatusSummary {
  if (entries.length === 0) {
    return complete ? { kind: "none" } : { kind: "unavailable" };
  }
  let pending = 0;
  let approved = 0;
  let rejected = 0;
  for (const entry of entries) {
    if (entry.status === "pending") pending += 1;
    else if (entry.status === "approved") approved += 1;
    else rejected += 1;
  }
  if (pending > 0) return { kind: "pending", count: pending };
  if (approved > 0) return { kind: "approved", count: approved };
  return { kind: "rejected", count: rejected };
}

export function formatTeamCreatedAt(value: string, locale: string): string {
  return getDateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(
    new Date(value),
  );
}
