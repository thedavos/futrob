import type {
  CompetitionDraft,
  CompetitionMembership,
  CompetitionMembershipRepository,
  CompetitionMembershipRole,
  CompetitionRepository,
  CompetitionStatus,
} from "@futrob/competitions";
import {
  Panic,
  compareByTime,
  TIME_SORT_DIRECTION,
  type ActorId,
  type CompetitionId,
  type OrganizationId,
} from "@futrob/shared-kernel";

export class InMemoryCompetitionRepository implements CompetitionRepository {
  private readonly byId = new Map<CompetitionId, CompetitionDraft>();

  async saveDraft(draft: CompetitionDraft): Promise<CompetitionDraft> {
    this.byId.set(draft.competition.id, draft);
    return draft;
  }

  async updateDraft(draft: CompetitionDraft): Promise<CompetitionDraft | null> {
    const current = this.byId.get(draft.competition.id);
    if (
      current?.competition.organizationId !== draft.competition.organizationId ||
      current.competition.status !== "draft"
    )
      return null;
    this.byId.set(draft.competition.id, draft);
    return draft;
  }

  async publish(draft: CompetitionDraft): Promise<CompetitionDraft> {
    this.byId.set(draft.competition.id, draft);
    return draft;
  }

  async saveCover(draft: CompetitionDraft): Promise<CompetitionDraft> {
    const current = this.byId.get(draft.competition.id);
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
    this.byId.set(saved.competition.id, saved);
    return saved;
  }

  async saveExploreListing(draft: CompetitionDraft): Promise<CompetitionDraft> {
    const current = this.byId.get(draft.competition.id);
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
    this.byId.set(saved.competition.id, saved);
    return saved;
  }

  async deleteDraft(organizationId: OrganizationId, competitionId: CompetitionId) {
    const current = this.byId.get(competitionId);
    if (current?.competition.organizationId !== organizationId) return false;
    if (current.competition.status !== "draft") return false;
    return this.byId.delete(competitionId);
  }

  async changeStatus(
    draft: CompetitionDraft,
    expected: CompetitionStatus,
  ): Promise<CompetitionDraft | null> {
    const current = this.byId.get(draft.competition.id);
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
    this.byId.set(saved.competition.id, saved);
    return saved;
  }

  async findById(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
  ): Promise<CompetitionDraft | null> {
    const draft = this.byId.get(competitionId) ?? null;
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
      [...this.byId.values()].find((draft) => draft.competition.creationKey === creationKey) ?? null
    );
  }

  async findRulesByCompetitionId(competitionId: CompetitionId) {
    return this.byId.get(competitionId)?.rules ?? null;
  }

  async listByOrganization(organizationId: OrganizationId) {
    return [...this.byId.values()]
      .map((draft) => draft.competition)
      .filter((competition) => competition.organizationId === organizationId)
      .sort(compareByTime((item) => item.updatedAt, TIME_SORT_DIRECTION.desc));
  }

  async listNamesByOrganization(
    organizationId: OrganizationId,
    limit: number,
    after?: CompetitionId,
  ) {
    return [...this.byId.values()]
      .map((draft) => draft.competition)
      .filter((competition) => competition.organizationId === organizationId)
      .filter((competition) => after === undefined || competition.id > after)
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
      const draft = this.byId.get(ref.competitionId);
      if (draft?.competition.organizationId === ref.organizationId) {
        names.set(draft.competition.id, draft.competition.name);
      }
    }
    return names;
  }

  all(): readonly CompetitionDraft[] {
    return [...this.byId.values()];
  }
}

export class InMemoryCompetitionMembershipRepository implements CompetitionMembershipRepository {
  readonly rows = new Map<string, CompetitionMembership>();

  async add(membership: CompetitionMembership): Promise<CompetitionMembership> {
    const key = `${membership.competitionId}:${membership.actorId}`;
    const existing = this.rows.get(key);
    if (existing) return existing;
    this.rows.set(key, membership);
    return membership;
  }

  async updateRole(membership: CompetitionMembership): Promise<CompetitionMembership> {
    this.rows.set(`${membership.competitionId}:${membership.actorId}`, membership);
    return membership;
  }

  async findByCompetitionAndActor(
    competitionId: CompetitionId,
    actorId: ActorId,
  ): Promise<CompetitionMembership | null> {
    return this.rows.get(`${competitionId}:${actorId}`) ?? null;
  }

  async listByActor(actorId: ActorId): Promise<readonly CompetitionMembership[]> {
    return [...this.rows.values()].filter((membership) => membership.actorId === actorId);
  }

  async listForOrganizationActors(
    organizationId: OrganizationId,
    actorIds: readonly ActorId[],
  ): Promise<readonly CompetitionMembership[]> {
    if (actorIds.length === 0) return [];
    const wanted = new Set(actorIds);
    return [...this.rows.values()].filter(
      (membership) =>
        membership.organizationId === organizationId && wanted.has(membership.actorId),
    );
  }

  async listActorIdsByRole(
    organizationId: OrganizationId,
    role: CompetitionMembershipRole,
  ): Promise<readonly ActorId[]> {
    const actors = [...this.rows.values()]
      .filter(
        (membership) => membership.organizationId === organizationId && membership.role === role,
      )
      .map((membership) => membership.actorId);
    return [...new Set(actors)];
  }
}
