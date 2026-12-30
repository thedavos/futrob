import { correct } from "./review.ts";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "@e2e-dev/web";
import { expect } from "e2e";
import { capture } from "../evidence.ts";
import { checkEnvironment, denied, replayCounts } from "./session.ts";
import { league } from "./league.ts";
import { sync, type League } from "./provider.ts";

async function unpublished({ admin, home, orgId, id, portal, ref }: League) {
  const { standings } = await admin.statistics.getCompetitionStandings({
    organizationId: orgId,
    competitionId: id,
  });
  assert.ok(!standings || standings.rows.every((r) => r.played === 0 && r.points === 0));
  const personal = await home.client.statistics.getMyStatistics({ competitionId: id });
  assert.equal(personal.statistics?.matchesPlayed ?? 0, 0);
  const { calendar } = await portal.getCalendar(ref);
  assert.equal(calendar.entries[0].score, null);
}

const independent = process.env.FUTROB_E2E_SCORING === "independent_matches";
test(
  "E2E-01 · Dos capitanes, " +
    (independent ? "puntos por partido" : "marcador agregado") +
    ", disputa y corrección",
  async ({ app, screen, browser }) => {
    checkEnvironment(app.baseUrl);
    const game = await league(independent ? "independent_matches" : "aggregate_score", {
      app,
      screen,
      browser,
    });
    const { admin, orgId, home, away, id, encounter, portal, ref } = game;
    const candidates = await sync(game);
    const selections = candidates.slice(0, 2);
    await unpublished(game);
    const input = {
      actingTeamId: home.id,
      selections,
      expectedVersion: 0,
      commandKey: randomUUID(),
    };
    const propose = () => home.client.results.proposeOfficialSelection(orgId, encounter, input);
    // RES-08: drop the successful BFF response before the SDK can read it.
    await assert.rejects(
      home.losingClient().results.proposeOfficialSelection(orgId, encounter, input),
      /response lost after commit/,
    );
    const readSelection = () => admin.results.getOperatorOfficialSelection(orgId, encounter);
    const saved = await readSelection();
    assert.equal(saved.proposals.length, 1);
    const proposal = await propose();
    assert.equal(proposal.replayed, true);
    assert.equal(proposal.proposal?.id, saved.proposals[0].id);
    assert.ok(proposal.proposal);
    assert.equal(proposal.selection.status, "awaiting_opponent_confirmation");
    assert.deepEqual(await readSelection(), saved);
    await denied(
      home.client.results.proposeOfficialSelection(orgId, encounter, {
        ...input,
        expectedVersion: 1,
      }),
      [409],
    );
    const reply = {
      expectedVersion: proposal.selection.version,
      commandKey: randomUUID(),
      actingTeamId: away.id,
    };
    const proposalId = proposal.proposal.id;
    await denied(
      home.client.results.confirmOfficialSelection(orgId, encounter, proposalId, {
        ...reply,
        actingTeamId: home.id,
        commandKey: randomUUID(),
      }),
      [403, 409, 422],
    );
    await denied(
      away.client.results.confirmOfficialSelection(orgId, encounter, proposalId, {
        ...reply,
        expectedVersion: 0,
        commandKey: randomUUID(),
      }),
      [409],
    );
    await unpublished(game);
    const confirm = () =>
      away.client.results.confirmOfficialSelection(orgId, encounter, proposalId, reply);
    const decision = await confirm();
    assert.equal(decision.selection.status, "approved");
    assert.ok(decision.approvedResult);
    assert.equal(decision.approvedResult.approvalBasis, "team_agreement");
    const snapshot = async () => ({
      counts: await replayCounts(orgId),
      actions: (await admin.results.getOperatorOfficialSelection(orgId, encounter)).actions
        .map((a) => a.id)
        .sort(),
      audit: (await admin.audit.list(orgId, { competitionId: id, limit: 100 })).entries,
      activities: (await away.client.activities.listMine()).activities.map((a) => a.id).sort(),
    });
    const beforeReplay = await snapshot();
    assert.equal(beforeReplay.counts.matches, 2);
    assert.equal(beforeReplay.counts.results, 1);
    assert.equal(beforeReplay.counts.players, 4);
    assert.equal(beforeReplay.counts.teams, 4);
    assert.ok(beforeReplay.counts.emails > 0);
    assert.ok(beforeReplay.actions.length > 0 && beforeReplay.activities.length > 0);
    const approvals = beforeReplay.audit.filter((entry) => entry.action === "results.approved");
    assert.equal(approvals.length, 1);
    assert.equal(approvals[0].object.id, encounter);
    const second = await confirm();
    assert.deepEqual(await snapshot(), beforeReplay);
    assert.equal(second.replayed, true);
    assert.equal(second.approvedResult?.id, decision.approvedResult.id);
    const { encounter: detail } = await home.client.encounters.getMatchCenter(orgId, encounter);
    assert.equal(detail.approvedResultId, decision.approvedResult.id);
    const score = [
      { homeGoals: 2, awayGoals: 0 },
      { homeGoals: 1, awayGoals: 4 },
    ];
    assert.deepEqual(detail.score, score);
    const scope = { organizationId: orgId, competitionId: id };
    const { standings } = await admin.statistics.getCompetitionStandings(scope);
    assert.deepEqual(
      standings?.rows.map((r) => [r.teamId, r.points, r.goalDifference]),
      [
        [away.id, 3, 1],
        [home.id, independent ? 3 : 0, -1],
      ],
    );
    const { rankings } = await admin.statistics.getCompetitionRankings({
      ...scope,
      kind: "scorer",
    });
    assert.deepEqual(
      rankings[0].rows.map((r) => [r.teamId, r.value]),
      [
        [away.id, 4],
        [home.id, 3],
      ],
    );
    const { teams } = await admin.statistics.getCompetitionTeamStatistics(scope);
    for (const [team, goals] of [
      [home, 3],
      [away, 4],
    ] as const) {
      const stats = teams.find((t) => t.teamId === team.id);
      assert.equal(stats?.matchesPlayed, 2);
      assert.equal(stats.totals.goals, goals);
      const personal = await team.client.statistics.getMyStatistics({ competitionId: id });
      assert.equal(personal.statistics?.matchesPlayed, 2);
      assert.equal(personal.statistics.totals.goals, goals);
    }
    const { calendar } = await portal.getCalendar(ref);
    assert.deepEqual(calendar.entries[0].score, score);
    assert.doesNotMatch(JSON.stringify(calendar), /externalId|providerMatchRef|commandKey/);
    await app.open("/" + ref.organizationSlug + "/" + id + "/standings");
    const winner = screen.getByRole("row").filter({ hasText: away.name });
    await expect(winner.getByRole("cell").last()).toHaveText("3");
    await browser.reload();
    await expect(winner.getByRole("cell").last()).toHaveText("3");
    await capture(app, screen, "E2E-01-tabla");
    const original = decision.approvedResult.id;
    const reason = "Se revisará el segundo partido";
    assert.equal((await admin.results.voidOfficialResult(original, { reason })).status, "voided");
    await unpublished(game);
    await correct(game, original, candidates.slice(2), independent);
  },
);
