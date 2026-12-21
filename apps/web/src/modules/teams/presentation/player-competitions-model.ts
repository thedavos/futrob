import { z } from "zod";
import type {
  AccessibleCompetitionDto,
  CompetitionDto,
  PlayerTeamMembershipDto,
} from "@futrob/api-contracts";
import { matchesCompetitionTab } from "@/modules/competitions/presentation/organization-competitions-search.ts";
import { normalizeSearchText } from "@/shared/presentation/shell/command-palette-model.ts";

export const playerCompetitionTabs = ["all", "active", "finished"] as const;
export const playerCompetitionsSearchSchema = z.object({
  tab: z.enum(playerCompetitionTabs).optional().catch(undefined),
  team: z.string().min(1).optional().catch(undefined),
  q: z.string().max(120).optional().catch(undefined),
});
export type PlayerCompetitionsSearch = z.infer<typeof playerCompetitionsSearchSchema>;
export type PlayerCompetition = {
  readonly id: string;
  readonly name: string;
  readonly team: PlayerTeamMembershipDto["team"];
  readonly role: PlayerTeamMembershipDto["membership"]["role"];
  readonly competition?: CompetitionDto;
};

export function playerCompetitions(
  memberships: readonly PlayerTeamMembershipDto[],
  accessible: readonly AccessibleCompetitionDto[],
  unnamed: string,
): PlayerCompetition[] {
  // The accessible catalog may also include competitions the player only manages.
  const catalog = new Map(accessible.map(({ competition }) => [competition.id, competition]));
  const result = new Map<string, PlayerCompetition>();
  for (const { membership, team, competitionName } of memberships) {
    const id = membership.competitionId;
    const existing = result.get(id);
    const name = competitionName?.trim();
    if (existing) {
      if (existing.name === unnamed && name) result.set(id, { ...existing, name });
      continue;
    }
    const entry = catalog.get(id);
    const competition = entry?.organizationId === team.organizationId ? entry : undefined;
    result.set(id, {
      id,
      team,
      role: membership.role,
      name: competition?.name || name || unnamed,
      competition,
    });
  }
  return [...result.values()];
}

export function filterPlayerCompetitions(
  rows: readonly PlayerCompetition[],
  search: PlayerCompetitionsSearch,
) {
  const teams = new Map(rows.map(({ team }) => [team.id, team.name]));
  const multiple = rows.length > 1;
  const team = teams.size > 1 && search.team && teams.has(search.team) ? search.team : undefined;
  const showSearch = multiple && (rows.length >= 4 || !!search.q?.trim());
  const q = showSearch ? search.q : undefined;
  const query = normalizeSearchText(q ?? "");
  const candidates = rows.filter(
    (row) =>
      (!team || row.team.id === team) &&
      (!query ||
        normalizeSearchText(row.name).includes(query) ||
        normalizeSearchText(row.team.name).includes(query)),
  );
  const showTabs = multiple && rows.some((row) => row.competition);
  const tab = showTabs ? (search.tab ?? "all") : "all";
  const groups = {
    all: candidates,
    active: candidates.filter(
      ({ competition }) => competition && matchesCompetitionTab(competition.status, "active"),
    ),
    finished: candidates.filter(
      ({ competition }) => competition && matchesCompetitionTab(competition.status, "finished"),
    ),
  };
  return { teams, showSearch, showTabs, tab, team, q, groups, visible: groups[tab] };
}
