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
      const others = [newEncounterId(), encounterId];
      await expect(harness.results.hasApprovedAmong(others)).resolves.toBe(true);
      await expect(harness.results.hasApprovedAmong([newEncounterId()])).resolves.toBe(false);
      await expect(harness.results.hasApprovedAmong([])).resolves.toBe(false);

      const voided = await harness.results.markVoided(original.id);
      expect(voided).toEqual({ ...original, status: "voided" });
      await expect(harness.results.findById(original.id)).resolves.toEqual(voided);
      await expect(harness.results.findApprovedByEncounter(encounterId)).resolves.toBeNull();
      await expect(harness.results.hasApprovedAmong(others)).resolves.toBe(false);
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

      await expect(harness.results.hasApprovedAmong([encounterId])).resolves.toBe(true);
      await expect(harness.results.findById(administrative.id)).resolves.toEqual(administrative);
      const manual = buildResult(tenant, encounterId, actorId, {
        revision: 2,
        approvalBasis: "administrative",
        administrativeDecision: { kind: "manual_result", winningTeamId: null },
      });
      await harness.results.append(manual);
      await expect(harness.results.findById(manual.id)).resolves.toEqual(manual);
    });

    it("projects lightweight score summaries without player arrays and excludes voided rows", async () => {
      const harness = await create();
      const [tenant, otherTenant] = harness.tenants;
      const approvedEncounter = newEncounterId();
      const voidedEncounter = newEncounterId();
      const otherOrgEncounter = newEncounterId();
      const actorId = newActorId();
      await harness.seedActors(actorId);

      const provider = buildProviderSlot();
      const approved = buildResult(tenant, approvedEncounter, actorId, {
        revision: 2,
        approvalBasis: "administrative",
        administrativeDecision: { kind: "walkover", winningTeamId: asTeamId("team-home") },
        slots: [
          {
            ...provider,
            officialSlot: 1,
            homeTeamId: asTeamId("team-home"),
            awayTeamId: asTeamId("team-away"),
            homeGoals: 2,
            awayGoals: 1,
            players: [
              {
                externalPlayerId: "ea-player-1",
                displayName: "Striker",
                externalClubId: provider.homeExternalClubId,
                position: "forward",
                minutesPlayed: 90,
                goals: 2,
                assists: 0,
                shots: 4,
                passAttempts: 20,
                passesMade: 18,
                tackleAttempts: 1,
                tacklesMade: 1,
                saves: 0,
                yellowCards: 0,
                redCards: 0,
                isMvp: true,
                rating: 8.9,
              },
            ],
          },
          {
            officialSlot: 2,
            source: "administrative",
            homeTeamId: asTeamId("team-away"),
            awayTeamId: asTeamId("team-home"),
            homeGoals: 0,
            awayGoals: 3,
            occurredAt: provider.occurredAt,
            players: [],
          },
        ],
      });
      const voided = buildResult(tenant, voidedEncounter, actorId, {
        slots: [
          { ...provider, homeTeamId: asTeamId("team-home"), awayTeamId: asTeamId("team-away") },
        ],
      });
      const foreign = buildResult(otherTenant, otherOrgEncounter, actorId);

      await harness.results.append(approved);
      await harness.results.append(voided);
      await harness.results.markVoided(voided.id);
      await harness.results.append(foreign);

      const scores = await harness.results.listScoresByCompetition(
        tenant.competitionId,
        tenant.organizationId,
      );
      const match = scores.find((row) => row.encounterId === approvedEncounter);
      expect(match).toEqual({
        encounterId: approvedEncounter,
        revision: 2,
        status: "approved",
        administrativeDecision: { kind: "walkover", winningTeamId: asTeamId("team-home") },
        slots: [
          {
            officialSlot: 1,
            homeTeamId: asTeamId("team-home"),
            awayTeamId: asTeamId("team-away"),
            homeGoals: 2,
            awayGoals: 1,
          },
          {
            officialSlot: 2,
            homeTeamId: asTeamId("team-away"),
            awayTeamId: asTeamId("team-home"),
            homeGoals: 0,
            awayGoals: 3,
          },
        ],
      });
      expect(match?.slots.every((slot) => !("players" in slot))).toBe(true);
      expect(scores.some((row) => row.encounterId === voidedEncounter)).toBe(false);
      expect(scores.some((row) => row.encounterId === otherOrgEncounter)).toBe(false);
      const history = await harness.results.listScoresByCompetition(
        tenant.competitionId,
        tenant.organizationId,
        { includeVoided: true },
      );
      expect(history.find((row) => row.encounterId === voidedEncounter)?.status).toBe("voided");
      expect(history.some((row) => row.encounterId === otherOrgEncounter)).toBe(false);
    });
  });
}
