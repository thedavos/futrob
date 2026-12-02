import type { CompetitionId, OrganizationId } from "@futrob/shared-kernel";
import type { Competition, CompetitionStatus } from "../entities/competition.ts";
import type { CompetitionRules } from "../entities/competition-rules.ts";

export interface CompetitionDraft {
  readonly competition: Competition;
  readonly rules: CompetitionRules;
}

export interface CompetitionRepository {
  saveDraft(draft: CompetitionDraft): Promise<CompetitionDraft>;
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
  findByCreationKey(creationKey: string): Promise<CompetitionDraft | null>;
  findRulesByCompetitionId(competitionId: CompetitionId): Promise<CompetitionRules | null>;
  listByOrganization(organizationId: OrganizationId): Promise<Competition[]>;
  listNamesByOrganization(
    organizationId: OrganizationId,
    limit: number,
  ): Promise<readonly { readonly id: CompetitionId; readonly name: string }[]>;
}
