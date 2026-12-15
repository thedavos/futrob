import type {
  CompetitionFormatDto,
  CompetitionStatusDto,
  GetCurrentCompetitionFixtureResponse,
} from "@futrob/api-contracts";
import { competitionFixtureView, type CompetitionFixtureView } from "./competition-fixture-view.ts";
import type { FixtureGenerateContext } from "./fixture-generate-model.ts";

/** What the organizer's competition says about generating its calendar. */
export type FixtureGenerateSource = {
  readonly status: CompetitionStatusDto;
  readonly format: CompetitionFormatDto;
  readonly timeZone: string;
  /** Approved Teams, the same set the server seeds the fixture with. */
  readonly teamCount: number;
};

/** Why a calendar cannot be generated yet, or what generating it starts from. */
export type FixtureGenerateAvailability =
  | { readonly kind: "unpublished" }
  /** Paused, finished or archived: the server refuses to generate. */
  | { readonly kind: "closed" }
  | { readonly kind: "needTeams"; readonly minimum: number }
  | { readonly kind: "ready"; readonly context: FixtureGenerateContext };

/** What the calendar can show. A missing fixture is not a failed read, and a refusal is not empty. */
export type CompetitionFixturePageState =
  | { readonly kind: "loading" }
  | { readonly kind: "not_found" }
  | { readonly kind: "error"; readonly retry: () => void }
  | {
      readonly kind: "empty";
      readonly refreshFailed: boolean;
      readonly retry: () => void;
      /** Null for anyone who cannot manage the schedule, or while the competition loads. */
      readonly generate: FixtureGenerateAvailability | null;
    }
  | {
      readonly kind: "ready";
      readonly view: CompetitionFixtureView;
      readonly refreshFailed: boolean;
      readonly retry: () => void;
      /** Swiss organizer commands are offered; the server re-checks them. */
      readonly canManageSwiss: boolean;
      /** «Editar» is offered beside each Encounter; the server re-checks it. */
      readonly canEdit: boolean;
      /** Set when this actor may replace the calendar with a new generation. */
      readonly regenerate: FixtureGenerateContext | null;
    };

export function competitionFixturePageState(input: {
  readonly data: GetCurrentCompetitionFixtureResponse | undefined;
  readonly failed: boolean;
  readonly refused: boolean;
  readonly retry: () => void;
  /** Set for an actor who manages the schedule, once the competition is read. */
  readonly generate?: FixtureGenerateSource | null;
  readonly canManageSwiss?: boolean;
  readonly canEdit?: boolean;
}): CompetitionFixturePageState {
  if (input.refused) return { kind: "not_found" };
  if (input.data) {
    const view = competitionFixtureView(input.data);
    // The next version replaces the current calendar; the first is version 1.
    const generationVersion = (input.data.fixture?.generationVersion ?? 0) + 1;
    const generate = input.generate ? availability(input.generate, generationVersion) : null;
    if (!view) {
      return { kind: "empty", refreshFailed: input.failed, retry: input.retry, generate };
    }
    return {
      kind: "ready",
      view,
      refreshFailed: input.failed,
      retry: input.retry,
      canManageSwiss: (input.canManageSwiss ?? false) && view.swiss !== null,
      canEdit: input.canEdit ?? false,
      regenerate: generate?.kind === "ready" ? generate.context : null,
    };
  }
  if (input.failed) {
    return { kind: "error", retry: input.retry };
  }
  return { kind: "loading" };
}

function availability(
  source: FixtureGenerateSource,
  generationVersion: number,
): FixtureGenerateAvailability {
  if (source.status === "draft") return { kind: "unpublished" };
  if (source.status !== "published") return { kind: "closed" };
  // Groups and knockout needs two groups of two; every other format plays from two Teams.
  const minimum = source.format === "groups-knockout" ? 4 : 2;
  if (source.teamCount < minimum) return { kind: "needTeams", minimum };
  return {
    kind: "ready",
    context: {
      format: source.format,
      timeZone: source.timeZone,
      teamCount: source.teamCount,
      generationVersion,
    },
  };
}
