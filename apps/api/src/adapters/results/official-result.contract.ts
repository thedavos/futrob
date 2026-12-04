import { randomUUID } from "node:crypto";
import { asTeamId } from "@futrob/shared-kernel";
import { describe, expect, it } from "vite-plus/test";
import {
  buildProviderSlot,
  buildResult,
  newActorId,
  newEncounterId,
  type SelectionContractHarness,
} from "./official-selection.fixtures.ts";

export function defineOfficialResultContract(
  name: string,
  create: () => Promise<SelectionContractHarness>,
): void {
  describe(`${name}: official results`, () => {
    it("never overwrites an official result revision", async () => {
      const harness = await create();
      const [tenant] = harness.tenants;
      const encounterId = newEncounterId();
      const actorId = newActorId();
      await harness.seedActors(actorId);
      const original = buildResult(tenant, encounterId, actorId, {
        selectionId: "selection-1",
        proposalId: "proposal-1",
        approvalBasis: "team_agreement",
      });
      await expect(harness.results.append(original)).resolves.toEqual(original);

      const competing = buildResult(tenant, encounterId, actorId, {
        approvalBasis: "operator_resolution",
        slots: [],
      });
      await expect(harness.results.append(competing)).rejects.toThrow();
      await expect(harness.results.findById(original.id)).resolves.toEqual(original);
      await expect(harness.results.listByEncounter(encounterId)).resolves.toEqual([original]);

      // A revision approved with frozen team attribution keeps it; `original` predates it.
      const next = buildResult(tenant, encounterId, actorId, {
        revision: 2,
        slots: [{ ...buildProviderSlot(), homeTeamId: asTeamId("team-home"), awayTeamId: null }],
      });
      await harness.results.append(next);
      await expect(harness.results.findLatestByEncounter(encounterId)).resolves.toEqual(next);
      await expect(harness.results.findApprovedByEncounter(encounterId)).resolves.toEqual(next);
      await expect(harness.results.listByCompetition(tenant.competitionId)).resolves.toEqual(
        expect.arrayContaining([original, next]),
      );
    });

    it("markVoided flips only the status and keeps the snapshot", async () => {
      const harness = await create();
      const [tenant] = harness.tenants;
      const encounterId = newEncounterId();
      const actorId = newActorId();
      await harness.seedActors(actorId);
      const original = buildResult(tenant, encounterId, actorId, {
        selectionId: "selection-1",
        proposalId: "proposal-1",
        approvalBasis: "operator_resolution",
      });
      await harness.results.append(original);

      const voided = await harness.results.markVoided(original.id);
      expect(voided).toEqual({ ...original, status: "voided" });
      await expect(harness.results.findById(original.id)).resolves.toEqual(voided);
      await expect(harness.results.findApprovedByEncounter(encounterId)).resolves.toBeNull();
      await expect(harness.results.markVoided(original.id)).resolves.toEqual(voided);
      await expect(harness.results.markVoided(`missing-${randomUUID()}`)).resolves.toBeNull();
    });

    it("reads results without negotiation metadata as null fields", async () => {
      const harness = await create();
      const [tenant] = harness.tenants;
      const encounterId = newEncounterId();
      const actorId = newActorId();
      await harness.seedActors(actorId);
      const {
        selectionId: _s,
        proposalId: _p,
        approvalBasis: _a,
        administrativeDecision: _d,
        ...legacy
      } = buildResult(tenant, encounterId, actorId);
      await harness.results.append(legacy);

      await expect(harness.results.findById(legacy.id)).resolves.toMatchObject({
        selectionId: null,
        proposalId: null,
        approvalBasis: null,
        administrativeDecision: null,
      });
    });

    it("keeps an administrative result with its decision and the source of each slot", async () => {
      const harness = await create();
      const [tenant] = harness.tenants;
      const encounterId = newEncounterId();
      const actorId = newActorId();
      await harness.seedActors(actorId);
      const provider = buildProviderSlot();
      const administrative = buildResult(tenant, encounterId, actorId, {
        selectionId: "selection-1",
        proposalId: null,
        approvalBasis: "administrative",
        administrativeDecision: { kind: "walkover", winningTeamId: asTeamId("team-home") },
        slots: [
          { ...provider, homeTeamId: asTeamId("team-home"), awayTeamId: asTeamId("team-away") },
          {
            officialSlot: 2,
            source: "administrative",
            homeTeamId: asTeamId("team-home"),
            awayTeamId: asTeamId("team-away"),
            homeGoals: 3,
            awayGoals: 0,
            occurredAt: provider.occurredAt,
            players: [],
          },
        ],
      });
      await harness.results.append(administrative);

      await expect(harness.results.findById(administrative.id)).resolves.toEqual(administrative);
      const manual = buildResult(tenant, encounterId, actorId, {
        revision: 2,
        approvalBasis: "administrative",
        administrativeDecision: { kind: "manual_result", winningTeamId: null },
      });
      await harness.results.append(manual);
      await expect(harness.results.findById(manual.id)).resolves.toEqual(manual);
    });
  });
}
