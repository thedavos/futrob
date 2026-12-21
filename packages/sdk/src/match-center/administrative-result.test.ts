import { describe, expect, it } from "vite-plus/test";
import { FutrobApiError } from "../errors.ts";
import {
  administrativeDraftReducer,
  administrativeRequestOf,
  buildAdministrativeIntent,
  canRecordAdministrativeResult,
  emptyAdministrativeDraft,
  winnerAgainst,
  type AdministrativeDraft,
  type AdministrativeDraftEvent,
  type AdministrativeEncounter,
  type AdministrativePrefill,
} from "./administrative-result.ts";
import { disputeCase } from "./match-center.fixtures.ts";
import { beginAttempt, commandOutcomeOf } from "./selection-command.ts";

const single: AdministrativeEncounter = {
  homeTeamId: "home",
  awayTeamId: "away",
  officialMatchCount: 1,
};
const series: AdministrativeEncounter = { ...single, officialMatchCount: 2 };

function run(
  encounter: AdministrativeEncounter,
  events: readonly AdministrativeDraftEvent[],
  prefill: AdministrativePrefill | null = null,
): AdministrativeDraft {
  return events.reduce(
    administrativeDraftReducer(encounter, prefill),
    emptyAdministrativeDraft(encounter, prefill),
  );
}

describe("administrative result draft (#356)", () => {
  it("is offered only where the server allows it", () => {
    expect(canRecordAdministrativeResult(disputeCase(["record_administrative_result"]))).toBe(true);
    expect(canRecordAdministrativeResult(disputeCase(["review_dispute"]))).toBe(false);
    expect(canRecordAdministrativeResult(null)).toBe(false);
  });

  it("suggests 3-0 for the winner of a walkover and builds the confirmed request", () => {
    const draft = run(single, [
      { type: "choose_kind", kind: "walkover" },
      { type: "choose_winner", teamId: "away" },
      { type: "edit_reason", text: "  No se presentó  " },
      { type: "confirm", confirmed: true },
    ]);
    expect(draft.input.slots[0]).toMatchObject({ homeGoals: "0", awayGoals: "3" });
    const check = buildAdministrativeIntent(draft.input, single);
    expect(check).toEqual({
      ok: true,
      intent: {
        kind: "record_administrative_result",
        request: {
          kind: "walkover",
          winningTeamId: "away",
          slots: [{ officialSlot: 1, source: "administrative", homeGoals: 0, awayGoals: 3 }],
          reason: "No se presentó",
          confirmed: true,
          acknowledgeIntegrityFlags: false,
          origin: null,
        },
      },
    });
    if (!check.ok) return;
    const attempt = beginAttempt({ status: "idle" }, check.intent, 4, "key-1");
    expect(attempt && administrativeRequestOf(attempt)).toMatchObject({
      expectedVersion: 4,
      commandKey: "key-1",
      kind: "walkover",
    });
  });

  it("identifies the missing side in the second match without changing the submitted request", () => {
    const draft = run(series, [
      { type: "choose_kind", kind: "manual_result" },
      { type: "edit_slot", officialSlot: 1, change: { homeGoals: "1", awayGoals: "0" } },
      { type: "edit_slot", officialSlot: 2, change: { homeGoals: "1" } },
    ]);
    expect(buildAdministrativeIntent(draft.input, series)).toEqual({
      ok: false,
      missing: "score",
      officialSlot: 2,
      side: "away",
    });
  });

  it("names the first missing input in the order the dialog asks for it", () => {
    const missing = (events: AdministrativeDraftEvent[], encounter = single) => {
      const check = buildAdministrativeIntent(run(encounter, events).input, encounter);
      return check.ok ? null : check.missing;
    };
    expect(missing([])).toBe("kind");
    expect(missing([{ type: "choose_kind", kind: "walkover" }])).toBe("winner");
    expect(missing([{ type: "choose_kind", kind: "manual_result" }])).toBe("score");
    expect(
      missing([
        { type: "choose_kind", kind: "administrative_defeat" },
        { type: "choose_winner", teamId: "home" },
        { type: "edit_slot", officialSlot: 1, change: { homeGoals: "1", awayGoals: "1" } },
      ]),
    ).toBe("contradiction");
    expect(
      missing([
        { type: "choose_kind", kind: "walkover" },
        { type: "choose_winner", teamId: "home" },
        { type: "edit_slot", officialSlot: 1, change: { source: "provider" } },
      ]),
    ).toBe("provider_match");
    expect(
      missing([
        { type: "choose_kind", kind: "walkover" },
        { type: "choose_winner", teamId: "home" },
        {
          type: "edit_slot",
          officialSlot: 1,
          change: { source: "provider", providerExternalId: "m-1" },
        },
      ]),
    ).toBe("administrative_slot");
    expect(
      missing([
        { type: "choose_kind", kind: "manual_result" },
        { type: "edit_slot", officialSlot: 1, change: { homeGoals: "100", awayGoals: "0" } },
      ]),
    ).toBe("score");
    expect(
      missing([
        { type: "choose_kind", kind: "manual_result" },
        { type: "edit_slot", officialSlot: 1, change: { homeGoals: "2", awayGoals: "2" } },
      ]),
    ).toBe("reason");
    expect(
      missing([
        { type: "choose_kind", kind: "manual_result" },
        { type: "edit_slot", officialSlot: 1, change: { homeGoals: "2", awayGoals: "2" } },
        { type: "edit_reason", text: "Acta firmada" },
      ]),
    ).toBe("confirmation");
  });

  it("keeps one EA match in a series and drops the winner of a manual result", () => {
    const draft = run(series, [
      { type: "choose_kind", kind: "walkover" },
      { type: "choose_winner", teamId: "home" },
      { type: "choose_kind", kind: "manual_result" },
      {
        type: "edit_slot",
        officialSlot: 1,
        change: { source: "provider", providerExternalId: "m-1" },
      },
      { type: "edit_slot", officialSlot: 2, change: { homeGoals: "0", awayGoals: "1" } },
      { type: "edit_reason", text: "Se jugó la vuelta fuera de EA" },
      { type: "confirm", confirmed: true },
    ]);
    const check = buildAdministrativeIntent(draft.input, series);
    expect(check.ok && check.intent.request).toMatchObject({
      kind: "manual_result",
      winningTeamId: null,
      slots: [
        {
          officialSlot: 1,
          source: "provider",
          providerMatchRef: { providerKey: "ea-clubs", externalId: "m-1" },
        },
        { officialSlot: 2, source: "administrative", homeGoals: 0, awayGoals: 1 },
      ],
    });
  });

  it("starts from a sanction: the winner faces the sanctioned Team and the origin is kept", () => {
    const winningTeamId = winnerAgainst("home", single);
    expect(winningTeamId).toBe("away");
    expect(winnerAgainst("stranger", single)).toBeNull();
    const draft = run(single, [], {
      kind: "administrative_defeat",
      winningTeamId,
      origin: { type: "sanction", id: "sanction-1" },
    });
    expect(draft.input).toMatchObject({
      kind: "administrative_defeat",
      winningTeamId: "away",
      origin: { type: "sanction", id: "sanction-1" },
      slots: [{ homeGoals: "0", awayGoals: "3" }],
    });
  });

  it("asks for the acknowledgement once the server refused unacknowledged flags", () => {
    const base = run(single, [
      { type: "choose_kind", kind: "manual_result" },
      {
        type: "edit_slot",
        officialSlot: 1,
        change: { source: "provider", providerExternalId: "m-1" },
      },
      { type: "edit_reason", text: "Partido revisado" },
      { type: "confirm", confirmed: true },
    ]);
    const refused = commandOutcomeOf(
      new FutrobApiError({
        status: 409,
        body: {
          code: "results.integrity_flags_not_acknowledged",
          messageKey: "errors.results.integrity_flags_not_acknowledged",
        },
      }),
    );
    expect(refused).toMatchObject({ failure: "invalid" });
    const submission = { status: "invalid", code: refused.ok ? null : refused.code } as const;
    expect(buildAdministrativeIntent(base.input, single, submission)).toEqual({
      ok: false,
      missing: "acknowledgement",
    });
    const acknowledged = buildAdministrativeIntent(
      { ...base.input, acknowledged: true },
      single,
      submission,
    );
    expect(acknowledged.ok && acknowledged.intent.request.acknowledgeIntegrityFlags).toBe(true);
  });

  it("explains an origin mismatch instead of reloading as a version conflict", () => {
    const outcome = commandOutcomeOf(
      new FutrobApiError({
        status: 409,
        body: {
          code: "results.administrative_origin_mismatch",
          messageKey: "errors.results.administrative_origin_mismatch",
        },
      }),
    );
    expect(outcome).toEqual({
      ok: false,
      failure: "invalid",
      code: "results.administrative_origin_mismatch",
    });
  });
});
