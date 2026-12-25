import type { ExternalReference, ProviderMatch } from "@futrob/game-data";
import type { EncounterId, OrganizationId, TeamId } from "@futrob/shared-kernel";
import type { CandidateWindow } from "../policies/candidate-window.ts";

/** Encounter a reference is read for; a manual capture is only visible to its own. */
export interface CandidateMatchScope {
  readonly organizationId: OrganizationId;
  readonly encounterId: EncounterId;
}

export interface CandidateMatchQuery extends CandidateMatchScope {
  /** Same meaning as on the Encounter snapshot: false reads manual captures. */
  readonly acceptsProviderMatches: boolean;
  readonly homeTeamId: TeamId;
  readonly awayTeamId: TeamId;
  readonly window: CandidateWindow;
}

export type CandidateMatchReadResult =
  | {
      readonly status: "ready";
      readonly matches: readonly ProviderMatch[];
    }
  | {
      readonly status: "clubs_not_connected";
      readonly sides: readonly ("home" | "away")[];
    }
  | {
      readonly status: "provider_mismatch";
    };

export interface ProviderMatchReaderPort {
  listCandidatesForEncounter(input: CandidateMatchQuery): Promise<CandidateMatchReadResult>;
  getByExternalRef(
    ref: ExternalReference,
    scope: CandidateMatchScope,
  ): Promise<ProviderMatch | null>;
}
