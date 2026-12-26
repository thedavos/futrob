import type { CompetitionId, OrganizationId } from "@futrob/shared-kernel";
import type { Competition, CompetitionStatus } from "../entities/competition.ts";
import type { CompetitionRules } from "../entities/competition-rules.ts";

export interface CompetitionDraft {
  readonly competition: Competition;
  readonly rules: CompetitionRules;
}

export interface CompetitionRepository {
  saveDraft(draft: CompetitionDraft): Promise<CompetitionDraft>;
  /**
   * Compare-and-set edit: persists the draft's structure only while the stored competition is
   * still a `draft` in its organization. Returns `null` when it was deleted or left draft, so a
   * stale edit never restores a deleted draft.
   */
  updateDraft(draft: CompetitionDraft): Promise<CompetitionDraft | null>;
  publish?(draft: CompetitionDraft): Promise<CompetitionDraft>;
  /** Persists only the cover, preserving the current structure and status. */
  saveCover(draft: CompetitionDraft): Promise<CompetitionDraft>;
  /** Persists only the Explore listing, preserving the current structure and status. */
  saveExploreListing(draft: CompetitionDraft): Promise<CompetitionDraft>;
  /**
   * Compare-and-set status transition. Persists `draft.competition.status` only while the
   * stored status still equals `expected`; returns `null` when another writer won.
   */
  changeStatus(
    draft: CompetitionDraft,
    expected: CompetitionStatus,
  ): Promise<CompetitionDraft | null>;
  /**
   * Compare-and-delete: removes the competition only while it is still a `draft` in
   * `organizationId`. Returns `false` when it no longer is one.
   */
  deleteDraft(organizationId: OrganizationId, competitionId: CompetitionId): Promise<boolean>;
  findById(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
  ): Promise<CompetitionDraft | null>;
  /** Batch `findById`: refs without a competition in that organization are absent from the map. */
  findByIds(
    refs: readonly {
      readonly organizationId: OrganizationId;
      readonly competitionId: CompetitionId;
    }[],
  ): Promise<ReadonlyMap<CompetitionId, CompetitionDraft>>;
  findByCreationKey(creationKey: string): Promise<CompetitionDraft | null>;
  findRulesByCompetitionId(competitionId: CompetitionId): Promise<CompetitionRules | null>;
  listByOrganization(organizationId: OrganizationId): Promise<Competition[]>;
  /** Ordered by id; `after` continues past the last id of the previous page. */
  listNamesByOrganization(
    organizationId: OrganizationId,
    limit: number,
    after?: CompetitionId,
  ): Promise<readonly { readonly id: CompetitionId; readonly name: string }[]>;
  /** Resolves competition names in batch scoped by `(organizationId, competitionId)`. */
  findNamesByIds(
    refs: readonly {
      readonly organizationId: OrganizationId;
      readonly competitionId: CompetitionId;
    }[],
  ): Promise<ReadonlyMap<CompetitionId, string>>;
}
