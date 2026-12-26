import type {
  ListManualCandidatesResponse,
  ManualCandidateDto,
  ManualPlayerLineDto,
  OfficialSelectionViewDto,
} from "@futrob/api-contracts";
import type { OfficialSlot } from "@futrob/sdk";

/** Matches of `encounterView()`: 15 and 17 September 2026. */
const STARTS = { 1: "2026-09-15T01:00:00.000Z", 2: "2026-09-17T01:30:00.000Z" } as const;

export const manualLine = (
  playerProfileId: string,
  teamId: string,
  stats: Partial<ManualPlayerLineDto> = {},
): ManualPlayerLineDto => ({
  playerProfileId,
  teamId,
  goals: 0,
  assists: 0,
  yellowCards: 0,
  redCards: 0,
  ...stats,
});

export function manualCandidate(
  externalId: string,
  officialSlot: OfficialSlot,
  [home, away]: readonly [number, number],
  overrides: Partial<ManualCandidateDto> = {},
): ManualCandidateDto {
  return {
    reference: { providerKey: "manual", externalId },
    officialSlot,
    home: { teamId: "team-home", name: "Cuervos FC", goals: home },
    away: { teamId: "team-away", name: "Maderas FC", goals: away },
    players: [],
    occurredAt: STARTS[officialSlot],
    capturedByActorId: "actor-home-captain",
    capturedByTeamId: "team-home",
    capturedAt: "2026-09-17T02:30:00.000Z",
    ...overrides,
  };
}

/** What Cuervos entered: 2–1 with scorers and 0–0. Proposals `m-1`/`m-2` point here. */
export const homeCaptures: readonly ManualCandidateDto[] = [
  manualCandidate("m-1", 1, [2, 1], {
    players: [
      manualLine("player-ana", "team-home", { goals: 2, yellowCards: 1 }),
      manualLine("player-bruno", "team-home", { assists: 1 }),
      manualLine("player-dario", "team-away", { goals: 1 }),
    ],
  }),
  manualCandidate("m-2", 2, [0, 0]),
];

/** What Maderas entered for match 2 instead; the alternative proposal's `m-3`. */
export const awayCapture = manualCandidate("m-3", 2, [0, 1], {
  capturedByActorId: "actor-away-captain",
  capturedByTeamId: "team-away",
  capturedAt: "2026-09-17T04:00:00.000Z",
});

export function manualList(
  overrides: Partial<ListManualCandidatesResponse> = {},
): ListManualCandidatesResponse {
  const playerStatsEnabled = overrides.playerStatsEnabled ?? true;
  return {
    encounterId: "encounter-1",
    playerStatsEnabled,
    slots: [
      { officialSlot: 1, scheduledStartAt: STARTS[1] },
      { officialSlot: 2, scheduledStartAt: STARTS[2] },
    ],
    home: {
      teamId: "team-home",
      name: "Cuervos FC",
      roster: playerStatsEnabled
        ? [
            { playerProfileId: "player-ana", displayName: "Ana10" },
            { playerProfileId: "player-bruno", displayName: "BrunoGK" },
            { playerProfileId: "player-nameless", displayName: null },
          ]
        : [],
    },
    away: {
      teamId: "team-away",
      name: "Maderas FC",
      roster: playerStatsEnabled
        ? [{ playerProfileId: "player-dario", displayName: "Dario7" }]
        : [],
    },
    candidates: [],
    ...overrides,
  };
}

/** The same selection with every slot backed by a result typed in by hand. */
export function withManualReferences(view: OfficialSelectionViewDto): OfficialSelectionViewDto {
  return {
    ...view,
    proposals: view.proposals.map((proposal) => ({
      ...proposal,
      slots: proposal.slots.map((slot) => ({
        ...slot,
        providerMatchRef: { ...slot.providerMatchRef, providerKey: "manual" as const },
      })),
    })),
    integrityFlags: [],
  };
}
