import {
  replaceEncounter,
  withoutRounds,
  withRoundEncounters,
  type ActiveEncounterPlacement,
  type FixturePlan,
  type FixturePlanRepository,
  type FixtureStage,
} from "@futrob/scheduling";
import type { CompetitionId, EncounterId, OrganizationId, TeamId } from "@futrob/shared-kernel";
import {
  orderedPairedEncounters,
  type PairedEncounterReader,
} from "@/application/scheduling/paired-encounters.ts";
import { versionKey } from "./fixture-plan-rows.ts";

export class InMemoryFixturePlanRepository implements FixturePlanRepository, PairedEncounterReader {
  readonly rows = new Map<string, FixturePlan>();
  private readonly generationVersions = new Map<string, string>();

  async findByGenerationVersion(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
    generationVersion: number,
  ): Promise<FixturePlan | null> {
    const id = this.generationVersions.get(
      versionKey(organizationId, competitionId, generationVersion),
    );
    return id ? (this.rows.get(id) ?? null) : null;
  }

  async findById(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
    fixturePlanId: string,
  ): Promise<FixturePlan | null> {
    const plan = this.rows.get(fixturePlanId) ?? null;
    return plan?.organizationId === organizationId && plan.competitionId === competitionId
      ? plan
      : null;
  }

  async listActive(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
  ): Promise<FixturePlan[]> {
    return [...this.rows.values()].filter(
      (plan) =>
        plan.organizationId === organizationId &&
        plan.competitionId === competitionId &&
        plan.status === "active",
    );
  }

  async listActivePairedEncounters(
    input: Parameters<PairedEncounterReader["listActivePairedEncounters"]>[0],
  ) {
    const plans = await this.listActive(input.organizationId, input.competitionId);
    return orderedPairedEncounters(plans, input.after).slice(0, input.limit);
  }

  async listActiveTeamIds(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
  ): Promise<readonly TeamId[]> {
    const plans = await this.listActive(organizationId, competitionId);
    return [
      ...new Set(
        plans
          .flatMap((plan) => plan.stages)
          .flatMap((stage) => stage.rounds)
          .flatMap((round) => round.encounters)
          .flatMap((encounter) => [encounter.home, encounter.away])
          .flatMap((slot) => (slot.kind === "team" ? [slot.teamId] : [])),
      ),
    ];
  }

  async findActiveEncounterPlacement(input: {
    readonly organizationId: OrganizationId;
    readonly competitionId: CompetitionId;
    readonly encounterId: EncounterId;
  }): Promise<ActiveEncounterPlacement | null> {
    const plans = (await this.listActive(input.organizationId, input.competitionId)).sort(
      (left, right) => left.generationVersion - right.generationVersion,
    );
    for (const plan of plans) {
      const total = plan.stages.reduce((sum, stage) => sum + stage.rounds.length, 0);
      for (const stage of plan.stages) {
        for (const round of stage.rounds) {
          const encounter = round.encounters.find(
            (candidate) => candidate.id === input.encounterId,
          );
          if (encounter) {
            return {
              roundNumber: round.number,
              totalRounds: total > 0 ? total : null,
              resolutionMode: encounter.series?.resolutionMode ?? null,
            };
          }
        }
      }
    }
    return null;
  }

  async findActiveStageKind(
    input: Parameters<FixturePlanRepository["findActiveStageKind"]>[0],
  ): Promise<FixtureStage["kind"] | null> {
    const plans = await this.listActive(input.organizationId, input.competitionId);
    const stages = plans.flatMap((plan) => plan.stages);
    return stages.find((stage) => stage.id === input.stageId)?.kind ?? null;
  }

  async containsEncounter(
    input: Parameters<FixturePlanRepository["containsEncounter"]>[0],
  ): Promise<boolean> {
    for (const plan of this.rows.values()) {
      if (
        plan.organizationId !== input.organizationId ||
        plan.competitionId !== input.competitionId
      ) {
        continue;
      }
      if (
        plan.stages.some((stage) =>
          stage.rounds.some((round) =>
            round.encounters.some((encounter) => encounter.id === input.encounterId),
          ),
        )
      ) {
        return true;
      }
    }
    return false;
  }

  async save(
    plan: FixturePlan,
  ): Promise<{ readonly plan: FixturePlan; readonly created: boolean }> {
    const key = versionKey(plan.organizationId, plan.competitionId, plan.generationVersion);
    const existingId = this.generationVersions.get(key);
    if (existingId) {
      const existing = this.rows.get(existingId);
      if (!existing) throw new Error("Fixture generation version mapped to missing plan");
      return { plan: existing, created: false };
    }
    this.rows.set(plan.id, plan);
    this.generationVersions.set(key, plan.id);
    return { plan, created: true };
  }

  async updateEncounter(
    input: Parameters<FixturePlanRepository["updateEncounter"]>[0],
  ): Promise<FixturePlan | null> {
    const existing = await this.findById(
      input.organizationId,
      input.competitionId,
      input.fixturePlanId,
    );
    if (!existing || existing.revision !== input.revision) return null;
    const updated = {
      ...replaceEncounter(existing, input.encounter),
      revision: existing.revision + 1,
    };
    this.rows.set(updated.id, updated);
    return updated;
  }

  private async write(
    input: {
      readonly organizationId: OrganizationId;
      readonly competitionId: CompetitionId;
      readonly fixturePlanId: string;
      readonly revision: number;
    },
    change: (plan: FixturePlan) => FixturePlan,
  ): Promise<FixturePlan | null> {
    const existing = await this.findById(
      input.organizationId,
      input.competitionId,
      input.fixturePlanId,
    );
    if (!existing || existing.revision !== input.revision) return null;
    const updated = { ...change(existing), revision: existing.revision + 1 };
    this.rows.set(updated.id, updated);
    return updated;
  }

  replaceRoundEncounters(
    input: Parameters<FixturePlanRepository["replaceRoundEncounters"]>[0],
  ): Promise<FixturePlan | null> {
    return this.write(input, (plan) => withRoundEncounters(plan, input.roundId, input.encounters));
  }

  removeRounds(
    input: Parameters<FixturePlanRepository["removeRounds"]>[0],
  ): Promise<FixturePlan | null> {
    return this.write(input, (plan) => withoutRounds(plan, input.roundIds));
  }

  setWithdrawnTeams(
    input: Parameters<FixturePlanRepository["setWithdrawnTeams"]>[0],
  ): Promise<FixturePlan | null> {
    return this.write(input, (plan) => ({ ...plan, withdrawnTeamIds: input.teamIds }));
  }

  async markSuperseded(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
    exceptPlanId: string,
  ): Promise<void> {
    for (const [id, plan] of this.rows) {
      if (
        plan.organizationId !== organizationId ||
        plan.competitionId !== competitionId ||
        plan.id === exceptPlanId ||
        plan.status !== "active"
      ) {
        continue;
      }
      this.rows.set(id, { ...plan, status: "superseded" });
    }
  }
}
