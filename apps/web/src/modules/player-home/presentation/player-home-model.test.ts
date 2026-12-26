import { describe, expect, it } from "vite-plus/test";
import type {
  AccessibleCompetitionDto,
  NextEncounterDto,
  PlayerRecentProviderMatchDto,
} from "@futrob/api-contracts";
import {
  resolvePlayerHome,
  homeLead,
  nextLeadChange,
  fixtureLabel,
  type PlayerHomeFacts,
  type PlayerHomeLayout,
} from "./player-home-model.ts";

const lastMatch: PlayerRecentProviderMatchDto = {
  kind: "played",
  listedExternalClubId: "club-cuervos",
  listedMvpDisplayName: null,
  appearance: {
    externalPlayerId: "davos282",
    displayName: "davos282",
    externalClubId: "club-cuervos",
    position: "ST",
    minutesPlayed: 12,
    goals: 0,
    assists: 1,
    shots: 2,
    passAttempts: 6,
    passesMade: 4,
    tackleAttempts: 0,
    tacklesMade: 0,
    saves: null,
    yellowCards: 0,
    redCards: 0,
    isMvp: true,
    rating: 10,
  },
  match: {
    id: "match-1",
    provider: { key: "ea-clubs", externalMatchId: "ea-1" },
    game: { edition: "fc26", platform: "common-gen5", mode: "leagueMatch" },
    occurredAt: "2026-09-06T04:42:00.000Z",
    home: {
      externalClubId: "club-cuervos",
      name: "Cuervos FC1",
      goals: 6,
      imageUrl: null,
    },
    away: {
      externalClubId: "club-maderas",
      name: "MADERAS FC",
      goals: 0,
      imageUrl: null,
    },
    metadata: {
      durationSeconds: 540,
      wasDisconnected: false,
      winnerByForfeit: false,
      completeness: "complete",
    },
  },
};

const nextEncounter: NextEncounterDto = {
  encounterId: "encounter-1",
  competition: {
    id: "competition-liga",
    organizationId: "org-1",
    name: "Liga Futrob",
    timeZone: "America/Lima",
  },
  round: { number: 4, total: 10 },
  scheduledStartAt: "2026-09-08T02:00:00.000Z",
  officialMatchCount: 1,
  home: {
    teamId: "team-cuervos",
    name: "Cuervos FC1",
    externalClub: {
      providerKey: "ea-clubs",
      externalClubId: "club-cuervos",
      name: "Cuervos FC1",
      platform: "common-gen5",
      gameEdition: "fc26",
      imageUrl: null,
    },
  },
  away: {
    teamId: "team-maderas",
    name: "MADERAS FC",
    externalClub: {
      providerKey: "ea-clubs",
      externalClubId: "club-maderas",
      name: "MADERAS FC",
      platform: "common-gen5",
      gameEdition: "fc26",
      imageUrl: null,
    },
  },
};

const competition: AccessibleCompetitionDto = {
  role: "player",
  competition: {
    id: "competition-liga",
    organizationId: "org-1",
    name: "Liga Futrob",
    status: "published",
    modality: "fc-clubs",
    exploreListing: "listed",
    resultSource: "ea-clubs",
    manualPlayerStatsEnabled: false,
    gameEdition: "fc26",
    platform: "playstation",
    region: "south-america",
    timeZone: "America/Lima",
    format: "league",
    teams: { min: 2, max: null },
    schedule: { startsOn: null, endsOn: null },
    cover: { kind: "preset", preset: "cup" },
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-01T00:00:00.000Z",
  },
};

function facts(overrides: Partial<PlayerHomeFacts> = {}): PlayerHomeFacts {
  return {
    club: { kind: "selected", id: "club-cuervos", name: "Cuervos FC1", imageUrl: null },
    ea: { kind: "linked", gamertag: "davos282" },
    matches: { kind: "some", last: lastMatch },
    competitions: [competition],
    nextEncounter,
    pendingInvitations: 2,
    gameProfile: null,
    ...overrides,
  };
}

const nextHero = { kind: "next-encounter" as const, encounter: nextEncounter };
const jumpHero = { kind: "no-competitions" as const };
const pendingInvites = { kind: "pending" as const, count: 2 };
const emptyInvites = { kind: "empty" as const };
const linkedEa = { kind: "linked" as const, gamertag: "davos282" };
const unlinkedEa = { kind: "unlinked" as const };
const statsPerf = { kind: "stats" as const, profile: null };
const emptyPerf = { kind: "empty-matches" as const };
const lockedPerf = { kind: "locked" as const };
const lastSlot = { kind: "last-match" as const, last: lastMatch };
const emptyLast = { kind: "empty-matches" as const };
const lockedLast = { kind: "locked" as const };
const listComps = { kind: "list" as const, competitions: [competition] };
const emptyComps = { kind: "empty" as const };

const matrix: readonly {
  readonly name: string;
  readonly facts: PlayerHomeFacts;
  readonly expected: Pick<
    PlayerHomeLayout,
    "hero" | "invitations" | "eaCard" | "performance" | "lastMatch" | "competitions"
  >;
}[] = [
  {
    name: "1 Datos completos",
    facts: facts(),
    expected: {
      hero: nextHero,
      invitations: pendingInvites,
      eaCard: linkedEa,
      performance: statsPerf,
      lastMatch: lastSlot,
      competitions: listComps,
    },
  },
  {
    name: "2 Sin invitaciones",
    facts: facts({ pendingInvitations: 0 }),
    expected: {
      hero: nextHero,
      invitations: emptyInvites,
      eaCard: linkedEa,
      performance: statsPerf,
      lastMatch: lastSlot,
      competitions: listComps,
    },
  },
  {
    name: "3 Partidos e invitaciones",
    facts: facts({ competitions: [], nextEncounter: null }),
    expected: {
      hero: jumpHero,
      invitations: pendingInvites,
      eaCard: linkedEa,
      performance: statsPerf,
      lastMatch: lastSlot,
      competitions: emptyComps,
    },
  },
  {
    name: "4 Solo actividad de juego",
    facts: facts({ competitions: [], nextEncounter: null, pendingInvitations: 0 }),
    expected: {
      hero: jumpHero,
      invitations: emptyInvites,
      eaCard: linkedEa,
      performance: statsPerf,
      lastMatch: lastSlot,
      competitions: emptyComps,
    },
  },
  {
    name: "5 Competiciones e invitaciones, sin apariciones",
    facts: facts({ matches: { kind: "none" } }),
    expected: {
      hero: nextHero,
      invitations: pendingInvites,
      eaCard: linkedEa,
      performance: emptyPerf,
      lastMatch: emptyLast,
      competitions: listComps,
    },
  },
  {
    name: "6 Competiciones, sin apariciones",
    facts: facts({ matches: { kind: "none" }, pendingInvitations: 0 }),
    expected: {
      hero: nextHero,
      invitations: emptyInvites,
      eaCard: linkedEa,
      performance: emptyPerf,
      lastMatch: emptyLast,
      competitions: listComps,
    },
  },
  {
    name: "7 Vinculado, con invitaciones",
    facts: facts({ matches: { kind: "none" }, competitions: [], nextEncounter: null }),
    expected: {
      hero: jumpHero,
      invitations: pendingInvites,
      eaCard: linkedEa,
      performance: emptyPerf,
      lastMatch: emptyLast,
      competitions: emptyComps,
    },
  },
  {
    name: "8 Vinculado, esperando actividad",
    facts: facts({
      matches: { kind: "none" },
      competitions: [],
      nextEncounter: null,
      pendingInvitations: 0,
    }),
    expected: {
      hero: jumpHero,
      invitations: emptyInvites,
      eaCard: linkedEa,
      performance: emptyPerf,
      lastMatch: emptyLast,
      competitions: emptyComps,
    },
  },
  {
    name: "9 Actividad de Futrob, pendiente de vinculación",
    facts: facts({ ea: { kind: "unlinked" }, matches: { kind: "unavailable" } }),
    expected: {
      hero: nextHero,
      invitations: pendingInvites,
      eaCard: unlinkedEa,
      performance: lockedPerf,
      lastMatch: lockedLast,
      competitions: listComps,
    },
  },
  {
    name: "10 Competiciones, pendiente de vinculación",
    facts: facts({
      ea: { kind: "unlinked" },
      matches: { kind: "unavailable" },
      pendingInvitations: 0,
    }),
    expected: {
      hero: nextHero,
      invitations: emptyInvites,
      eaCard: unlinkedEa,
      performance: lockedPerf,
      lastMatch: lockedLast,
      competitions: listComps,
    },
  },
  {
    name: "11 Invitaciones para empezar",
    facts: facts({
      ea: { kind: "unlinked" },
      matches: { kind: "unavailable" },
      competitions: [],
      nextEncounter: null,
    }),
    expected: {
      hero: jumpHero,
      invitations: pendingInvites,
      eaCard: unlinkedEa,
      performance: lockedPerf,
      lastMatch: lockedLast,
      competitions: emptyComps,
    },
  },
  {
    name: "12 Vacío inicial",
    facts: facts({
      ea: { kind: "unlinked" },
      matches: { kind: "unavailable" },
      competitions: [],
      nextEncounter: null,
      pendingInvitations: 0,
    }),
    expected: {
      hero: jumpHero,
      invitations: emptyInvites,
      eaCard: unlinkedEa,
      performance: lockedPerf,
      lastMatch: lockedLast,
      competitions: emptyComps,
    },
  },
];

describe("resolvePlayerHome", () => {
  it.each(matrix)("$name", ({ facts: input, expected }) => {
    expect(resolvePlayerHome(input)).toMatchObject({ kind: "dashboard", ...expected });
  });

  it("keeps the only competition as a fallback when no encounter is scheduled", () => {
    expect(resolvePlayerHome(facts({ nextEncounter: null })).hero).toEqual({
      kind: "no-upcoming",
      competitionId: competition.competition.id,
    });
  });

  it("does not choose between several competitions without a fixture", () => {
    const other = { ...competition, competition: { ...competition.competition, id: "cup" } };
    expect(
      resolvePlayerHome(facts({ competitions: [competition, other], nextEncounter: null })).hero,
    ).toEqual({
      kind: "no-upcoming",
      competitionId: null,
    });
  });

  it("shows the empty onboarding grid without a club or EA account", () => {
    expect(
      resolvePlayerHome(
        facts({
          club: { kind: "none" },
          ea: { kind: "unlinked" },
          matches: { kind: "unavailable" },
          competitions: [],
          nextEncounter: null,
          pendingInvitations: 0,
        }),
      ),
    ).toEqual({
      kind: "onboarding",
      hero: { kind: "onboarding" },
      invitations: { kind: "onboarding" },
      eaCard: unlinkedEa,
      performance: { kind: "onboarding" },
      lastMatch: { kind: "onboarding" },
      competitions: { kind: "onboarding" },
    });
  });

  it("asks for a club when EA is linked but none is selected", () => {
    expect(
      resolvePlayerHome(
        facts({
          club: { kind: "none" },
          matches: { kind: "none" },
          nextEncounter: null,
          pendingInvitations: 0,
        }),
      ),
    ).toEqual({
      kind: "select-club",
      hero: { kind: "select-club" },
      invitations: emptyInvites,
      eaCard: linkedEa,
      performance: { kind: "onboarding" },
      lastMatch: { kind: "onboarding" },
      competitions: listComps,
    });
  });
});

describe("adaptive player Home", () => {
  const afterMatch = new Date("2026-09-06T06:00:00Z");
  it("leads with the latest appearance until the two-hour reminder window", () => {
    const layout = resolvePlayerHome(facts());
    expect(homeLead(layout, afterMatch)).toBe("player");
    expect(homeLead(layout, new Date("2026-09-07T23:59:59Z"))).toBe("player");
    expect(homeLead(layout, new Date("2026-09-08T00:00:00Z"))).toBe("matchday");
    expect(homeLead(layout, new Date("2026-09-08T02:00:01Z"))).toBe("player");
    expect(homeLead(resolvePlayerHome(facts({ nextEncounter: null })), afterMatch)).toBe("player");
  });
  it("shows the first-match prompt first when there is no fixture or EA history", () => {
    const layout = resolvePlayerHome(
      facts({ matches: { kind: "none" }, competitions: [], nextEncounter: null }),
    );
    expect(homeLead(layout, afterMatch)).toBe("player");
    expect(nextLeadChange(layout, afterMatch)).toBeNull();
  });
  it("switches at the reminder boundary and immediately after kickoff", () => {
    const layout = resolvePlayerHome(facts());
    const before = new Date("2026-09-07T23:59:59.999Z");
    const kickoff = new Date("2026-09-08T02:00:00.000Z");
    const started = new Date("2026-09-08T02:00:00.001Z");
    expect(nextLeadChange(layout, before)).toBe(1);
    expect(homeLead(layout, kickoff)).toBe("matchday");
    expect(nextLeadChange(layout, kickoff)).toBe(1);
    expect(homeLead(layout, started)).toBe("player");
    expect(nextLeadChange(layout, started)).toBeNull();
  });
  it("keeps a club-only result secondary and never substitutes a personal appearance", () => {
    const missed = {
      kind: "not_played" as const,
      match: lastMatch.match,
      listedExternalClubId: lastMatch.listedExternalClubId,
      listedMvpDisplayName: null,
    };
    const layout = resolvePlayerHome(facts({ matches: { kind: "some", last: missed } }));
    expect(homeLead(layout, afterMatch)).toBe("matchday");
    expect(homeLead(resolvePlayerHome(facts({ matches: { kind: "none" } })), afterMatch)).toBe(
      "matchday",
    );
    expect(homeLead(resolvePlayerHome(facts({ club: { kind: "none" } })), afterMatch)).toBe(
      "setup",
    );
  });
  it("only abbreviates a fixture when the selected club identifies one side", () => {
    expect(fixtureLabel(nextEncounter, "club-cuervos")).toBe("vs MADERAS FC");
    expect(fixtureLabel(nextEncounter, "club-maderas")).toBe("vs Cuervos FC1");
    expect(fixtureLabel(nextEncounter, "other")).toBe("Cuervos FC1 vs MADERAS FC");
    expect(
      fixtureLabel(
        { ...nextEncounter, home: { ...nextEncounter.home, externalClub: null } },
        "club-cuervos",
      ),
    ).toBe("Cuervos FC1 vs MADERAS FC");
  });
});

describe("a player whose active competitions are all manual", () => {
  const manual: AccessibleCompetitionDto = {
    ...competition,
    competition: { ...competition.competition, resultSource: "manual" },
  };
  const incomplete = facts({
    club: { kind: "none" },
    ea: { kind: "unlinked" },
    matches: { kind: "unavailable" },
  });

  it.each([
    ["no EA data at all", incomplete],
    ["an account without a club", { ...incomplete, ea: facts().ea }],
    ["a club without an account", { ...incomplete, club: facts().club }],
  ])("sees the next encounter instead of EA setup with %s", (_, state) => {
    expect(resolvePlayerHome({ ...state, competitions: [manual] })).toMatchObject({
      kind: "dashboard",
      hero: nextHero,
      eaCard: { kind: "not-needed" },
      competitions: { kind: "list" },
    });
  });

  it("keeps EA setup when another active competition reads its results from EA", () => {
    expect(resolvePlayerHome({ ...incomplete, competitions: [manual, competition] }).kind).toBe(
      "onboarding",
    );
  });

  it("keeps the EA cards of a player who linked everything", () => {
    expect(resolvePlayerHome(facts({ competitions: [manual] })).eaCard).toEqual(linkedEa);
  });
});
