import { asCompetitionId, asOrganizationId } from "@futrob/shared-kernel";
import { describe, expect, it, vi } from "vite-plus/test";
import { publishLeagueWithFixture } from "@/http/contract/published-league.ts";
import { deferred } from "@/testing/deferred.ts";
import {
  singleFlightPublicReaders,
  type PublicCompetitionReaders,
} from "./single-flight-readers.ts";

const scope = {
  organizationId: asOrganizationId("org-1"),
  competitionId: asCompetitionId("comp-1"),
};

function countingReaders() {
  const list = vi.fn<PublicCompetitionReaders["calendar"]["list"]>(async () => []);
  const ranking = vi.fn<PublicCompetitionReaders["rankings"]["read"]>(async () => null);
  const standings = vi.fn<PublicCompetitionReaders["standings"]["read"]>(async () => null);
  const readers = singleFlightPublicReaders({
    calendar: { list },
    rankings: { read: ranking },
    standings: { read: standings },
    bracket: { read: async () => null },
    rules: { read: async () => null },
    teams: {
      identitiesOf: async () => new Map(),
      listParticipants: async () => [],
      findByRef: async () => null,
    },
    players: { namesOf: async () => new Map(), rosterNamesOf: async () => [] },
  });
  return { readers, list, ranking, standings };
}

describe("singleFlightPublicReaders", () => {
  it("shares a read only for the same organization, competition, section and parameters", async () => {
    const { readers, list, ranking, standings } = countingReaders();
    const elsewhere = { ...scope, organizationId: asOrganizationId("org-2") };

    await Promise.all([
      readers.calendar.list(scope),
      // The defaults written out are the same read.
      readers.calendar.list(scope, { share: false, fixtures: false }),
      readers.calendar.list(scope, { share: true }),
      readers.calendar.list(elsewhere),
      readers.rankings.read(scope, "scorer"),
      readers.rankings.read(scope, "scorer"),
      readers.rankings.read(scope, "assister"),
      readers.standings.read(scope),
    ]);

    expect(list).toHaveBeenCalledTimes(3);
    expect(ranking).toHaveBeenCalledTimes(2);
    expect(standings).toHaveBeenCalledTimes(1);
  });

  it("reads again after a failure", async () => {
    const { readers, standings } = countingReaders();
    standings.mockRejectedValueOnce(new Error("statement timeout"));

    const failed = await Promise.allSettled([
      readers.standings.read(scope),
      readers.standings.read(scope),
    ]);
    expect(failed.map((read) => read.status)).toEqual(["rejected", "rejected"]);
    await expect(readers.standings.read(scope)).resolves.toBeNull();
    expect(standings).toHaveBeenCalledTimes(2);
  });
});

describe("concurrent public reads over HTTP", () => {
  it("loads once for many spectators, and still checks the publication for each", async () => {
    const { app, modules, organizationId, competitionId } = await publishLeagueWithFixture();
    const organization = await modules.organizations.repositories.organizations.getById(
      asOrganizationId(organizationId),
    );
    const calendar = () =>
      app.request(
        `/api/v1/public/organizations/${organization?.slug}/competitions/${competitionId}/calendar`,
      );
    const results = modules.results.results;
    const read = results.listScoresByCompetition.bind(results);
    const gate = deferred();
    const started = deferred();
    const scores = vi
      .spyOn(results, "listScoresByCompetition")
      .mockImplementation(async (...args) => {
        started.resolve();
        await gate.promise;
        return read(...args);
      });
    const gateReads = vi.spyOn(modules.competitions.discovery, "findById");

    const spectators = Array.from({ length: 10 }, calendar);
    await started.promise;
    // The organizer cancels while that read is in flight: the next spectator is refused at once.
    const draft = await modules.competitions.repository.findById(
      asOrganizationId(organizationId),
      asCompetitionId(competitionId),
    );
    if (!draft) throw new Error("competition missing");
    await modules.competitions.repository.saveDraft({
      ...draft,
      competition: { ...draft.competition, status: "draft" },
    });
    expect((await calendar()).status).toBe(404);
    gate.resolve();

    const responses = await Promise.all(spectators);
    expect(responses.map((response) => response.status)).toEqual(responses.map(() => 200));
    const [first, ...rest] = await Promise.all(responses.map((response) => response.text()));
    for (const body of rest) expect(body).toBe(first);
    expect(scores).toHaveBeenCalledTimes(1);
    expect(gateReads).toHaveBeenCalledTimes(11);
  });
});
