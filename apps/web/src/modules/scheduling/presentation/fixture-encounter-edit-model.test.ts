import { describe, expect, it } from "vite-plus/test";
import { competitionFixtureView } from "./competition-fixture-view.ts";
import { groupsKnockoutFixture, swissFixture } from "./competition-fixture.fixtures.ts";
import {
  encounterEditDefaults,
  encounterPairingTeams,
  validateEncounterEdit,
} from "./fixture-encounter-edit-model.ts";

const groups = competitionFixtureView(groupsKnockoutFixture)!;
const groupA = groups.stages[0]!.rounds[0]!.encounters[0]!;
const semifinal = groups.stages[1]!.rounds[0]!.encounters[0]!;
const requestId = "00000000-0000-4000-8000-0000000000ed";

const edit = (values: Partial<ReturnType<typeof encounterEditDefaults>>) =>
  validateEncounterEdit({
    values: { ...encounterEditDefaults(groupA, groups.timeZone), ...values },
    encounter: groupA,
    timeZone: groups.timeZone,
    pairing: encounterPairingTeams(groups, groupA.id),
    requestId,
  });

describe("encounterPairingTeams", () => {
  it("offers the Teams of the same group for a group match", () => {
    expect(encounterPairingTeams(groups, groupA.id)?.map((team) => team.teamId)).toEqual([
      "team-cuervos",
      "team-maderas",
    ]);
  });

  it("keeps a place earned in an earlier stage, and every Swiss pairing, out of reach", () => {
    expect(encounterPairingTeams(groups, semifinal.id)).toBeNull();
    const swiss = competitionFixtureView(swissFixture)!;
    const paired = swiss.stages[0]!.rounds[0]!.encounters[0]!;
    expect(encounterPairingTeams(swiss, paired.id)).toBeNull();
  });
});

describe("validateEncounterEdit", () => {
  it("starts from the current kickoff in the competition time zone", () => {
    // 2026-10-12T01:00Z is 20:00 on 11 October in Lima.
    expect(encounterEditDefaults(groupA, groups.timeZone).startsAt).toBe("2026-10-11T20:00");
  });

  it("sends only a moved kickoff, read in the competition time zone, with the reason", () => {
    expect(edit({ startsAt: "2026-10-11T21:30", reason: " Cancha ocupada " })).toEqual({
      ok: true,
      request: {
        scheduledStartAt: "2026-10-12T02:30:00.000Z",
        reason: "Cancha ocupada",
        requestId,
      },
    });
  });

  it("sends a swapped pairing without touching the kickoff", () => {
    expect(
      edit({ homeTeamId: "team-maderas", awayTeamId: "team-cuervos", reason: "Localía" }),
    ).toEqual({
      ok: true,
      request: {
        homeTeamId: "team-maderas",
        awayTeamId: "team-cuervos",
        reason: "Localía",
        requestId,
      },
    });
  });

  it("keeps the stored seconds of a kickoff when only the pairing changes", () => {
    const precise = { ...groupA, scheduledStartAt: "2026-10-12T01:00:37.000Z" };
    expect(
      validateEncounterEdit({
        values: {
          ...encounterEditDefaults(precise, groups.timeZone),
          homeTeamId: "team-maderas",
          awayTeamId: "team-cuervos",
          reason: "Localía",
        },
        encounter: precise,
        timeZone: groups.timeZone,
        pairing: encounterPairingTeams(groups, groupA.id),
        requestId,
      }),
    ).toEqual({
      ok: true,
      request: {
        homeTeamId: "team-maderas",
        awayTeamId: "team-cuervos",
        reason: "Localía",
        requestId,
      },
    });
  });

  it("refuses a missing reason, a Team against itself or from another group, and an edit that changes nothing", () => {
    expect(edit({ startsAt: "2026-10-11T21:30", reason: "  " })).toEqual({
      ok: false,
      invalid: ["reason"],
    });
    expect(edit({ awayTeamId: "team-cuervos", reason: "x" })).toEqual({
      ok: false,
      invalid: ["pairing"],
    });
    expect(edit({ awayTeamId: "team-halcones", reason: "x" })).toEqual({
      ok: false,
      invalid: ["pairing"],
    });
    expect(edit({ reason: "x" })).toEqual({ ok: false, invalid: ["unchanged"] });
    expect(edit({ startsAt: "", reason: "x" })).toEqual({ ok: false, invalid: ["startsAt"] });
  });
});
