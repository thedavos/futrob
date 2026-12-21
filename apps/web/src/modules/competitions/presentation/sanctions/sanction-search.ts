import { z } from "zod";
import type { CompetitionSanctionDto } from "@futrob/api-contracts";
import { normalizeSearchText } from "@/shared/presentation/shell/command-palette-model.ts";
import { SANCTION_TYPES } from "./sanction-view.ts";

export const sanctionSearchSchema = z.object({
  status: z.enum(["active", "revoked"]).optional().catch(undefined),
  target: z.enum(["team", "player"]).optional().catch(undefined),
  type: z.enum(SANCTION_TYPES).optional().catch(undefined),
  q: z.string().min(1).max(120).optional().catch(undefined),
});
export type SanctionSearch = z.infer<typeof sanctionSearchSchema>;

export function groupSanctions(rows: readonly CompetitionSanctionDto[], search: SanctionSearch) {
  const term = normalizeSearchText(search.q ?? "");
  const counts = { all: 0, active: 0, revoked: 0 };
  // The list is newest first. Map insertion order keeps the latest matching team on top.
  const teams = new Map<string, CompetitionSanctionDto[]>();
  for (const row of rows) {
    if (search.type && row.type !== search.type) continue;
    if (search.target && row.targetType !== search.target) continue;
    if (
      term &&
      ![row.teamName, row.playerName, row.reason, row.revocation?.reason].some(
        (field) => field && normalizeSearchText(field).includes(term),
      )
    )
      continue;
    const status = row.revocation ? "revoked" : "active";
    counts.all++;
    counts[status]++;
    if (search.status && search.status !== status) continue;
    const group = teams.get(row.teamId);
    if (group) group.push(row);
    else teams.set(row.teamId, [row]);
  }
  return { teams, counts };
}
