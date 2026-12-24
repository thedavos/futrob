import { describe, expect, it } from "vite-plus/test";
import { asTeamId, type Result } from "@futrob/shared-kernel";
import type { OfficialSelectionView } from "../official-selection-output.ts";
import type { RecordAdministrativeOfficialResultInput } from "./record-administrative-official-result.use-case.ts";
import {
  ACTORS,
  AWAY,
  ENCOUNTER,
  EVENTS,
  HOME,
  createSelectionHarness,
  type SelectionHarness,
} from "../selection-flow.test-support.ts";

function unwrap<T, E>(result: Result<T, E>): T {
  if (!result.isOk()) {
    throw new Error(`Expected ok, got ${JSON.stringify((result.error as { code?: string }).code)}`);
  }
  return result.value;
}

function codeOf(result: Result<unknown, { code: string }>): string | null {
  return result.isErr() ? result.error.code : null;
}

async function setup(options: Parameters<typeof createSelectionHarness>[0] = {}) {
  const h = createSelectionHarness(options);
  await h.associate(ENCOUNTER, ["m-1", "m-2", "m-3"]);
  return h;
}

const walkoverSlot = {
  officialSlot: 1,
  source: "administrative",
  homeGoals: 3,
  awayGoals: 0,
} as const;

function input(
  h: SelectionHarness,
  overrides: Partial<RecordAdministrativeOfficialResultInput> = {},
): RecordAdministrativeOfficialResultInput {
  return {
    ...h.base(),
    actorId: ACTORS.operator,
    expectedVersion: 0,
    commandKey: h.nextKey(),
    kind: "walkover",
    winningTeamId: HOME,
    slots: [walkoverSlot],
    reason: "Away team did not show up",
    confirmed: true,
    ...overrides,
  };
}

async function toReview(h: SelectionHarness) {
  const first = unwrap(await h.propose(["m-1"]));
  const rejected = unwrap(
    await h.useCases.reject.execute({
      ...h.base(),
      actorId: ACTORS.awayCaptain,
      actingTeamId: AWAY,
      proposalId: first.proposal!.id,
      expectedVersion: first.selection.version,
      commandKey: h.nextKey(),
      reason: "Wrong match",
    }),
  );
  return unwrap(
    await h.useCases.review.execute({
      ...h.base(),
      actorId: ACTORS.operator,
      expectedVersion: rejected.selection.version,
      commandKey: h.nextKey(),
      reason: "Checking",
    }),
  );
}

describe("RecordAdministrativeOfficialResultUseCase", () => {
  it("officializes a walkover without any proposal and audits who and why", async () => {
    const h = await setup();
    const out = unwrap(await h.useCases.administrative.execute(input(h)));

    expect(out.selection).toMatchObject({
      status: "approved",
      version: 1,
      round: 1,
      currentProposalId: null,
    });
    expect(out.proposal).toBeNull();
    expect(out.approvedResult).toMatchObject({
      revision: 1,
      status: "approved",
      approvalBasis: "administrative",
      proposalId: null,
      selectionId: out.selection.id,
      approvedBy: ACTORS.operator,
      administrativeDecision: { kind: "walkover", winningTeamId: HOME },
      slots: [
        {
          officialSlot: 1,
          source: "administrative",
          homeTeamId: HOME,
          awayTeamId: AWAY,
          homeGoals: 3,
          awayGoals: 0,
          players: [],
          occurredAt: new Date("2026-09-14T20:00:00.000Z"),
        },
      ],
    });
    expect(out.actions).toHaveLength(1);
    expect(out.actions[0]).toMatchObject({
      type: "administrative_result_approved",
      capacity: "operator",
      actorId: ACTORS.operator,
      fromStatus: null,
      toStatus: "approved",
      reason: "Away team did not show up",
      officialResultId: out.approvedResult!.id,
      details: {
        administrative: {
          kind: "walkover",
          winningTeamId: HOME,
          slotSources: ["administrative"],
          origin: null,
          round: 1,
        },
      },
    });
    expect(h.eventNames()).toEqual([EVENTS.approved]);
  });

  it("keeps the EA match of a mixed series and claims its reference", async () => {
    const h = await setup({ officialMatchCount: 2 });
    const out = unwrap(
      await h.useCases.administrative.execute(
        input(h, {
          kind: "administrative_defeat",
          winningTeamId: HOME,
          slots: [
            {
              officialSlot: 1,
              source: "provider",
              providerMatchRef: { providerKey: "ea-clubs", externalId: "m-1" },
            },
            { officialSlot: 2, source: "administrative", homeGoals: 3, awayGoals: 0 },
          ],
        }),
      ),
    );

    const [ea, admin] = out.approvedResult!.slots;
    expect(ea).toMatchObject({
      officialSlot: 1,
      providerMatchRef: { externalId: "m-1" },
      homeTeamId: HOME,
      awayTeamId: AWAY,
      homeGoals: 2,
      awayGoals: 1,
    });
    expect(admin).toMatchObject({ officialSlot: 2, source: "administrative" });
    expect(out.actions[0]!.details?.administrative?.slotSources).toEqual([
      "provider",
      "administrative",
    ]);

    // The EA match now belongs to this Encounter: another one cannot claim it.
    const other = h.addEncounter("enc-2");
    await h.associate(other, ["m-1"]);
    expect(
      codeOf(
        await h.useCases.administrative.execute(
          input(h, {
            encounterId: other,
            kind: "manual_result",
            winningTeamId: null,
            slots: [
              {
                officialSlot: 1,
                source: "provider",
                providerMatchRef: { providerKey: "ea-clubs", externalId: "m-1" },
              },
              { officialSlot: 2, source: "administrative", homeGoals: 1, awayGoals: 0 },
            ],
          }),
        ),
      ),
    ).toBe("results.reference_already_claimed");
  });

  it("records a manual result made only of EA matches when nobody proposed", async () => {
    const h = await setup();
    const out = unwrap(
      await h.useCases.administrative.execute(
        input(h, {
          kind: "manual_result",
          winningTeamId: null,
          slots: [
            {
              officialSlot: 1,
              source: "provider",
              providerMatchRef: { providerKey: "ea-clubs", externalId: "m-2" },
            },
          ],
        }),
      ),
    );
    expect(out.approvedResult).toMatchObject({
      administrativeDecision: { kind: "manual_result", winningTeamId: null },
    });
  });

  it("rejects an EA match that is not an eligible candidate", async () => {
    const h = createSelectionHarness();
    await h.associate(ENCOUNTER, ["m-1"], false);
    const out = await h.useCases.administrative.execute(
      input(h, {
        kind: "manual_result",
        winningTeamId: null,
        slots: [
          {
            officialSlot: 1,
            source: "provider",
            providerMatchRef: { providerKey: "ea-clubs", externalId: "m-1" },
          },
        ],
      }),
    );
    expect(codeOf(out)).toBe("results.candidate_not_associated");
    expect(await h.selections.findLatestByEncounter(ENCOUNTER)).toBeNull();
  });

  it("requires integrity flags to be acknowledged for an incomplete EA match", async () => {
    const h = await setup({ incompleteMatchIds: ["m-1"] });
    const slots = [
      {
        officialSlot: 1,
        source: "provider",
        providerMatchRef: { providerKey: "ea-clubs", externalId: "m-1" },
      },
    ] as const;
    const base = { kind: "manual_result", winningTeamId: null, slots } as const;
    expect(codeOf(await h.useCases.administrative.execute(input(h, base)))).toBe(
      "results.integrity_flags_not_acknowledged",
    );
    const out = unwrap(
      await h.useCases.administrative.execute(
        input(h, { ...base, acknowledgeIntegrityFlags: true }),
      ),
    );
    expect(out.actions[0]!.details?.acknowledgedFlags).toHaveLength(1);
  });

  it("closes the dispute under review and the pending proposal it superseded", async () => {
    const h = await setup();
    const review = await toReview(h);
    const out = unwrap(
      await h.useCases.administrative.execute(
        input(h, { expectedVersion: review.selection.version }),
      ),
    );
    expect(out.selection).toMatchObject({
      status: "approved",
      currentProposalId: null,
      round: review.selection.round,
    });
    expect(out.dispute).toMatchObject({
      status: "resolved",
      resolution: "administrative_result",
      resolvedByActorId: ACTORS.operator,
      resolutionProposalId: null,
    });
    expect(out.actions[0]).toMatchObject({
      fromStatus: "organizer_review",
      proposalId: review.selection.currentProposalId,
      details: { disputeId: out.dispute!.id },
    });
  });

  it("keeps the reason for the organizer and out of the Teams' read", async () => {
    const h = await setup();
    const review = await toReview(h);
    unwrap(
      await h.useCases.administrative.execute(
        input(h, { expectedVersion: review.selection.version, reason: "Alineación indebida" }),
      ),
    );
    const decision = (view: OfficialSelectionView) => ({
      action: view.actions.find((action) => action.type === "administrative_result_approved"),
      dispute: view.disputes.find((dispute) => dispute.resolution === "administrative_result"),
    });

    const captain = decision(
      unwrap(
        await h.useCases.get.execute({
          ...h.base(),
          actorId: ACTORS.homeCaptain,
          actingTeamId: HOME,
        }),
      ),
    );
    expect(captain.action).toMatchObject({
      reason: null,
      details: { administrative: { kind: "walkover", winningTeamId: HOME } },
    });
    expect(captain.dispute).toMatchObject({ status: "resolved", resolutionReason: null });

    const organizer = decision(
      unwrap(await h.useCases.get.execute({ ...h.base(), actorId: ACTORS.operator })),
    );
    expect(organizer.action?.reason).toBe("Alineación indebida");
    expect(organizer.dispute?.resolutionReason).toBe("Alineación indebida");
  });

  it("replaces a proposal awaiting confirmation and releases its references", async () => {
    const h = await setup();
    const proposed = unwrap(await h.propose(["m-1"]));
    unwrap(
      await h.useCases.administrative.execute(
        input(h, { expectedVersion: proposed.selection.version }),
      ),
    );
    // m-1 is free again for another Encounter.
    const other = h.addEncounter("enc-2");
    await h.associate(other, ["m-1"]);
    const reuse = await h.propose(["m-1"], { encounterId: other, expectedVersion: 0 });
    expect(reuse.isOk()).toBe(true);
  });

  it("starts a new round when it officializes a voided case", async () => {
    const h = await setup();
    const first = unwrap(await h.useCases.administrative.execute(input(h)));
    unwrap(
      await h.useCases.void.execute({
        actorId: ACTORS.operator,
        encounterId: ENCOUNTER,
        reason: "Wrong team",
      }),
    );
    const again = unwrap(
      await h.useCases.administrative.execute(
        input(h, {
          expectedVersion: first.selection.version + 1,
          winningTeamId: AWAY,
          kind: "administrative_defeat",
          slots: [{ officialSlot: 1, source: "administrative", homeGoals: 0, awayGoals: 3 }],
        }),
      ),
    );
    expect(again.selection).toMatchObject({ status: "approved", round: 2 });
    expect(again.approvedResult).toMatchObject({ revision: 2 });
  });

  it("refuses an approved case: it must be voided first", async () => {
    const h = await setup();
    const first = unwrap(await h.useCases.administrative.execute(input(h)));
    expect(
      codeOf(
        await h.useCases.administrative.execute(
          input(h, { expectedVersion: first.selection.version }),
        ),
      ),
    ).toBe("results.selection_already_approved");
  });

  it("replays the same command without approving twice", async () => {
    const h = await setup();
    const proposed = unwrap(await h.propose(["m-1"]));
    const command = input(h, { expectedVersion: proposed.selection.version });
    const first = unwrap(await h.useCases.administrative.execute(command));
    const again = unwrap(await h.useCases.administrative.execute(command));

    expect(again.replayed).toBe(true);
    expect(again.selection).toEqual(first.selection);
    expect(again.proposal).toBeNull();
    expect(again.approvedResult?.id).toBe(first.approvedResult?.id);
    expect(await h.results.listByEncounter(ENCOUNTER)).toHaveLength(1);
    expect(h.eventNames().filter((name) => name === EVENTS.approved)).toHaveLength(1);

    expect(
      codeOf(await h.useCases.administrative.execute({ ...command, reason: "Another reason" })),
    ).toBe("results.command_key_reused");
  });

  it("reports a stale version", async () => {
    const h = await setup();
    unwrap(await h.propose(["m-1"]));
    expect(codeOf(await h.useCases.administrative.execute(input(h, { expectedVersion: 0 })))).toBe(
      "results.selection_version_conflict",
    );
  });

  it.each([
    ["home captain", ACTORS.homeCaptain],
    ["away captain", ACTORS.awayCaptain],
    ["staff without the grant", ACTORS.staffNoGrant],
  ])("forbids the %s", async (_label, actorId) => {
    const h = await setup();
    expect(codeOf(await h.useCases.administrative.execute(input(h, { actorId })))).toBe(
      "results.official_result_forbidden",
    );
    expect(await h.selections.findLatestByEncounter(ENCOUNTER)).toBeNull();
  });

  it("hides Encounters of another organization", async () => {
    const h = await setup();
    expect(
      codeOf(
        await h.useCases.administrative.execute({
          ...input(h),
          organizationId: "org-2" as never,
        }),
      ),
    ).toBe("results.encounter_not_found");
  });

  it("requires a reason and an explicit confirmation", async () => {
    const h = await setup();
    expect(codeOf(await h.useCases.administrative.execute(input(h, { reason: "  " })))).toBe(
      "results.reason_required",
    );
    expect(codeOf(await h.useCases.administrative.execute(input(h, { confirmed: false })))).toBe(
      "results.administrative_confirmation_required",
    );
  });

  it.each([
    ["walkover without winner", { winningTeamId: null }, "winner_required"],
    [
      "slot count of the Encounter",
      { slots: [walkoverSlot, { ...walkoverSlot, officialSlot: 2 }] },
      "count",
    ],
    [
      "score won by the loser",
      { slots: [{ ...walkoverSlot, homeGoals: 0, awayGoals: 3 }] },
      "score_contradicts_winner",
    ],
  ] as const)("rejects a %s", async (_label, overrides, issue) => {
    const h = await setup();
    const out = await h.useCases.administrative.execute(input(h, overrides));
    expect(out.isErr() && out.error).toMatchObject({
      code: "results.administrative_result_invalid",
      issue: { kind: issue },
    });
  });

  it("rejects a mixed walkover the declared winner loses on aggregate", async () => {
    const h = await setup({ officialMatchCount: 2 });
    // m-1 ends 2-1 for the home club, so a 0-1 walkover slot leaves the aggregate at 2-2.
    const out = await h.useCases.administrative.execute(
      input(h, {
        winningTeamId: AWAY,
        slots: [
          {
            officialSlot: 1,
            source: "provider",
            providerMatchRef: { providerKey: "ea-clubs", externalId: "m-1" },
          },
          { officialSlot: 2, source: "administrative", homeGoals: 0, awayGoals: 1 },
        ],
      }),
    );
    expect(out.isErr() && out.error).toMatchObject({
      code: "results.administrative_result_invalid",
      issue: { kind: "series_contradicts_winner" },
    });
  });

  it.each([
    ["aggregate_score", null],
    ["independent_matches", "series_contradicts_winner"],
  ] as const)(
    "judges the declared winner of a mixed series by the bracket rule (%s)",
    async (mode, issue) => {
      const h = await setup({ officialMatchCount: 2 });
      h.seriesResolution.modes.set(ENCOUNTER, mode);
      // m-1 ends 2-1 for the home club; a 0-5 slot gives the away Team 6-2 on aggregate,
      // but only one match of two, which the bracket sends to a tiebreak.
      const out = await h.useCases.administrative.execute(
        input(h, {
          winningTeamId: AWAY,
          slots: [
            {
              officialSlot: 1,
              source: "provider",
              providerMatchRef: { providerKey: "ea-clubs", externalId: "m-1" },
            },
            { officialSlot: 2, source: "administrative", homeGoals: 0, awayGoals: 5 },
          ],
        }),
      );
      expect(out.isErr() ? out.error : null).toEqual(
        issue === null ? null : expect.objectContaining({ issue: { kind: issue } }),
      );
    },
  );

  it("officializes a walkover when the Encounter has no EA clubs connected", async () => {
    const h = await setup();
    const snapshot = h.reader.encounters.get(ENCOUNTER)!;
    h.reader.encounters.set(ENCOUNTER, {
      ...snapshot,
      homeExternalClubId: null,
      awayExternalClubId: null,
      providerKey: null,
      acceptsProviderMatches: true,
    });
    expect((await h.useCases.administrative.execute(input(h))).isOk()).toBe(true);
  });

  it("dates each administrative slot at its own scheduled start", async () => {
    const h = await setup({ officialMatchCount: 2 });
    const snapshot = h.reader.encounters.get(ENCOUNTER)!;
    h.reader.encounters.set(ENCOUNTER, {
      ...snapshot,
      officialMatchStarts: [
        { slot: 1, scheduledStartAt: new Date("2026-09-14T20:00:00.000Z") },
        { slot: 2, scheduledStartAt: new Date("2026-09-15T20:00:00.000Z") },
      ],
    });
    const out = unwrap(
      await h.useCases.administrative.execute(
        input(h, { slots: [walkoverSlot, { ...walkoverSlot, officialSlot: 2 }] }),
      ),
    );
    expect(out.approvedResult!.slots.map((slot) => slot.occurredAt.toISOString())).toEqual([
      "2026-09-14T20:00:00.000Z",
      "2026-09-15T20:00:00.000Z",
    ]);
  });

  describe("origin", () => {
    it("records the reschedule the walkover carries out", async () => {
      const h = await setup();
      const origin = { type: "schedule_change_request", id: "request-1" } as const;
      h.administrativeOrigins.set(origin, { kind: "walkover", winningTeamId: HOME });
      const out = unwrap(await h.useCases.administrative.execute(input(h, { origin })));
      expect(out.actions[0]!.details?.administrative?.origin).toEqual(origin);
    });

    it("records the sanction the administrative defeat carries out", async () => {
      const h = await setup();
      const origin = { type: "sanction", id: "sanction-1" } as const;
      h.administrativeOrigins.set(origin, { kind: "administrative_defeat", losingTeamId: AWAY });
      const out = await h.useCases.administrative.execute(
        input(h, { kind: "administrative_defeat", origin }),
      );
      expect(out.isOk()).toBe(true);
    });

    it.each([
      [
        "winner differs from the reschedule",
        { type: "schedule_change_request", id: "request-1" } as const,
        { kind: "walkover", winningTeamId: AWAY } as const,
        {},
      ],
      [
        "sanction of another organization",
        { type: "sanction", id: "sanction-9" } as const,
        { kind: "administrative_defeat", losingTeamId: AWAY } as const,
        { organizationId: "org-2" },
      ],
      [
        "sanction of another Encounter",
        { type: "sanction", id: "sanction-8" } as const,
        { kind: "administrative_defeat", losingTeamId: AWAY } as const,
        { encounterId: "enc-9" },
      ],
    ])("rejects a %s", async (_label, origin, facts, scope) => {
      const h = await setup();
      h.administrativeOrigins.set(origin, facts, scope);
      const kind = origin.type === "sanction" ? "administrative_defeat" : "walkover";
      expect(codeOf(await h.useCases.administrative.execute(input(h, { kind, origin })))).toBe(
        "results.administrative_origin_mismatch",
      );
    });

    it("rejects an unknown origin", async () => {
      const h = await setup();
      expect(
        codeOf(
          await h.useCases.administrative.execute(
            input(h, { origin: { type: "schedule_change_request", id: "missing" } }),
          ),
        ),
      ).toBe("results.administrative_origin_mismatch");
    });
  });

  it("lists the command among the operator's allowed actions until it is approved", async () => {
    const h = await setup();
    const read = async () =>
      unwrap(await h.useCases.get.execute({ ...h.base(), actorId: ACTORS.operator }))
        .allowedActions;
    expect(await read()).toEqual(["record_administrative_result"]);
    unwrap(await h.useCases.administrative.execute(input(h)));
    expect(await read()).toEqual(["void"]);
    const captain = unwrap(
      await h.useCases.get.execute({
        ...h.base(),
        actorId: ACTORS.homeCaptain,
        actingTeamId: asTeamId("home"),
      }),
    );
    expect(captain.allowedActions).not.toContain("record_administrative_result");
  });
});
