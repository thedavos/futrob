import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { DEFAULT_GAME_EDITION } from "@futrob/api-contracts";
import { DemoEaWorld } from "../../apps/api/scripts/seed-demo/fake-ea.ts";
import { createFutrobClient } from "@futrob/sdk";
import { replayCounts } from "./session.ts";
import type { league } from "./league.ts";

export type League = Awaited<ReturnType<typeof league>>;

export async function sync({ home, away, world, base, kickoff, orgId, encounter }: League) {
  const other = world.addClub({
    number: base + 3,
    name: "Otro rival",
    squad: [{ gamertag: "Otro", position: "forward" }],
  });
  function play(minutes: number, a: string, b: string, x: number, y: number) {
    const at = new Date(kickoff);
    at.setUTCMinutes(at.getUTCMinutes() + minutes);
    world.addMatch({ homeClubId: a, awayClubId: b, homeGoals: x, awayGoals: y, occurredAt: at });
  }
  const a = home.clubId;
  const b = away.clubId;
  play(10, a, b, 2, 0);
  play(35, b, a, 4, 1);
  play(60, a, b, 2, 0);
  play(85, b, a, 3, 1);
  play(110, a, b, 5, 2);
  play(-600, a, b, 7, 0);
  play(125, a, other.clubId, 1, 1);
  // The seed numbers matches from 1. Give this run its own provider namespace.
  const snapshot = world.snapshot(kickoff);
  const matches = snapshot.matches.map((m, i) => ({ ...m, matchId: "7770" + base + "000" + i }));
  const serve = DemoEaWorld.fromSnapshot({ ...snapshot, matches }).fetcher();
  const server = createServer(async (request, response) => {
    const answer = await serve("http://127.0.0.1:8790" + request.url);
    response.writeHead(answer.status, { "Content-Type": "application/json" });
    response.end(await answer.text());
  });
  server.listen(8790, "127.0.0.1");
  await once(server, "listening");
  try {
    const search = await home.client.gameData.clubs.search({
      query: home.name,
      platform: "common-gen5",
    });
    assert.equal(search.clubs[0]?.externalClubId, a);
    const jobs = createFutrobClient({
      baseUrl: "http://localhost:8787/v1",
      getAccessToken: () => process.env.INTERNAL_JOB_SECRET,
    }).gameData.syncJobs;
    const job = await jobs.enqueue({
      organizationId: orgId,
      providerKey: "ea-clubs",
      externalClubId: a,
      platform: "common-gen5",
      gameEdition: DEFAULT_GAME_EDITION,
      matchType: "leagueMatch",
      maxResultCount: 50,
    });
    const completed = await jobs.run(job.id);
    assert.equal(completed.status, "succeeded");
    const beforeReplay = await replayCounts(orgId);
    assert.equal(beforeReplay.candidates, 5);
    assert.equal(beforeReplay.results, 0);
    assert.deepEqual(await jobs.run(job.id), completed);
    assert.deepEqual(await replayCounts(orgId), beforeReplay);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  const expected = matches
    .slice(0, 5)
    .map((m) => m.matchId)
    .sort();
  for (const team of [home, away]) {
    const data = await team.client.results.listEncounterCandidates(encounter);
    assert.ok(data.status === "ready", data.status);
    assert.deepEqual(data.candidates.map((c) => c.reference.externalId).sort(), expected);
  }
  return matches.slice(0, 4).map((m, i) => ({
    officialSlot: i % 2 === 0 ? (1 as const) : (2 as const),
    providerMatchRef: { providerKey: "ea-clubs" as const, externalId: m.matchId },
  }));
}
