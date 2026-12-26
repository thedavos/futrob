import {
  asActorId,
  asCompetitionId,
  asEncounterId,
  asOrganizationId,
  asTeamId,
} from "@futrob/shared-kernel";
import { describe, expect, it } from "vite-plus/test";
import type { ManualMatchCapture } from "@futrob/game-data";
import { InMemoryManualMatchCaptureRepository } from "@/adapters/game-data/manual/manual-match-capture.repositories.ts";
import { InMemoryProviderMatchRepository } from "@/adapters/game-data/persistence/in-memory.repository.ts";
import {
  RepositoryProviderMatchReader,
  ResultSourceMatchReader,
  RosterTeamRepresentationReader,
} from "./bridges.ts";
import { InMemoryExternalClubConnectionRepository } from "@/adapters/teams/external-club-connection.repository.ts";
import { InMemoryTeamRepository } from "@/adapters/teams/team.repositories.ts";

const query = {
  organizationId: asOrganizationId("org-1"),
  acceptsProviderMatches: true,
  encounterId: asEncounterId("encounter-1"),
  homeTeamId: asTeamId("team-home"),
  awayTeamId: asTeamId("team-away"),
  window: {
    from: new Date("2026-09-14T02:00:00.000Z"),
    to: new Date("2026-09-15T14:00:00.000Z"),
  },
};

/** Connections of both Teams of the query, the away one saved in `awayOrganizationId`. */
async function connectionsOfSavedTeams(awayOrganizationId = query.organizationId) {
  const teams = new InMemoryTeamRepository();
  const createdAt = new Date("2026-08-01T00:00:00.000Z");
  for (const [id, organizationId] of [
    [query.homeTeamId, query.organizationId],
    [query.awayTeamId, awayOrganizationId],
  ] as const) {
    await teams.save({
      id,
      organizationId,
      name: id,
      createdAt,
      createdByActorId: asActorId("organizer"),
      creationKey: null,
    });
  }
  return new InMemoryExternalClubConnectionRepository(teams);
}

describe("RepositoryProviderMatchReader", () => {
  it("reports exactly which clubs are not connected", async () => {
    const connections = await connectionsOfSavedTeams();
    await connections.upsert({
      teamId: query.homeTeamId,
      providerKey: "ea-clubs",
      externalClubId: "club-home",
      externalClubName: "Home Club",
      gameEdition: "FC 26",
      platform: "common-gen5",
    });
    const reader = new RepositoryProviderMatchReader(
      new InMemoryProviderMatchRepository(),
      connections,
    );

    await expect(reader.listCandidatesForEncounter(query)).resolves.toEqual({
      status: "clubs_not_connected",
      sides: ["away"],
    });
  });

  it("does not mix connections from different providers", async () => {
    const connections = await connectionsOfSavedTeams();
    await connections.upsert({
      teamId: query.homeTeamId,
      providerKey: "ea-clubs",
      externalClubId: "club-home",
      externalClubName: "Home Club",
      gameEdition: "FC 26",
      platform: "common-gen5",
    });
    await connections.upsert({
      teamId: query.awayTeamId,
      providerKey: "manual",
      externalClubId: "club-away",
      externalClubName: "Away Club",
      gameEdition: "FC 26",
      platform: "common-gen5",
    });
    const reader = new RepositoryProviderMatchReader(
      new InMemoryProviderMatchRepository(),
      connections,
    );

    await expect(reader.listCandidatesForEncounter(query)).resolves.toEqual({
      status: "provider_mismatch",
    });
  });

  it("counts a connection of a Team in another organization as not connected", async () => {
    const connections = await connectionsOfSavedTeams(asOrganizationId("org-2"));
    for (const teamId of [query.homeTeamId, query.awayTeamId]) {
      await connections.upsert({
        teamId,
        providerKey: "ea-clubs",
        externalClubId: `club-${teamId}`,
        externalClubName: teamId,
        gameEdition: "FC 26",
        platform: "common-gen5",
      });
    }
    const reader = new RepositoryProviderMatchReader(
      new InMemoryProviderMatchRepository(),
      connections,
    );

    await expect(reader.listCandidatesForEncounter(query)).resolves.toEqual({
      status: "clubs_not_connected",
      sides: ["away"],
    });
  });
});

describe("ResultSourceMatchReader", () => {
  const capture: ManualMatchCapture = {
    id: "capture-1",
    organizationId: query.organizationId,
    competitionId: asCompetitionId("comp-1"),
    encounterId: query.encounterId,
    officialSlot: 1,
    home: { teamId: query.homeTeamId, name: "Home", goals: 2 },
    away: { teamId: query.awayTeamId, name: "Away", goals: 1 },
    players: [],
    game: { edition: "fc26", platform: "playstation", mode: "fc-clubs" },
    occurredAt: new Date("2026-09-14T20:00:00.000Z"),
    capturedByActorId: asActorId("captain"),
    capturedByTeamId: query.homeTeamId,
    createdAt: new Date("2026-09-14T22:00:00.000Z"),
  };

  async function readerWith(...captures: ManualMatchCapture[]) {
    const repository = new InMemoryManualMatchCaptureRepository();
    await repository.addMany(captures);
    return new ResultSourceMatchReader(
      new RepositoryProviderMatchReader(
        new InMemoryProviderMatchRepository(),
        new InMemoryExternalClubConnectionRepository(),
      ),
      repository,
    );
  }

  it("lists only captures of the current pairing inside the window of a manual Encounter", async () => {
    const reader = await readerWith(
      capture,
      { ...capture, id: "moved-away", occurredAt: new Date("2026-09-20T20:00:00.000Z") },
      { ...capture, id: "other-pairing", home: { ...capture.home, teamId: asTeamId("other") } },
      { ...capture, id: "other-encounter", encounterId: asEncounterId("encounter-2") },
    );

    const read = await reader.listCandidatesForEncounter({
      ...query,
      acceptsProviderMatches: false,
    });

    expect(read.status === "ready" && read.matches.map((match) => match.provider)).toEqual([
      { key: "manual", externalMatchId: "capture-1" },
    ]);
    expect((await reader.listCandidatesForEncounter(query)).status).toBe("clubs_not_connected");
  });

  it("never reads a capture through another organization or Encounter", async () => {
    const reader = await readerWith(capture);
    const ref = { providerKey: "manual" as const, externalId: capture.id };

    expect(await reader.getByExternalRef(ref, query)).toMatchObject({ id: capture.id });
    expect(
      await reader.getByExternalRef(ref, { ...query, organizationId: asOrganizationId("org-2") }),
    ).toBeNull();
    expect(
      await reader.getByExternalRef(ref, { ...query, encounterId: asEncounterId("encounter-2") }),
    ).toBeNull();
  });
});

describe("RosterTeamRepresentationReader", () => {
  const organizationId = asOrganizationId("org-1");
  const competitionId = asCompetitionId("competition-1");
  const teamId = asTeamId("team-home");
  const actorId = asActorId("actor-1");

  function reader(input: {
    readonly profile?: boolean;
    readonly role?: "captain" | "vice_captain" | "player";
    readonly membershipOrganization?: string;
    readonly entryStatus?: string | null;
  }) {
    return new RosterTeamRepresentationReader({
      profiles: {
        findByActor: async () => (input.profile === false ? null : ({ id: "profile-1" } as never)),
      },
      rosters: {
        findByTeamPlayerCompetition: async () =>
          ({
            organizationId: asOrganizationId(input.membershipOrganization ?? "org-1"),
            role: input.role ?? "captain",
          }) as never,
      },
      entries: {
        findByCompetitionAndTeam: async () =>
          input.entryStatus === null
            ? null
            : ({ status: input.entryStatus ?? "approved" } as never),
      },
    });
  }
  const ask = (source: RosterTeamRepresentationReader) =>
    source.findRepresentation({ actorId, organizationId, competitionId, teamId });

  it("accepts a captain or vice captain of a team with an approved entry", async () => {
    await expect(ask(reader({}))).resolves.toEqual({ teamId, role: "captain" });
    await expect(ask(reader({ role: "vice_captain" }))).resolves.toEqual({
      teamId,
      role: "vice_captain",
    });
  });

  it("denies players, missing profiles, other organizations and unapproved entries", async () => {
    await expect(ask(reader({ role: "player" }))).resolves.toBeNull();
    await expect(ask(reader({ profile: false }))).resolves.toBeNull();
    await expect(ask(reader({ membershipOrganization: "org-2" }))).resolves.toBeNull();
    await expect(ask(reader({ entryStatus: "pending" }))).resolves.toBeNull();
    await expect(ask(reader({ entryStatus: null }))).resolves.toBeNull();
  });
});
