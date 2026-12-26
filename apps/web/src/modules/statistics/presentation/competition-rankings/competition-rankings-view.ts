import type {
  CompetitionTeamManagementDetailResponse,
  GetCompetitionRankingsResponse,
  RankingKindDto,
  RankingRowDto,
  RankingSnapshotDto,
} from "@futrob/api-contracts";
import {
  rankingNamesFromSnapshots as sdkRankingNamesFromSnapshots,
  rankingPlayerName as sdkRankingPlayerName,
} from "@futrob/sdk";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import { getDateTimeFormat, getNumberFormat } from "@/shared/presentation/intl-formatters.ts";

/** Tab order of the player ranking kinds served by `statistics.getCompetitionRankings`. */
export const RANKING_KINDS = [
  "scorer",
  "assister",
  "rating",
  "mvp",
  "goalkeeper",
] as const satisfies readonly RankingKindDto[];

export const DEFAULT_RANKING_KIND: RankingKindDto = "scorer";

type KindCopy = {
  readonly tab: ParameterlessMessageKey;
  readonly table: ParameterlessMessageKey;
  readonly metric: ParameterlessMessageKey;
  readonly criterion: ParameterlessMessageKey;
};

export const RANKING_KIND_COPY = {
  scorer: {
    tab: "competition.rankings.kind.scorer",
    table: "competition.rankings.table.scorer",
    metric: "competition.rankings.metric.scorer",
    criterion: "competition.rankings.criterion.scorer",
  },
  assister: {
    tab: "competition.rankings.kind.assister",
    table: "competition.rankings.table.assister",
    metric: "competition.rankings.metric.assister",
    criterion: "competition.rankings.criterion.assister",
  },
  rating: {
    tab: "competition.rankings.kind.rating",
    table: "competition.rankings.table.rating",
    metric: "competition.rankings.metric.rating",
    criterion: "competition.rankings.criterion.rating",
  },
  mvp: {
    tab: "competition.rankings.kind.mvp",
    table: "competition.rankings.table.mvp",
    metric: "competition.rankings.metric.mvp",
    criterion: "competition.rankings.criterion.mvp",
  },
  goalkeeper: {
    tab: "competition.rankings.kind.goalkeeper",
    table: "competition.rankings.table.goalkeeper",
    metric: "competition.rankings.metric.goalkeeper",
    criterion: "competition.rankings.criterion.goalkeeper",
  },
} as const satisfies Record<RankingKindDto, KindCopy>;

/** `null` means the statistics projection has not produced this kind yet. */
export function selectRankingSnapshot(
  response: GetCompetitionRankingsResponse,
  kind: RankingKindDto,
): RankingSnapshotDto | null {
  return response.rankings.find((snapshot) => snapshot.kind === kind) ?? null;
}

export function rankingTeamIds(snapshot: RankingSnapshotDto | null): string[] {
  if (!snapshot) return [];
  return [...new Set(snapshot.rows.flatMap((row) => (row.teamId ? [row.teamId] : [])))];
}

export type RankingNames = {
  /** Player names per Team roster, so a row never borrows a name from another Team's roster. */
  readonly playersByTeam: ReadonlyMap<string, ReadonlyMap<string, string>>;
  readonly teams: ReadonlyMap<string, string>;
};

export const NO_RANKING_NAMES: RankingNames = { playersByTeam: new Map(), teams: new Map() };

/** Display names come from each Team's roster presentation; nothing is guessed from ids. */
export function rankingNamesFromTeams(
  details: readonly CompetitionTeamManagementDetailResponse[],
): RankingNames {
  const playersByTeam = new Map<string, ReadonlyMap<string, string>>();
  const teams = new Map<string, string>();
  for (const detail of details) {
    teams.set(detail.team.id, detail.team.name);
    playersByTeam.set(
      detail.team.id,
      new Map(
        detail.members.map((member) => [
          member.membership.playerProfileId,
          member.presentation.displayName,
        ]),
      ),
    );
  }
  return { playersByTeam, teams };
}

/** A row with a Team is named only by that Team's roster; a row without one by any read roster. */
export function rankingPlayerName(names: RankingNames, row: RankingRowDto): string | undefined {
  return sdkRankingPlayerName(names, row);
}

/**
 * Extracts names and restriction state directly from server-enriched ranking snapshots (#406).
 * Returns `null` when the payload came from an older API without server-side name resolution.
 */
export function rankingNamesFromSnapshots(
  response: GetCompetitionRankingsResponse,
): Extract<RankingNamesState, { readonly status: "ready" }> | null {
  const resolved = sdkRankingNamesFromSnapshots(response);
  if (!resolved) return null;
  return { status: "ready", names: resolved.names, restricted: resolved.restricted };
}

/** Teams whose roster read was refused: their rows stay unnamed. */
export type RankingNamesRestriction = "none" | "some" | "all";

const NO_PENDING_TEAMS: ReadonlySet<string> = new Set();

/**
 * Names of the visible rows. Each Team's roster read settles on its own: `names` holds every
 * roster already read and `pendingTeams` the Teams still loading, so a Team that joins the
 * ranking only blanks its own rows. `loading` while any roster is pending, `failed` when a
 * roster read failed and can be retried (which outranks pending reads). Each roster read is
 * authorized on its own, so `restricted` tells how many settled Teams refused it.
 */
export type RankingNamesState =
  | {
      readonly status: "loading";
      readonly names: RankingNames;
      readonly restricted: RankingNamesRestriction;
      readonly pendingTeams: ReadonlySet<string>;
    }
  | {
      readonly status: "failed";
      readonly names: RankingNames;
      readonly restricted: RankingNamesRestriction;
      readonly pendingTeams: ReadonlySet<string>;
      readonly retry: () => void;
    }
  | {
      readonly status: "ready";
      readonly names: RankingNames;
      readonly restricted: RankingNamesRestriction;
    };

export function rankingNamesRestriction(
  refusedTeams: number,
  totalTeams: number,
): RankingNamesRestriction {
  if (refusedTeams === 0) return "none";
  return refusedTeams === totalTeams ? "all" : "some";
}

export function rankingNamesOf(state: RankingNamesState): RankingNames {
  return state.names;
}

function pendingTeamsOf(state: RankingNamesState): ReadonlySet<string> {
  return state.status === "ready" ? NO_PENDING_TEAMS : state.pendingTeams;
}

/** Whether any roster read is still pending, so a name search cannot yet tell who is missing. */
export function rankingNamesPending(state: RankingNamesState): boolean {
  return pendingTeamsOf(state).size > 0;
}

/**
 * Whether a row's name is still loading: a row with a Team waits only for that Team's roster;
 * a row without one waits for every roster unless a read roster already names it.
 */
export function rankingRowNamePending(state: RankingNamesState, row: RankingRowDto): boolean {
  const pending = pendingTeamsOf(state);
  if (pending.size === 0) return false;
  if (row.teamId !== null) return pending.has(row.teamId);
  return rankingPlayerName(state.names, row) === undefined;
}

/** Whether the competition's source can ever fill this ranking (ADR-0035). */
export function isRankingAvailable(
  { dataSource }: Pick<GetCompetitionRankingsResponse, "dataSource">,
  kind: RankingKindDto,
): boolean {
  return !dataSource?.unavailableKinds.includes(kind);
}

/** Whether at least one ranking kind can ever be produced for this competition. */
export function hasAnyAvailableRanking(
  response: Pick<GetCompetitionRankingsResponse, "dataSource">,
): boolean {
  return RANKING_KINDS.some((kind) => isRankingAvailable(response, kind));
}

export type RankingFormatters = {
  /** Null when nobody measures minutes: the wire still sends `0`. */
  readonly minutes: (value: number) => string | null;
  readonly integer: Intl.NumberFormat;
  readonly rating: Intl.NumberFormat;
  /** Per-90 rates. */
  readonly rate: Intl.NumberFormat;
  readonly percent: Intl.NumberFormat;
  readonly updatedAt: Intl.DateTimeFormat;
};

export function rankingFormatters(
  locale: string,
  dataSource?: GetCompetitionRankingsResponse["dataSource"],
): RankingFormatters {
  const integer = getNumberFormat(locale, { maximumFractionDigits: 0 });
  const timed = !dataSource?.unavailableMetrics.includes("minutes");
  return {
    integer,
    minutes: (value) => (timed ? integer.format(value) : null),
    rating: getNumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 2 }),
    rate: getNumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 2 }),
    percent: getNumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }),
    updatedAt: getDateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }),
  };
}

/** Rating is an average of EA match ratings; every other kind is a count. */
export function formatRankingValue(
  kind: RankingKindDto,
  value: number,
  formatters: RankingFormatters,
): string {
  return kind === "rating" ? formatters.rating.format(value) : formatters.integer.format(value);
}
