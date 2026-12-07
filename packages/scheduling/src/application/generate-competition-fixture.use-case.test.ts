import { asTeamId, type EncounterId } from "@futrob/shared-kernel";
import { describe, expect, it } from "vite-plus/test";
import {
  authorization,
  input,
  source,
  sourceSnapshot,
  useCase,
} from "./generate-competition-fixture.test-harness.ts";

describe("GenerateCompetitionFixtureUseCase", () => {
  it("persists once and returns the existing fixture on replay", async () => {
    const harness = useCase();
    const first = await harness.useCase.execute(input());
    const replay = await harness.useCase.execute(input());

    expect(first.isOk()).toBe(true);
    expect(replay.isOk()).toBe(true);
    if (first.isErr() || replay.isErr()) return;
    expect(replay.value).toEqual(first.value);
    expect(harness.fixtures.saves).toBe(1);
    expect(harness.events.map((event) => event.eventName)).toEqual([
      "scheduling.encounter-created",
    ]);
    expect(harness.snapshots.rows.size).toBe(1);
    expect(harness.matches.rows).toHaveLength(1);
  });

  it("previews the fixture it would generate without saving or announcing it", async () => {
    const harness = useCase();
    const preview = await harness.useCase.preview(input());

    expect(harness.fixtures.saves).toBe(0);
    expect(harness.events).toEqual([]);
    expect(harness.snapshots.rows.size).toBe(0);
    const generated = await harness.useCase.execute(input());
    if (preview.isErr() || generated.isErr()) throw new Error("expected a fixture");
    expect(preview.value.stages).toEqual(generated.value.stages);
  });

  it("refuses a preview to anyone who cannot manage the schedule, or before publishing", async () => {
    const forbidden = await useCase({ authorization: authorization(false) }).useCase.preview(
      input(),
    );
    const draft = await useCase({ source: source({ status: "draft" }) }).useCase.preview(input());

    expect(forbidden.isErr() && forbidden.error.code).toBe("authorization.forbidden");
    expect(draft.isErr() && draft.error.code).toBe("scheduling.fixture_source_not_published");
  });

  it("places knockout bye winners in their next encounter when generating", async () => {
    const seeds = ["T1", "T2", "T3", "T4", "T5", "T6"].map(asTeamId);
    const harness = useCase({
      source: source({ format: "knockout", approvedParticipants: seeds }),
    });
    const first = await harness.useCase.execute(input());
    const replay = await harness.useCase.execute(input());

    expect(first.isOk()).toBe(true);
    expect(replay.isOk()).toBe(true);
    if (first.isErr() || replay.isErr()) return;
    const [openingRound, semifinals] = first.value.stages[0]!.rounds;
    const opening = openingRound!.encounters;
    expect(opening.map(({ home, away }) => [home, away])).toEqual([
      [{ kind: "team", teamId: "T1" }, { kind: "bye" }],
      [
        { kind: "team", teamId: "T4" },
        { kind: "team", teamId: "T5" },
      ],
      [{ kind: "team", teamId: "T2" }, { kind: "bye" }],
      [
        { kind: "team", teamId: "T3" },
        { kind: "team", teamId: "T6" },
      ],
    ]);
    expect(semifinals!.encounters.map(({ home, away }) => [home, away])).toEqual([
      [
        {
          kind: "team",
          teamId: "T1",
          advancedFrom: { kind: "winner", encounterId: opening[0]!.id },
        },
        { kind: "winner", encounterId: opening[1]!.id },
      ],
      [
        {
          kind: "team",
          teamId: "T2",
          advancedFrom: { kind: "winner", encounterId: opening[2]!.id },
        },
        { kind: "winner", encounterId: opening[3]!.id },
      ],
    ]);
    expect([...harness.snapshots.rows.keys()].sort()).toEqual([opening[1]!.id, opening[3]!.id]);
    expect(replay.value).toEqual(first.value);
    expect(harness.fixtures.saves).toBe(1);
    expect(harness.snapshots.rows.size).toBe(2);
    expect(harness.matches.rows).toHaveLength(4);
    expect(harness.events).toHaveLength(2);
  });

  it("projects an encounter that two knockout byes complete when generating", async () => {
    const seeds = ["T1", "T2", "T3", "T4", "T5"].map(asTeamId);
    const harness = useCase({
      source: source({ format: "knockout", approvedParticipants: seeds }),
    });
    const result = await harness.useCase.execute(input());

    expect(result.isOk()).toBe(true);
    if (result.isErr()) return;
    const semifinal = result.value.stages[0]!.rounds[1]!.encounters[1]!;
    expect([semifinal.home, semifinal.away]).toMatchObject([
      { kind: "team", teamId: "T2" },
      { kind: "team", teamId: "T3" },
    ]);
    expect(semifinal.series?.resolutionMode).toBe("aggregate_score");
    expect(await harness.snapshots.findById(semifinal.id)).toMatchObject({
      homeTeamId: "T2",
      awayTeamId: "T3",
    });
    expect(await harness.matches.listByEncounter(semifinal.id)).toHaveLength(2);
    expect(
      harness.events.map((event) => (event.payload as { encounterId: string }).encounterId),
    ).toContain(semifinal.id);
  });

  it("waits for the league table before a playoff bye advances", async () => {
    const harness = useCase({
      source: source({
        format: "league-playoffs",
        approvedParticipants: ["T1", "T2", "T3", "T4"].map(asTeamId),
      }),
    });
    const result = await harness.useCase.execute({ ...input(), playoffs: { teamCount: 3 } });

    expect(result.isOk()).toBe(true);
    if (result.isErr()) return;
    const [semifinal, final] = result.value.stages[1]!.rounds;
    expect(semifinal!.encounters[0]?.home).toMatchObject({ kind: "stage-rank", rank: 1 });
    expect(semifinal!.encounters[0]?.away).toEqual({ kind: "bye" });
    expect(final!.encounters[0]?.home).toEqual({
      kind: "winner",
      encounterId: semifinal!.encounters[0]!.id,
    });
  });

  it("rejects a corrected spec that reuses the same generation version", async () => {
    const harness = useCase();
    const first = await harness.useCase.execute(input());
    const shifted = await harness.useCase.execute({
      ...input(),
      startsAt: new Date("2026-09-08T01:00:00.000Z"),
      requestId: "request-2",
    });

    expect(first.isOk()).toBe(true);
    expect(shifted.isErr()).toBe(true);
    if (shifted.isOk()) return;
    expect(shifted.error.code).toBe("scheduling.fixture_generation_conflict");
    expect(harness.fixtures.saves).toBe(1);
  });

  it("supersedes the previous version and voids its official occupancy", async () => {
    const cancelled: { encounterId: EncounterId; projected: boolean }[] = [];
    const locks: EncounterId[] = [];
    const harness = useCase({ cancelled, locks });
    const first = await harness.useCase.execute(input());
    expect(cancelled).toEqual([]);
    const next = await harness.useCase.execute({ ...input(), generationVersion: 2 });

    expect(first.isOk()).toBe(true);
    expect(next.isOk()).toBe(true);
    if (first.isErr() || next.isErr()) return;
    expect(harness.fixtures.rows.get(first.value.id)?.status).toBe("superseded");
    expect(next.value.status).toBe("active");
    expect(
      await harness.snapshots.findById(first.value.stages[0]!.rounds[0]!.encounters[0]!.id),
    ).toBeNull();
    expect(harness.matches.rows.some((match) => match.status === "voided")).toBe(true);
    expect(harness.snapshots.rows.size).toBe(1);
    // The replaced Encounter's open selection is voided under its lock, before its snapshot goes.
    const replaced = first.value.stages[0]!.rounds[0]!.encounters[0]!.id;
    expect(cancelled).toEqual([{ encounterId: replaced, projected: true }]);
    expect(locks).toEqual([replaced]);
  });

  it("refuses a seed taken before another Team was approved, and saves nothing", async () => {
    const teams = [...sourceSnapshot.approvedParticipants];
    let approved = teams;
    const harness = useCase({
      source: { load: async () => ({ ...sourceSnapshot, approvedParticipants: approved }) },
    });
    const preview = await harness.useCase.preview(input());
    if (preview.isErr()) throw new Error("expected a preview");
    approved = [...teams, asTeamId("late-team")];

    const result = await harness.useCase.execute({ ...input(), seed: preview.value.seed });

    expect(result.isErr() && result.error.code).toBe("scheduling.fixture_seed_conflict");
    expect(harness.fixtures.saves).toBe(0);
    approved = teams;
    const confirmed = await harness.useCase.execute({ ...input(), seed: preview.value.seed });
    if (confirmed.isErr()) throw new Error("expected the previewed fixture");
    expect(confirmed.value.stages).toEqual(preview.value.stages);
  });

  it("refuses to supersede a fixture that already has approved official results", async () => {
    const harness = useCase({ occupancy: true });
    const first = await harness.useCase.execute(input());
    const next = await harness.useCase.execute({ ...input(), generationVersion: 2 });

    expect(first.isOk()).toBe(true);
    expect(next.isErr()).toBe(true);
    if (next.isOk()) return;
    expect(next.error.code).toBe("scheduling.fixture_supersede_conflict");
    expect(harness.fixtures.saves).toBe(1);
  });

  it("rejects a draft before persistence", async () => {
    const harness = useCase({ source: source({ status: "draft" }) });
    const result = await harness.useCase.execute(input());

    expect(result.isErr()).toBe(true);
    if (result.isOk()) return;
    expect(result.error.code).toBe("scheduling.fixture_source_not_published");
    expect(harness.fixtures.saves).toBe(0);
  });

  it("requires scheduleManage permission", async () => {
    let sourceReads = 0;
    const harness = useCase({
      authorization: authorization(false),
      source: {
        load: async () => {
          sourceReads += 1;
          return sourceSnapshot;
        },
      },
    });
    const result = await harness.useCase.execute(input());

    expect(result.isErr()).toBe(true);
    if (result.isOk()) return;
    expect(result.error.code).toBe("authorization.forbidden");
    expect(harness.fixtures.saves).toBe(0);
    expect(sourceReads).toBe(0);
  });

  it("rolls back fixture persistence when event publication fails", async () => {
    const harness = useCase({
      publishMany: async () => {
        throw new Error("outbox unavailable");
      },
    });

    await expect(harness.useCase.execute(input())).rejects.toThrow("outbox unavailable");
    expect(harness.fixtures.rows.size).toBe(0);
    expect(harness.fixtures.saves).toBe(0);
  });
});
