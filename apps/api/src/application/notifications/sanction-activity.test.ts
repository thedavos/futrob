import type { CompetitionSanction } from "@futrob/competitions";
import { AdvancementNotReversible } from "@futrob/scheduling";
import {
  asActorId,
  asCompetitionId,
  asEncounterId,
  asOrganizationId,
  asTeamId,
  err,
  ok,
  type TransactionPort,
} from "@futrob/shared-kernel";
import { describe, expect, it } from "vite-plus/test";
import { createSanctionCommands, SanctionActivity } from "./sanction-activity.ts";

const sanction = {
  id: "sanction-1",
  organizationId: asOrganizationId("org-1"),
  competitionId: asCompetitionId("competition-1"),
  teamId: asTeamId("team-1"),
  imposedByActorId: asActorId("organizer"),
  imposedAt: new Date("2026-12-01T00:00:00.000Z"),
  revocation: null,
} as unknown as CompetitionSanction;

const imposeInput = {
  actorId: asActorId("organizer"),
  organizationId: sanction.organizationId,
  competitionId: sanction.competitionId,
} as unknown as Parameters<ReturnType<typeof createSanctionCommands>["impose"]["execute"]>[0];

/** Sanction commands over fakes that record the order of every step and the transaction end. */
function setup(tableResult: "ok" | "not_reversible") {
  const steps: string[] = [];
  const transaction: TransactionPort = {
    runInTransaction: async (run) => {
      steps.push("begin");
      try {
        const value = await run();
        steps.push("commit");
        return value;
      } catch (error) {
        steps.push("rollback");
        throw error;
      }
    },
  };
  const commands = createSanctionCommands({
    transaction,
    competitionLock: {
      runExclusive: async (competitionId, operation) => {
        steps.push(`lock:${competitionId}`);
        return operation();
      },
    },
    activity: new SanctionActivity({
      writer: {
        record: async () => {
          steps.push("activity");
          return true;
        },
      } as unknown as ConstructorParameters<typeof SanctionActivity>[0]["writer"],
      readers: {
        competitions: { findById: async () => null },
        teams: { findById: async () => null },
      } as unknown as ConstructorParameters<typeof SanctionActivity>[0]["readers"],
      profiles: { findById: async () => null },
    }),
    table: {
      apply: async () => {
        steps.push("table");
        return tableResult === "ok"
          ? ok(undefined)
          : err(
              new AdvancementNotReversible({
                code: "scheduling.advancement_not_reversible",
                message: "The qualifier already plays on",
                encounterId: asEncounterId("semifinal-1"),
              }),
            );
      },
    },
    impose: {
      execute: async () => {
        steps.push("impose");
        return ok(sanction);
      },
    },
    revoke: { execute: async () => ok(sanction) },
  });
  return { commands, steps };
}

describe("sanction commands (#359)", () => {
  it("locks the competition before writing and records the activity after the table", async () => {
    const { commands, steps } = setup("ok");

    const result = await commands.impose.execute(imposeInput);

    expect(result.isOk()).toBe(true);
    expect(steps).toEqual(["begin", "lock:competition-1", "impose", "table", "activity", "commit"]);
  });

  it("rolls the sanction back and answers advancement_not_reversible when the bracket refuses", async () => {
    const { commands, steps } = setup("not_reversible");

    const result = await commands.impose.execute(imposeInput);

    expect(result.isErr() && result.error.code).toBe("scheduling.advancement_not_reversible");
    expect(steps).toEqual(["begin", "lock:competition-1", "impose", "table", "rollback"]);
  });
});
