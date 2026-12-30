import type { GetOrganizationPlanResponse } from "@futrob/api-contracts";
import { describe, expect, it } from "vite-plus/test";
import {
  planStatus,
  purchasablePlans,
  requestablePlans,
  usageLevel,
  usageRows,
} from "./organization-plan-model.ts";
import { freePlanFixture, proPlanFixture } from "./organization-plan.fixtures.ts";

describe("organization plan model", () => {
  it("rates usage against limits, with unlimited kept apart", () => {
    expect(usageLevel(0, 1)).toBe("ok");
    expect(usageLevel(48, 60)).toBe("near");
    expect(usageLevel(60, 60)).toBe("reached");
    expect(usageLevel(3, null)).toBe("unlimited");
  });

  it("builds the three usage rows from the plan read with remaining counts", () => {
    const plan: GetOrganizationPlanResponse = {
      ...freePlanFixture,
      usage: { activeCompetitions: 1, staffMembers: 1 },
      quotas: [{ ...freePlanFixture.quotas[0]!, used: 50 }],
    };

    expect(
      usageRows(plan).map(({ id, level, percent, remaining }) => [id, level, percent, remaining]),
    ).toEqual([
      ["activeCompetitions", "reached", 100, 0],
      ["staffMembers", "ok", 50, 1],
      ["providerSyncJobs", "near", (50 / 60) * 100, 10],
    ]);
  });

  it("sells only plans above an active one, and a trialed plan as is", () => {
    const trial = {
      status: "trialing" as const,
      trialEndsAt: "2026-12-01T00:00:00.000Z",
    };
    expect(purchasablePlans(freePlanFixture)).toEqual(["pro", "league"]);
    expect(purchasablePlans(proPlanFixture)).toEqual(["league"]);
    expect(
      purchasablePlans({
        ...proPlanFixture,
        subscription: { ...proPlanFixture.subscription!, state: trial },
      }),
    ).toEqual(["pro", "league"]);
  });

  it("offers only paid plans above the current one and reads a lapsed subscription as free", () => {
    expect([requestablePlans("free"), requestablePlans("pro"), requestablePlans("league")]).toEqual(
      [["pro", "league"], ["league"], []],
    );
    expect(planStatus(freePlanFixture)).toEqual({ kind: "default" });
    expect(
      planStatus({
        ...freePlanFixture,
        subscription: {
          planKey: "pro",
          state: { status: "canceled", canceledAt: "2026-10-01T00:00:00.000Z" },
          updatedAt: "2026-10-01T00:00:00.000Z",
        },
      }),
    ).toEqual({ kind: "lapsed", planKey: "pro" });
  });
});
