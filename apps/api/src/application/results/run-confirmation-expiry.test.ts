import {
  SelectionVersionConflict,
  type ExpireConfirmationWindowInput,
  type OfficialMatchSelection,
  type OfficialMatchSelectionRepository,
} from "@futrob/results";
import {
  asActorId,
  asCompetitionId,
  asEncounterId,
  asOrganizationId,
  err,
  ok,
} from "@futrob/shared-kernel";
import { describe, expect, it } from "vite-plus/test";
import { RunConfirmationExpiry } from "./run-confirmation-expiry.ts";

const NOW = new Date("2026-10-04T20:00:00.000Z");

function due(encounter: string): OfficialMatchSelection {
  return {
    id: `selection-${encounter}`,
    encounterId: asEncounterId(encounter),
    organizationId: asOrganizationId("org-1"),
    competitionId: asCompetitionId("competition-1"),
    status: "awaiting_opponent_confirmation",
    currentProposalId: `proposal-${encounter}`,
    version: 1,
    round: 1,
    updatedAt: NOW,
  } as unknown as OfficialMatchSelection;
}

describe("RunConfirmationExpiry", () => {
  it("expires the rest of the batch when one selection changed concurrently", async () => {
    const attempted: string[] = [];
    const runner = new RunConfirmationExpiry({
      selections: {
        listDueConfirmations: async () => [due("enc-1"), due("enc-2"), due("enc-3")],
      } as unknown as OfficialMatchSelectionRepository,
      resolveSystemActor: async () => asActorId("actor-system"),
      clock: { now: () => NOW },
      expire: {
        execute: async (input: ExpireConfirmationWindowInput) => {
          attempted.push(input.encounterId);
          if (input.encounterId === "enc-1") {
            return err(
              new SelectionVersionConflict({
                code: "results.selection_version_conflict",
                message: "The selection changed since it was read",
                expectedVersion: 1,
                currentVersion: 2,
              }),
            );
          }
          return ok({ status: "expired" as const });
        },
      },
    });

    const summary = await runner.execute();

    expect(attempted).toEqual(["enc-1", "enc-2", "enc-3"]);
    expect(summary.isOk() && summary.value).toEqual({ expired: 2, skipped: 0, conflicts: 1 });
  });
});
