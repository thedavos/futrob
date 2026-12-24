import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { League, sync } from "./provider.ts";
import { denied } from "./session.ts";

export async function correct(
  game: League,
  original: string,
  selections: Awaited<ReturnType<typeof sync>>,
  independent: boolean,
) {
  const { orgId, id, home, away, admin, staff, encounter, portal, ref } = game;
  const read = () => admin.results.getOperatorOfficialSelection(orgId, encounter);
  const closed = await read();
  assert.equal(closed.selection?.status, "voided");
  assert.equal(closed.approvedResultId, null);
  const next = await home.client.results.proposeOfficialSelection(orgId, encounter, {
    expectedVersion: closed.selection.version,
    actingTeamId: home.id,
    selections,
    commandKey: randomUUID(),
  });
  assert.ok(next.proposal);
  const reason = "El segundo encuentro corresponde a una revancha";
  const dispute = await away.client.results.openMatchDispute(orgId, encounter, {
    actingTeamId: away.id,
    expectedVersion: next.selection.version,
    commandKey: randomUUID(),
    reason,
  });
  assert.equal(dispute.selection.status, "disputed");
  const queue = () => staff.client.results.listCompetitionDisputes(orgId, id);
  const scope = { organizationId: orgId, competitionId: id };
  const targetActorId = (await staff.session()).actorId;
  const permission = "encounters.results.approve";
  const checkAccess = async (allowed: boolean) => {
    const access = await staff.client.authorization.getEffectiveAccess(scope, [permission]);
    assert.equal(access.actorId, targetActorId);
    assert.equal(
      access.permissions.find((entry) => entry.permission === permission)?.allowed,
      allowed,
    );
  };
  const reviewCommand = {
    expectedVersion: dispute.selection.version,
    commandKey: randomUUID(),
    reason: "Revisar la segunda referencia",
  };
  const review = () => staff.client.results.reviewMatchDispute(orgId, encounter, reviewCommand);
  await checkAccess(false);
  await denied(queue(), [404]);
  await denied(review(), [403], "results.official_result_forbidden");
  const grant = await admin.authorization.upsertGrant({
    ...scope,
    targetActorId,
    permission,
    effect: "allow",
    scopeType: "competition",
    scopeId: id,
  });
  await checkAccess(true);
  assert.equal((await queue()).disputes[0].encounterId, encounter);
  const reviewed = await review();
  assert.equal(reviewed.replayed, false);
  assert.equal((await review()).replayed, true);
  const beforeRevocation = await read();
  assert.equal(beforeRevocation.selection?.status, "organizer_review");
  await admin.authorization.deleteGrant(grant.id, scope);
  await checkAccess(false);
  await denied(queue(), [404]);
  // ORG-07: even a previously successful command must recheck the current grant.
  await denied(review(), [403], "results.official_result_forbidden");
  const resolve = {
    expectedVersion: reviewed.selection.version,
    commandKey: randomUUID(),
    reason: "Revisión de ambos horarios",
    decision: { type: "approve_proposal" as const, proposalId: next.proposal.id },
  };
  await denied(
    staff.client.results.resolveMatchDispute(orgId, encounter, resolve),
    [403],
    "results.official_result_forbidden",
  );
  assert.deepEqual(await read(), beforeRevocation);
  const { entries } = await admin.audit.list(orgId, { competitionId: id, limit: 100 });
  const changes = entries.filter((entry) => entry.action.startsWith("authorization.grant."));
  assert.deepEqual(changes.map((entry) => entry.action).sort(), [
    "authorization.grant.created",
    "authorization.grant.deleted",
  ]);
  for (const entry of changes) {
    assert.equal(entry.actorId, game.organizerId);
    assert.equal(entry.competitionId, id);
    assert.equal(entry.object.type, "actor");
    assert.equal(entry.object.id, targetActorId);
  }
  const resolved = await admin.results.resolveMatchDispute(orgId, encounter, resolve);
  assert.equal(resolved.approvedResult?.revision, 2);
  assert.equal(resolved.approvedResult.approvalBasis, "operator_resolution");
  assert.notEqual(resolved.approvedResult.id, original);
  const old = await admin.results.voidOfficialResult(original, {
    reason: "Repetición de la primera anulación",
  });
  assert.equal(old.status, "voided");
  assert.equal((await read()).approvedResultId, resolved.approvedResult.id);
  const { calendar } = await portal.getCalendar(ref);
  assert.equal(calendar.entries[0].status, "official");
  assert.deepEqual(calendar.entries[0].score, [
    { homeGoals: 2, awayGoals: 0 },
    { homeGoals: 1, awayGoals: 3 },
  ]);
  const table = await admin.statistics.getCompetitionStandings(scope);
  assert.deepEqual(
    table.standings?.rows.map((row) => row.points),
    independent ? [3, 3] : [1, 1],
  );
  assert.ok(!JSON.stringify(calendar).includes(reason));
  assert.equal(
    (await home.client.statistics.getMyStatistics({ competitionId: id })).statistics?.matchesPlayed,
    2,
  );
  await admin.competitions.pause(orgId, id);
  assert.equal((await portal.getCalendar(ref)).calendar.entries[0].status, "official");
  await admin.competitions.resume(orgId, id);
  await admin.competitions.finish(orgId, id);
  assert.equal((await portal.getCalendar(ref)).calendar.entries[0].status, "official");
  await admin.competitions.archive(orgId, id);
  await denied(portal.getCalendar(ref), [404]);
}
