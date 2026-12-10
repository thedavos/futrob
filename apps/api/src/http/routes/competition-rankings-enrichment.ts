import { z } from "zod";
import {
  DEFAULT_CURSOR_PAGE_LIMIT,
  type RankingNamesRestrictionDto,
  type RankingRowDto,
} from "@futrob/api-contracts";
import {
  asTeamId,
  type ActorId,
  type CompetitionId,
  type OrganizationId,
  type TeamId,
} from "@futrob/shared-kernel";
import type { RankingSnapshot } from "@futrob/statistics";
import { TEAM_PERMISSION } from "@futrob/teams";
import type { AppDeps } from "@/app.ts";
import {
  compareLex,
  decodeCursorToken,
  encodeCursorToken,
} from "@/http/routes/cursor-pagination.ts";

const rankingCursorPayloadSchema = z.object({
  v: z.literal(1),
  organizationId: z.string().min(1),
  competitionId: z.string().min(1),
  kind: z.string().min(1),
  sourceRevisionMax: z.number().int().nonnegative(),
  updatedAt: z.string().datetime(),
  position: z.number().int().positive(),
  playerProfileId: z.string().min(1),
});

export type RankingCursorDecodeResult =
  | { readonly kind: "ok"; readonly position: number; readonly playerProfileId: string }
  | { readonly kind: "invalid" }
  | { readonly kind: "stale" };

export function encodeRankingCursor(input: {
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
  readonly snapshot: RankingSnapshot;
  readonly row: { readonly position: number; readonly playerProfileId: string };
}): string {
  return encodeCursorToken({
    v: 1,
    organizationId: input.organizationId,
    competitionId: input.competitionId,
    kind: input.snapshot.kind,
    sourceRevisionMax: input.snapshot.sourceRevisionMax,
    updatedAt: input.snapshot.updatedAt.toISOString(),
    position: input.row.position,
    playerProfileId: input.row.playerProfileId,
  });
}

export function decodeRankingCursor(input: {
  readonly raw: string;
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
  readonly snapshot: RankingSnapshot;
}): RankingCursorDecodeResult {
  const payload = decodeCursorToken(input.raw, rankingCursorPayloadSchema);
  if (
    !payload ||
    payload.organizationId !== input.organizationId ||
    payload.competitionId !== input.competitionId ||
    payload.kind !== input.snapshot.kind
  ) {
    return { kind: "invalid" };
  }
  if (
    payload.sourceRevisionMax !== input.snapshot.sourceRevisionMax ||
    payload.updatedAt !== input.snapshot.updatedAt.toISOString()
  ) {
    return { kind: "stale" };
  }
  return {
    kind: "ok",
    position: payload.position,
    playerProfileId: payload.playerProfileId,
  };
}

export function sliceRankingSnapshotRows(input: {
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
  readonly snapshot: RankingSnapshot;
  readonly limit?: number;
  readonly cursor?: string;
}):
  | {
      readonly kind: "ok";
      readonly rows: RankingSnapshot["rows"];
      readonly nextCursor?: string | null;
    }
  | { readonly kind: "invalid_cursor" }
  | { readonly kind: "stale_cursor" } {
  if (input.limit === undefined && input.cursor === undefined) {
    return { kind: "ok", rows: input.snapshot.rows };
  }
  const pageLimit = input.limit ?? DEFAULT_CURSOR_PAGE_LIMIT;
  let after: { readonly position: number; readonly playerProfileId: string } | null = null;
  if (input.cursor !== undefined) {
    const decoded = decodeRankingCursor({
      raw: input.cursor,
      organizationId: input.organizationId,
      competitionId: input.competitionId,
      snapshot: input.snapshot,
    });
    if (decoded.kind === "invalid") return { kind: "invalid_cursor" };
    if (decoded.kind === "stale") return { kind: "stale_cursor" };
    after = decoded;
  }
  const remaining =
    after === null
      ? input.snapshot.rows
      : input.snapshot.rows.filter(
          (row) =>
            row.position > after.position ||
            (row.position === after.position &&
              compareLex(row.playerProfileId, after.playerProfileId) > 0),
        );
  const page = remaining.slice(0, pageLimit);
  const last = page.at(-1);
  const nextCursor =
    remaining.length > pageLimit && last !== undefined
      ? encodeRankingCursor({
          organizationId: input.organizationId,
          competitionId: input.competitionId,
          snapshot: input.snapshot,
          row: last,
        })
      : null;
  return { kind: "ok", rows: page, nextCursor };
}

/**
 * Resolves optional `teamName` and `playerDisplayName` for ranking rows in batched reads while
 * strictly preserving per-team `teams.roster.read` visibility (issue #406).
 * Teams whose roster read is denied keep `teamName: null` and `playerDisplayName: null`.
 */
export async function enrichRankingSnapshotsWithNames(input: {
  readonly deps: AppDeps;
  readonly actorId: ActorId;
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
  readonly snapshots: readonly {
    readonly snapshot: RankingSnapshot;
    readonly rows: RankingSnapshot["rows"];
    readonly nextCursor?: string | null;
  }[];
}): Promise<
  readonly {
    readonly snapshot: RankingSnapshot;
    readonly rows: readonly RankingRowDto[];
    readonly namesRestricted: RankingNamesRestrictionDto;
    readonly nextCursor?: string | null;
  }[]
> {
  const uniqueTeamIds: TeamId[] = [
    ...new Set(
      input.snapshots.flatMap((entry) =>
        entry.rows.flatMap((row) => (row.teamId !== null ? [asTeamId(row.teamId)] : [])),
      ),
    ),
  ];

  const visibleTeamIds = new Set<TeamId>();
  const refusedTeamIds = new Set<TeamId>();

  if (uniqueTeamIds.length > 0) {
    const decisions = await input.deps.modules.authorization.port.decideEach({
      actorId: input.actorId,
      permission: TEAM_PERMISSION.rosterRead,
      scopes: uniqueTeamIds.map((teamId) => ({
        organizationId: input.organizationId,
        competitionId: input.competitionId,
        teamId,
      })),
    });
    for (let i = 0; i < uniqueTeamIds.length; i += 1) {
      const teamId = uniqueTeamIds[i];
      if (!teamId) continue;
      if (decisions[i]?.allowed) {
        visibleTeamIds.add(teamId);
      } else {
        refusedTeamIds.add(teamId);
      }
    }
  }

  const visibleTeamList = [...visibleTeamIds];
  const visiblePlayerProfileIds = [
    ...new Set(
      input.snapshots.flatMap((entry) =>
        entry.rows.flatMap((row) =>
          row.teamId === null || visibleTeamIds.has(asTeamId(row.teamId))
            ? [row.playerProfileId]
            : [],
        ),
      ),
    ),
  ];

  const [teams, rosters] = await Promise.all([
    visibleTeamList.length > 0
      ? input.deps.modules.teams.repositories.teams.findByIds(input.organizationId, visibleTeamList)
      : Promise.resolve([]),
    visibleTeamList.length > 0 && visiblePlayerProfileIds.length > 0
      ? input.deps.modules.teams.repositories.rosters.listByCompetitionAndPlayers(
          input.organizationId,
          input.competitionId,
          visiblePlayerProfileIds,
        )
      : Promise.resolve([]),
  ]);

  const visibleRosters = rosters.filter((membership) => visibleTeamIds.has(membership.teamId));
  const explicitAccountIds = [
    ...new Set(
      visibleRosters.flatMap((membership) =>
        membership.gameAccountId ? [membership.gameAccountId] : [],
      ),
    ),
  ];
  const fallbackProfileIds = [
    ...new Set(
      visibleRosters.flatMap((membership) =>
        membership.gameAccountId === null ? [membership.playerProfileId] : [],
      ),
    ),
  ];

  const accountsRepo = input.deps.modules.teams.repositories.accounts;
  const [explicitAccounts, fallbackAccounts] = await Promise.all([
    explicitAccountIds.length > 0
      ? accountsRepo.findByIds(explicitAccountIds)
      : Promise.resolve([]),
    fallbackProfileIds.length > 0
      ? accountsRepo.listByProfiles
        ? accountsRepo.listByProfiles(fallbackProfileIds)
        : Promise.all(fallbackProfileIds.map((id) => accountsRepo.listByProfile(id))).then(
            (lists) => lists.flat(),
          )
      : Promise.resolve([]),
  ]);

  const teamNameById = new Map<string, string>(teams.map((team) => [team.id, team.name]));
  const accountById = new Map<string, string>(
    explicitAccounts.map((account) => [account.id, account.identifier]),
  );
  const firstAccountByProfile = new Map<string, string>();
  for (const account of fallbackAccounts) {
    if (!firstAccountByProfile.has(account.playerProfileId)) {
      firstAccountByProfile.set(account.playerProfileId, account.identifier);
    }
  }

  const playersByTeam = new Map<string, Map<string, string>>();
  const anyVisiblePlayerName = new Map<string, string>();
  for (const membership of visibleRosters) {
    const displayName = membership.gameAccountId
      ? accountById.get(membership.gameAccountId)
      : firstAccountByProfile.get(membership.playerProfileId);
    if (!displayName) continue;
    let rosterMap = playersByTeam.get(membership.teamId);
    if (!rosterMap) {
      rosterMap = new Map<string, string>();
      playersByTeam.set(membership.teamId, rosterMap);
    }
    rosterMap.set(membership.playerProfileId, displayName);
    if (!anyVisiblePlayerName.has(membership.playerProfileId)) {
      anyVisiblePlayerName.set(membership.playerProfileId, displayName);
    }
  }

  return input.snapshots.map((entry) => {
    const snapshotTeamIds = [
      ...new Set(entry.rows.flatMap((row) => (row.teamId !== null ? [asTeamId(row.teamId)] : []))),
    ];
    let refusedCount = 0;
    for (const teamId of snapshotTeamIds) {
      if (refusedTeamIds.has(teamId)) refusedCount += 1;
    }
    const namesRestricted: RankingNamesRestrictionDto =
      refusedCount === 0 ? "none" : refusedCount === snapshotTeamIds.length ? "all" : "some";

    const rows: RankingRowDto[] = entry.rows.map((row) => {
      if (row.teamId === null) {
        return {
          ...row,
          teamName: null,
          playerDisplayName: anyVisiblePlayerName.get(row.playerProfileId) ?? null,
        };
      }
      const teamId = asTeamId(row.teamId);
      if (!visibleTeamIds.has(teamId)) {
        return {
          ...row,
          teamName: null,
          playerDisplayName: null,
        };
      }
      return {
        ...row,
        teamName: teamNameById.get(row.teamId) ?? null,
        playerDisplayName: playersByTeam.get(row.teamId)?.get(row.playerProfileId) ?? null,
      };
    });

    return {
      snapshot: entry.snapshot,
      rows,
      namesRestricted,
      nextCursor: entry.nextCursor,
    };
  });
}
