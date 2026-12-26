import type { StatisticsDataSourceDto } from "@futrob/api-contracts";
import type { TeamStatsRow } from "./competition-team-stats-model.ts";

/** Team display names keyed by `teamId`, from the competition team list. */
export type TeamNames = Readonly<Record<string, string>>;

/** Team names load from a separate list; the figures stay usable if that list fails. */
export type TeamNamesState =
  | { readonly kind: "loading" }
  | {
      readonly kind: "ready";
      readonly names: TeamNames;
      /** Cached names kept after a recoverable refresh failure. */
      readonly refreshFailed: { readonly retry: () => void } | null;
    }
  | {
      readonly kind: "error";
      /** `denied`: the list was refused (401/403/404), so no labels are kept. */
      readonly reason: "denied" | "load";
      readonly retry: () => void;
    };

export type CompetitionTeamStatsState =
  | { readonly kind: "loading" }
  | { readonly kind: "forbidden" }
  | { readonly kind: "not_found" }
  | { readonly kind: "error"; readonly reason: "load" | "access"; readonly retry: () => void }
  | {
      readonly kind: "ready";
      readonly teams: readonly TeamStatsRow[];
      /** Absent from an older API. */
      readonly dataSource?: StatisticsDataSourceDto;
      /** Cached figures kept after a failed refresh. */
      readonly refreshFailed: { readonly retry: () => void } | null;
    };
