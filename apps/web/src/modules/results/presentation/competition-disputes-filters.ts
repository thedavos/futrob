import { z } from "zod";
import type { CompetitionDisputeDto } from "@futrob/api-contracts";

export type DisputeStatusFilter = CompetitionDisputeDto["status"];

/** Queue filters live in the URL: Back from the Match Center returns to the same cut. */
export const competitionDisputesSearchSchema = z.object({
  status: z.enum(["disputed", "organizer_review"]).optional().catch(undefined),
  focus: z.string().min(1).optional().catch(undefined),
  order: z.literal("newest").optional().catch(undefined),
  team: z.string().min(1).optional().catch(undefined),
});

export type CompetitionDisputesSearch = z.infer<typeof competitionDisputesSearchSchema>;

export interface CompetitionDisputesFilters {
  /** Presentation only. Neither changes which cases match the filters. */
  readonly focus?: string;
  readonly order?: "newest";
  readonly status: DisputeStatusFilter | null;
  readonly teamId: string | null;
}

export const NO_DISPUTE_FILTERS: CompetitionDisputesFilters = { status: null, teamId: null };

export function disputeFiltersFromSearch(
  search: CompetitionDisputesSearch,
): CompetitionDisputesFilters {
  return {
    status: search.status ?? null,
    teamId: search.team ?? null,
    focus: search.focus,
    order: search.order,
  };
}

export function disputeSearchFromFilters(
  filters: CompetitionDisputesFilters,
): CompetitionDisputesSearch {
  return {
    status: filters.status ?? undefined,
    team: filters.teamId ?? undefined,
    focus: filters.focus,
    order: filters.order,
  };
}

export function hasDisputeFilters(filters: CompetitionDisputesFilters): boolean {
  return filters.status !== null || filters.teamId !== null;
}

export interface DisputeTeamOption {
  readonly teamId: string;
  /** Null when the Team can no longer be read; the page supplies a fallback label. */
  readonly name: string | null;
}

/** Every Team on either side of a queued case, by name. */
export function disputeTeams(
  disputes: readonly CompetitionDisputeDto[],
  locale: string,
): readonly DisputeTeamOption[] {
  const byId = new Map<string, string | null>();
  for (const dispute of disputes) {
    for (const side of [dispute.home, dispute.away]) {
      if (!byId.has(side.teamId) || byId.get(side.teamId) === null) {
        byId.set(side.teamId, side.name);
      }
    }
  }
  const collator = new Intl.Collator(locale, { sensitivity: "base" });
  return [...byId.entries()]
    .map(([teamId, name]) => ({ teamId, name }))
    .sort((left, right) => collator.compare(left.name ?? "", right.name ?? ""));
}

/** A Team that left the queue no longer filters it: a stale link shows the whole queue. */
export function validDisputeFilters(
  filters: CompetitionDisputesFilters,
  teams: readonly DisputeTeamOption[],
): CompetitionDisputesFilters {
  return {
    status: filters.status,
    teamId: teams.some((team) => team.teamId === filters.teamId) ? filters.teamId : null,
  };
}

export function filterDisputes(
  disputes: readonly CompetitionDisputeDto[],
  filters: CompetitionDisputesFilters,
): readonly CompetitionDisputeDto[] {
  return disputes.filter(
    (dispute) =>
      (filters.status === null || dispute.status === filters.status) &&
      (filters.teamId === null ||
        dispute.home.teamId === filters.teamId ||
        dispute.away.teamId === filters.teamId),
  );
}
