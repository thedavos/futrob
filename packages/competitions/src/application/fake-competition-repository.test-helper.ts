import {
  Panic,
  compareByTime,
  TIME_SORT_DIRECTION,
  type CompetitionId,
  type OrganizationId,
} from "@futrob/shared-kernel";
import type { CompetitionStatus } from "../domain/entities/competition.ts";
import type {
  CompetitionDraft,
  CompetitionRepository,
} from "../domain/ports/competition.repository.ts";

export class FakeCompetitionRepository implements CompetitionRepository {
  readonly rows = new Map<CompetitionId, CompetitionDraft>();

  constructor(drafts: readonly CompetitionDraft[] = []) {
    for (const draft of drafts) this.rows.set(draft.competition.id, draft);
  }

  async saveDraft(draft: CompetitionDraft): Promise<CompetitionDraft> {
    this.rows.set(draft.competition.id, draft);
    return draft;
  }

  async updateDraft(draft: CompetitionDraft): Promise<CompetitionDraft | null> {
    const current = this.rows.get(draft.competition.id);
    if (
      current?.competition.organizationId !== draft.competition.organizationId ||
      current.competition.status !== "draft"
    )
      return null;
    this.rows.set(draft.competition.id, draft);
    return draft;
  }

  async publish(draft: CompetitionDraft): Promise<CompetitionDraft> {
    this.rows.set(draft.competition.id, draft);
    return draft;
  }

  async saveCover(draft: CompetitionDraft): Promise<CompetitionDraft> {
    const current = this.rows.get(draft.competition.id);
    if (!current || current.competition.organizationId !== draft.competition.organizationId) {
      throw new Panic("Cannot update cover for a missing competition");
    }
    const saved = {
      ...current,
      competition: {
        ...current.competition,
        cover: draft.competition.cover,
        updatedAt: draft.competition.updatedAt,
      },
    };
    this.rows.set(saved.competition.id, saved);
    return saved;
  }

  async saveExploreListing(draft: CompetitionDraft): Promise<CompetitionDraft> {
    const current = this.rows.get(draft.competition.id);
    if (!current || current.competition.organizationId !== draft.competition.organizationId) {
      throw new Panic("Cannot update the Explore listing of a missing competition");
    }
    const saved = {
      ...current,
      competition: {
        ...current.competition,
        exploreListing: draft.competition.exploreListing,
        updatedAt: draft.competition.updatedAt,
      },
    };
    this.rows.set(saved.competition.id, saved);
    return saved;
  }

  async changeStatus(
    draft: CompetitionDraft,
    expected: CompetitionStatus,
  ): Promise<CompetitionDraft | null> {
    const current = this.rows.get(draft.competition.id);
    if (
      !current ||
      current.competition.organizationId !== draft.competition.organizationId ||
      current.competition.status !== expected
    )
      return null;
    const saved = {
      ...current,
      competition: {
        ...current.competition,
        status: draft.competition.status,
        updatedAt: draft.competition.updatedAt,
      },
    };
    this.rows.set(saved.competition.id, saved);
    return saved;
  }

  async deleteDraft(organizationId: OrganizationId, competitionId: CompetitionId) {
    const current = this.rows.get(competitionId);
    if (current?.competition.organizationId !== organizationId) return false;
    if (current.competition.status !== "draft") return false;
    return this.rows.delete(competitionId);
  }

  async findById(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
  ): Promise<CompetitionDraft | null> {
    const draft = this.rows.get(competitionId) ?? null;
    return draft?.competition.organizationId === organizationId ? draft : null;
  }

  async findByIds(
    refs: readonly {
      readonly organizationId: OrganizationId;
      readonly competitionId: CompetitionId;
    }[],
  ): Promise<ReadonlyMap<CompetitionId, CompetitionDraft>> {
    const found = new Map<CompetitionId, CompetitionDraft>();
    for (const ref of refs) {
      const draft = await this.findById(ref.organizationId, ref.competitionId);
      if (draft) found.set(draft.competition.id, draft);
    }
    return found;
  }

  async findByCreationKey(creationKey: string): Promise<CompetitionDraft | null> {
    return (
      [...this.rows.values()].find((draft) => draft.competition.creationKey === creationKey) ?? null
    );
  }

  async findRulesByCompetitionId(competitionId: CompetitionId) {
    return this.rows.get(competitionId)?.rules ?? null;
  }

  async listByOrganization(organizationId: OrganizationId) {
    return [...this.rows.values()]
      .map((draft) => draft.competition)
      .filter((competition) => competition.organizationId === organizationId)
      .sort(compareByTime((item) => item.updatedAt, TIME_SORT_DIRECTION.desc));
  }

  async listNamesByOrganization(organizationId: OrganizationId, limit: number) {
    return [...this.rows.values()]
      .map((draft) => draft.competition)
      .filter((competition) => competition.organizationId === organizationId)
      .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0))
      .slice(0, limit)
      .map((competition) => ({ id: competition.id, name: competition.name }));
  }

  async findNamesByIds(
    refs: readonly {
      readonly organizationId: OrganizationId;
      readonly competitionId: CompetitionId;
    }[],
  ): Promise<ReadonlyMap<CompetitionId, string>> {
    const names = new Map<CompetitionId, string>();
    for (const ref of refs) {
      const draft = this.rows.get(ref.competitionId);
      if (draft?.competition.organizationId === ref.organizationId) {
        names.set(draft.competition.id, draft.competition.name);
      }
    }
    return names;
  }

  all(): readonly CompetitionDraft[] {
    return [...this.rows.values()];
  }
}
