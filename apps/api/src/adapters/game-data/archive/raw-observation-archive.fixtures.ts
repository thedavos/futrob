import type { RawProviderObservation } from "@futrob/game-data";

export function rawObservation(
  id: string,
  overrides: Partial<RawProviderObservation> = {},
): RawProviderObservation {
  return {
    id,
    providerKey: "ea-clubs",
    resourceType: "match",
    externalResourceId: `match-${id}`,
    endpointKey: "/clubs/matches",
    payloadHash: `hash-${id}`,
    storageRef: "inline",
    payload: { matchId: id, name: "Peña «Ñandú»\nline", scores: [1, null, true] },
    observedAt: new Date("2026-10-01T00:00:00.123Z"),
    httpStatus: 200,
    schemaVersion: "ea-clubs.match.v1",
    ingestionContext: {
      externalClubId: "10754",
      platform: "common-gen5",
      gameEdition: "fc26",
      matchType: "friendlyMatch",
    },
    ...overrides,
  };
}
