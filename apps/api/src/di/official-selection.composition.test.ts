import { describe, expect, it, vi } from "vite-plus/test";
import { InMemoryProviderMatchRepository } from "@/adapters/game-data/persistence/in-memory.repository.ts";
import {
  AWAY,
  AWAY_CAPTAIN,
  AWAY_PLAYER,
  COMPETITION,
  ENCOUNTER,
  HOME,
  HOME_CAPTAIN,
  OPERATOR,
  ORG,
  STAFF,
  seedComposition,
  slot,
} from "./official-selection.composition.fixture.ts";

const seed = () =>
  seedComposition({ pool: undefined, matches: new InMemoryProviderMatchRepository() });

describe("official selection composition (real resolver, in-memory stores)", () => {
  it("projects statistics exactly once, only when a command approves a result", async () => {
    const { modules, project } = await seed();
    const { officialSelection: selection } = modules;

    const proposed = await selection.propose.execute({
      actorId: HOME_CAPTAIN,
      organizationId: ORG,
      encounterId: ENCOUNTER,
      actingTeamId: HOME,
      selections: slot("m-1"),
      expectedVersion: 0,
      commandKey: "propose",
    });
    if (!proposed.isOk()) throw new Error(`propose failed: ${proposed.error.code}`);
    expect(project).not.toHaveBeenCalled();

    const confirmInput = {
      actorId: AWAY_CAPTAIN,
      organizationId: ORG,
      encounterId: ENCOUNTER,
      actingTeamId: AWAY,
      proposalId: proposed.value.proposal!.id,
      expectedVersion: 1,
      commandKey: "confirm",
    };
    const confirmed = await selection.confirm.execute(confirmInput);
    expect(confirmed.isOk() && confirmed.value.selection.status).toBe("approved");
    expect(project).toHaveBeenCalledTimes(1);
    expect(project).toHaveBeenCalledWith({
      officialResultId: confirmed.isOk() ? confirmed.value.approvedResult?.id : "",
    });

    const replay = await selection.confirm.execute(confirmInput);
    expect(replay.isOk() && replay.value.replayed).toBe(true);
    expect(project).toHaveBeenCalledTimes(1);
    expect(await modules.results.results.listByEncounter(ENCOUNTER)).toHaveLength(1);
  });

  it("does not project for proposals, rejections, reviews or a return to selection", async () => {
    const { modules, project } = await seed();
    const { officialSelection: selection } = modules;
    const proposed = await selection.propose.execute({
      actorId: HOME_CAPTAIN,
      organizationId: ORG,
      encounterId: ENCOUNTER,
      actingTeamId: HOME,
      selections: slot("m-1"),
      expectedVersion: 0,
      commandKey: "propose",
    });
    if (!proposed.isOk()) throw new Error("propose failed");
    const rejected = await selection.reject.execute({
      actorId: AWAY_CAPTAIN,
      organizationId: ORG,
      encounterId: ENCOUNTER,
      actingTeamId: AWAY,
      proposalId: proposed.value.proposal!.id,
      expectedVersion: 1,
      reason: "Wrong match",
      commandKey: "reject",
    });
    expect(rejected.isOk() && rejected.value.selection.status).toBe("disputed");
    const reviewed = await selection.reviewDispute.execute({
      actorId: OPERATOR,
      organizationId: ORG,
      encounterId: ENCOUNTER,
      expectedVersion: 2,
      commandKey: "review",
    });
    expect(reviewed.isOk() && reviewed.value.selection.status).toBe("organizer_review");
    const returned = await selection.resolveDispute.execute({
      actorId: OPERATOR,
      organizationId: ORG,
      encounterId: ENCOUNTER,
      expectedVersion: 3,
      decision: { type: "return_to_selection" },
      reason: "Start over",
      commandKey: "return",
    });
    expect(returned.isOk() && returned.value.selection.status).toBe("selection_in_progress");
    expect(project).not.toHaveBeenCalled();
    expect(await modules.results.results.listByEncounter(ENCOUNTER)).toHaveLength(0);
  });

  it("projects an equivalent alternative once and preserves its replay", async () => {
    const { modules, project } = await seed();
    const proposed = await modules.officialSelection.propose.execute({
      actorId: HOME_CAPTAIN,
      organizationId: ORG,
      encounterId: ENCOUNTER,
      actingTeamId: HOME,
      selections: slot("m-1"),
      expectedVersion: 0,
      commandKey: "propose",
    });
    if (!proposed.isOk()) throw new Error("propose failed");
    const input = {
      actorId: AWAY_CAPTAIN,
      organizationId: ORG,
      encounterId: ENCOUNTER,
      actingTeamId: AWAY,
      proposalId: proposed.value.proposal!.id,
      expectedVersion: 1,
      selections: slot("m-1"),
      reason: "The same match evidence",
      commandKey: "equivalent-alternative",
    };
    const alternative = await modules.officialSelection.proposeAlternative.execute(input);
    expect(alternative.isOk() && alternative.value.approvedResult?.approvalBasis).toBe(
      "team_agreement",
    );
    const replay = await modules.officialSelection.proposeAlternative.execute(input);
    expect(replay.isOk() && replay.value.replayed).toBe(true);
    expect(project).toHaveBeenCalledTimes(1);
    expect(await modules.results.results.listByEncounter(ENCOUNTER)).toHaveLength(1);
  });

  it("resolves a dispute as an operator and projects the approval", async () => {
    const { modules, project } = await seed();
    const { officialSelection: selection } = modules;
    const proposed = await selection.propose.execute({
      actorId: HOME_CAPTAIN,
      organizationId: ORG,
      encounterId: ENCOUNTER,
      actingTeamId: HOME,
      selections: slot("m-1"),
      expectedVersion: 0,
      commandKey: "propose",
    });
    if (!proposed.isOk()) throw new Error("propose failed");
    const alternative = await selection.proposeAlternative.execute({
      actorId: AWAY_CAPTAIN,
      organizationId: ORG,
      encounterId: ENCOUNTER,
      actingTeamId: AWAY,
      proposalId: proposed.value.proposal!.id,
      expectedVersion: 1,
      selections: slot("m-2"),
      reason: "It was the second one",
      commandKey: "alternative",
    });
    if (!alternative.isOk()) throw new Error("alternative failed");
    await selection.reviewDispute.execute({
      actorId: OPERATOR,
      organizationId: ORG,
      encounterId: ENCOUNTER,
      expectedVersion: 2,
      commandKey: "review",
    });
    const resolved = await selection.resolveDispute.execute({
      actorId: OPERATOR,
      organizationId: ORG,
      encounterId: ENCOUNTER,
      expectedVersion: 3,
      decision: { type: "approve_proposal", proposalId: alternative.value.proposal!.id },
      reason: "Evidence checked",
      commandKey: "resolve",
    });
    expect(resolved.isOk() && resolved.value.approvedResult?.approvalBasis).toBe(
      "operator_resolution",
    );
    expect(project).toHaveBeenCalledTimes(1);
  });

  it("uses the real resolver: a player, staff without a grant and a spoofed team are denied", async () => {
    const { modules } = await seed();
    const { officialSelection: selection } = modules;
    const proposed = await selection.propose.execute({
      actorId: HOME_CAPTAIN,
      organizationId: ORG,
      encounterId: ENCOUNTER,
      actingTeamId: HOME,
      selections: slot("m-1"),
      expectedVersion: 0,
      commandKey: "propose",
    });
    if (!proposed.isOk()) throw new Error("propose failed");
    const base = {
      organizationId: ORG,
      encounterId: ENCOUNTER,
      actingTeamId: AWAY,
      proposalId: proposed.value.proposal!.id,
      expectedVersion: 1,
    };
    const attempts = [
      await selection.confirm.execute({ ...base, actorId: AWAY_PLAYER, commandKey: "p" }),
      await selection.confirm.execute({ ...base, actorId: STAFF, commandKey: "s" }),
      await selection.confirm.execute({ ...base, actorId: HOME_CAPTAIN, commandKey: "h" }),
      await selection.confirm.execute({ ...base, actorId: OPERATOR, commandKey: "o" }),
    ];
    expect(attempts.map((attempt) => attempt.isErr() && attempt.error.code)).toEqual([
      "results.official_selection_forbidden",
      "results.official_selection_forbidden",
      "results.official_selection_forbidden",
      "results.official_selection_forbidden",
    ]);
    expect(await modules.results.results.listByEncounter(ENCOUNTER)).toHaveLength(0);

    const view = await selection.get.execute({
      actorId: AWAY_CAPTAIN,
      organizationId: ORG,
      encounterId: ENCOUNTER,
      actingTeamId: AWAY,
    });
    expect(view.isOk() && view.value.allowedActions).toContain("confirm");
  });

  it("surfaces a projection failure instead of hiding an approval", async () => {
    const { modules, project } = await seed();
    project.mockResolvedValueOnce({
      isOk: () => false,
      error: new Error("projection exploded"),
    } as never);
    const proposed = await modules.officialSelection.propose.execute({
      actorId: HOME_CAPTAIN,
      organizationId: ORG,
      encounterId: ENCOUNTER,
      actingTeamId: HOME,
      selections: slot("m-1"),
      expectedVersion: 0,
      commandKey: "propose",
    });
    if (!proposed.isOk()) throw new Error("propose failed");
    await expect(
      modules.officialSelection.confirm.execute({
        actorId: AWAY_CAPTAIN,
        organizationId: ORG,
        encounterId: ENCOUNTER,
        actingTeamId: AWAY,
        proposalId: proposed.value.proposal!.id,
        expectedVersion: 1,
        commandKey: "confirm",
      }),
    ).rejects.toThrow("projection exploded");
  });

  describe("administrative results (#356)", () => {
    const walkover = (commandKey: string, expectedVersion = 0) => ({
      actorId: OPERATOR,
      organizationId: ORG,
      encounterId: ENCOUNTER,
      expectedVersion,
      commandKey,
      kind: "walkover" as const,
      winningTeamId: HOME,
      slots: [{ officialSlot: 1, source: "administrative" as const, homeGoals: 3, awayGoals: 0 }],
      reason: "El visitante no se presentó",
      confirmed: true,
    });

    it("approves a walkover without a selection, projects it once and replays it", async () => {
      const { modules, project } = await seed();
      const input = walkover("walkover");
      const recorded = await modules.officialSelection.recordAdministrativeResult.execute(input);
      if (!recorded.isOk()) throw new Error(`record failed: ${recorded.error.code}`);
      expect(recorded.value.selection.status).toBe("approved");
      expect(recorded.value.approvedResult).toMatchObject({
        approvalBasis: "administrative",
        proposalId: null,
        administrativeDecision: { kind: "walkover", winningTeamId: HOME },
      });
      expect(project).toHaveBeenCalledTimes(1);

      const replay = await modules.officialSelection.recordAdministrativeResult.execute(input);
      expect(replay.isOk() && replay.value.replayed).toBe(true);
      expect(project).toHaveBeenCalledTimes(1);
      expect(await modules.results.results.listByEncounter(ENCOUNTER)).toHaveLength(1);
    });

    it("denies captains, players and staff without the approve grant", async () => {
      const { modules, project } = await seed();
      const attempts = await Promise.all(
        [HOME_CAPTAIN, AWAY_PLAYER, STAFF].map((actorId, index) =>
          modules.officialSelection.recordAdministrativeResult.execute({
            ...walkover(`denied-${index}`),
            actorId,
          }),
        ),
      );
      expect(attempts.map((attempt) => attempt.isErr() && attempt.error.code)).toEqual([
        "results.official_result_forbidden",
        "results.official_result_forbidden",
        "results.official_result_forbidden",
      ]);
      expect(project).not.toHaveBeenCalled();
      expect(await modules.results.results.listByEncounter(ENCOUNTER)).toHaveLength(0);
    });

    it("rejects an unconfirmed decision and a winner the score contradicts", async () => {
      const { modules } = await seed();
      const unconfirmed = await modules.officialSelection.recordAdministrativeResult.execute({
        ...walkover("unconfirmed"),
        confirmed: false,
      });
      expect(unconfirmed.isErr() && unconfirmed.error.code).toBe(
        "results.administrative_confirmation_required",
      );
      const contradicted = await modules.officialSelection.recordAdministrativeResult.execute({
        ...walkover("contradicted"),
        winningTeamId: AWAY,
      });
      expect(contradicted.isErr() && contradicted.error.code).toBe(
        "results.administrative_result_invalid",
      );
    });

    it("leaves a result approved after an empty void lookup until the operator retries", async () => {
      const { modules } = await seed();
      const repo = modules.results.results;
      const read = repo.findLatestByEncounter.bind(repo);
      vi.spyOn(repo, "findLatestByEncounter").mockImplementationOnce(async (encounterId) => {
        const snapshot = await read(encounterId);
        const recorded = await modules.officialSelection.recordAdministrativeResult.execute(
          walkover("walkover"),
        );
        if (recorded.isErr()) throw recorded.error;
        return snapshot;
      });

      const input = { actorId: OPERATOR, encounterId: ENCOUNTER };
      const first = await modules.voidOfficialResultAndUnproject.execute(input);
      expect(first.isErr() && first.error.code).toBe("results.official_result_not_found");
      expect((await read(ENCOUNTER))?.status).toBe("approved");
      const standings = () =>
        modules.statistics.ports.standings.findByCompetition(COMPETITION, ORG);
      expect((await standings())?.tables.flatMap((t) => t.rows.map((row) => row.played))).toEqual([
        1, 1,
      ]);

      const retry = await modules.voidOfficialResultAndUnproject.execute(input);
      expect(retry.isOk() && retry.value.status).toBe("voided");
      expect(await standings()).toBeNull();
    });

    it("lets the operator void it and record a corrected result in a new round", async () => {
      const { modules, project } = await seed();
      const recorded = await modules.officialSelection.recordAdministrativeResult.execute(
        walkover("walkover"),
      );
      if (!recorded.isOk()) throw new Error("record failed");
      const voided = await modules.voidOfficialResultAndUnproject.execute({
        actorId: OPERATOR,
        officialResultId: recorded.value.approvedResult!.id,
        reason: "Se presentó con retraso documentado",
      });
      expect(voided.isOk() && voided.value.status).toBe("voided");

      const corrected = await modules.officialSelection.recordAdministrativeResult.execute({
        ...walkover("manual", recorded.value.selection.version + 1),
        kind: "manual_result",
        winningTeamId: null,
        slots: [{ officialSlot: 1, source: "administrative", homeGoals: 1, awayGoals: 2 }],
      });
      if (!corrected.isOk()) throw new Error(`correction failed: ${corrected.error.code}`);
      expect(corrected.value.selection.round).toBe(recorded.value.selection.round + 1);
      expect(project).toHaveBeenCalledTimes(3);
      expect(await modules.results.results.listByEncounter(ENCOUNTER)).toHaveLength(2);
    });
  });
});
