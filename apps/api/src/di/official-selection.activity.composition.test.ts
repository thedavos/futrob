import type { ActivityAudienceRef, EmailIntent } from "@futrob/notifications";
import { RESULT_PERMISSION } from "@futrob/results";
import type { ProviderMatchRepository } from "@futrob/game-data";
import { asActorId, type ActorId } from "@futrob/shared-kernel";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { InMemoryProviderMatchRepository } from "@/adapters/game-data/persistence/in-memory.repository.ts";
import { PostgresProviderMatchRepository } from "@/adapters/game-data/persistence/postgres.repository.ts";
import {
  createIsolatedSchema,
  migrateIsolatedSchema,
  type IsolatedSchema,
} from "@/testing/isolated-schema.ts";
import { seedActors } from "@/testing/seed-actors.ts";
import {
  AWAY,
  AWAY_CAPTAIN,
  COMPETITION,
  ENCOUNTER,
  HOME,
  HOME_CAPTAIN,
  NOW,
  OPERATOR,
  ORG,
  providerMatch,
  seedComposition,
  slot,
} from "./official-selection.composition.fixture.ts";

const ORGANIZATION: ActivityAudienceRef = { audience: "organization", audienceId: ORG };
const AWAY_TEAM: ActivityAudienceRef = { audience: "team", audienceId: AWAY };
const HOME_TEAM: ActivityAudienceRef = { audience: "team", audienceId: HOME };
const ORGANIZER = asActorId("actor-selection-organizer");
const COMPETITION_STAFF = asActorId("actor-selection-competition-staff");
const DENIED_STAFF = asActorId("actor-selection-denied-staff");
const SYSTEM = asActorId("actor-system");

interface Backend {
  readonly pool: Pool | undefined;
  readonly matches: ProviderMatchRepository;
}

async function seed(backend: Backend) {
  const clock = { value: NOW, now: () => clock.value };
  const { matches } = backend;
  const seeded = await seedComposition({ ...backend, clock });
  const { modules } = seeded;
  if (backend.pool) {
    await seedActors(backend.pool, ORGANIZER, COMPETITION_STAFF, DENIED_STAFF, SYSTEM);
  }
  // Who reviews this competition: an organizer, a staff member of the competition only, and an
  // organization staff member explicitly denied the review in this competition.
  const joinedAt = NOW;
  await modules.organizations.repositories.memberships.add({
    organizationId: ORG,
    actorId: ORGANIZER,
    role: "organizer",
    createdAt: joinedAt,
  });
  await modules.organizations.repositories.memberships.add({
    organizationId: ORG,
    actorId: COMPETITION_STAFF,
    role: "member",
    createdAt: joinedAt,
  });
  await modules.competitions.membershipRepository.add({
    organizationId: ORG,
    competitionId: COMPETITION,
    actorId: COMPETITION_STAFF,
    role: "staff",
    createdAt: joinedAt,
  });
  await modules.organizations.repositories.memberships.add({
    organizationId: ORG,
    actorId: DENIED_STAFF,
    role: "staff",
    createdAt: joinedAt,
  });
  // Competition staff review results only where an organizer delegated it (ADR-0017).
  await modules.organizations.repositories.grants.upsert({
    id: "allow-review-in-competition",
    organizationId: ORG,
    actorId: COMPETITION_STAFF,
    permission: RESULT_PERMISSION.resultApprove,
    effect: "allow",
    scopeType: "competition",
    scopeId: COMPETITION,
    grantedByActorId: ORGANIZER,
    reason: null,
    createdAt: joinedAt,
    updatedAt: joinedAt,
  });
  await modules.organizations.repositories.grants.upsert({
    id: "deny-review-in-competition",
    organizationId: ORG,
    actorId: DENIED_STAFF,
    permission: RESULT_PERMISSION.resultApprove,
    effect: "deny",
    scopeType: "competition",
    scopeId: COMPETITION,
    grantedByActorId: ORGANIZER,
    reason: null,
    createdAt: joinedAt,
    updatedAt: joinedAt,
  });

  /** The email each recipient of a fact gets, by recipient. */
  async function emailed(eventId: string): Promise<ReadonlyMap<ActorId, EmailIntent>> {
    const deliveries = await modules.notifications.email.outbox.listByEvent(eventId);
    return new Map(deliveries.map((delivery) => [delivery.recipientActorId, delivery.intent]));
  }

  async function listed(audience: ActivityAudienceRef, pendingOnly = false) {
    const result = await modules.notifications.listActivities.execute({
      audiences: [audience],
      ...(pendingOnly ? { status: "open" as const, requiresAction: true } : {}),
    });
    if (!result.isOk()) throw new Error(result.error.code);
    return result.value.items;
  }

  async function propose() {
    const proposed = await modules.officialSelection.propose.execute({
      actorId: HOME_CAPTAIN,
      organizationId: ORG,
      encounterId: ENCOUNTER,
      actingTeamId: HOME,
      selections: slot("m-1"),
      expectedVersion: 0,
      commandKey: "propose",
    });
    if (!proposed.isOk()) throw new Error(`propose failed: ${proposed.error.code}`);
    return proposed.value.proposal!;
  }

  async function openDispute() {
    const input = {
      actorId: AWAY_CAPTAIN,
      organizationId: ORG,
      encounterId: ENCOUNTER,
      actingTeamId: AWAY,
      expectedVersion: 1,
      reason: "Wrong match",
      commandKey: "dispute",
    };
    const opened = await modules.officialSelection.openDispute.execute(input);
    if (!opened.isOk()) throw new Error(`dispute failed: ${opened.error.code}`);
    return { input, dispute: opened.value.dispute! };
  }

  async function confirm(proposalId: string, commandKey = "confirm") {
    const confirmed = await modules.officialSelection.confirm.execute({
      actorId: AWAY_CAPTAIN,
      organizationId: ORG,
      encounterId: ENCOUNTER,
      actingTeamId: AWAY,
      proposalId,
      expectedVersion: 1,
      commandKey,
    });
    if (!confirmed.isOk()) throw new Error(`confirm failed: ${confirmed.error.code}`);
    return confirmed.value;
  }

  async function returnToSelection(expectedVersion: number) {
    const returned = await modules.officialSelection.resolveDispute.execute({
      actorId: OPERATOR,
      organizationId: ORG,
      encounterId: ENCOUNTER,
      expectedVersion,
      decision: { type: "return_to_selection" },
      reason: "Play the match again",
      commandKey: `return-${expectedVersion}`,
    });
    if (!returned.isOk()) throw new Error(`return failed: ${returned.error.code}`);
    return returned.value;
  }

  return {
    ...seeded,
    matches,
    clock,
    listed,
    emailed,
    propose,
    confirm,
    openDispute,
    returnToSelection,
  };
}

const REVIEWERS = [COMPETITION_STAFF, ORGANIZER].sort();

function suite(backend: () => Promise<Backend>) {
  it("asks the rival team to confirm a proposal and watches it for the organization", async () => {
    const { listed, propose } = await seed(await backend());
    const proposal = await propose();

    expect(await listed(AWAY_TEAM, true)).toMatchObject([
      {
        kind: "selection_confirmation",
        sourceId: proposal.id,
        resourceType: "encounter",
        resourceId: ENCOUNTER,
        subject: { competitionName: "Copa", encounterLabel: "Home vs Away", teamName: "Home" },
        expiresAt: proposal.confirmationDeadline,
      },
    ]);
    expect(await listed(HOME_TEAM, true)).toEqual([]);
    expect(await listed(ORGANIZATION, true)).toEqual([]);
    expect((await listed(ORGANIZATION)).map((row) => [row.kind, row.status])).toEqual([
      ["selection_confirmation", "open"],
    ]);
  });

  it("opens a dispute once for the organization and closes it on resolution", async () => {
    const { modules, listed, propose, openDispute } = await seed(await backend());
    const proposal = await propose();
    const { input, dispute } = await openDispute();
    await modules.officialSelection.openDispute.execute(input);

    const pending = await listed(ORGANIZATION, true);
    expect(pending.map((row) => [row.kind, row.sourceId])).toEqual([["match_dispute", dispute.id]]);
    expect(await listed(AWAY_TEAM, true)).toEqual([]);

    await modules.officialSelection.reviewDispute.execute({
      actorId: OPERATOR,
      organizationId: ORG,
      encounterId: ENCOUNTER,
      expectedVersion: 2,
      commandKey: "review",
    });
    expect((await listed(ORGANIZATION, true)).map((row) => row.sourceId)).toEqual([dispute.id]);

    const resolved = await modules.officialSelection.resolveDispute.execute({
      actorId: OPERATOR,
      organizationId: ORG,
      encounterId: ENCOUNTER,
      expectedVersion: 3,
      decision: { type: "approve_proposal", proposalId: proposal.id },
      reason: "Evidence checked",
      commandKey: "resolve",
    });
    expect(resolved.isOk()).toBe(true);
    expect(await listed(ORGANIZATION, true)).toEqual([]);
    const recent = await listed(ORGANIZATION);
    expect(recent.find((row) => row.sourceId === dispute.id)).toMatchObject({
      status: "closed",
      closedByActorId: OPERATOR,
    });
  });

  it("closes a proposal when the rival confirms it", async () => {
    const { modules, listed, propose } = await seed(await backend());
    const proposal = await propose();
    const confirmed = await modules.officialSelection.confirm.execute({
      actorId: AWAY_CAPTAIN,
      organizationId: ORG,
      encounterId: ENCOUNTER,
      actingTeamId: AWAY,
      proposalId: proposal.id,
      expectedVersion: 1,
      commandKey: "confirm",
    });
    expect(confirmed.isOk() && confirmed.value.selection.status).toBe("approved");
    expect(await listed(AWAY_TEAM, true)).toEqual([]);
    expect((await listed(ORGANIZATION)).map((row) => [row.kind, row.status]).sort()).toEqual([
      ["official_result", "closed"],
      ["selection_confirmation", "closed"],
    ]);
  });

  it("closes the first proposal when the rival answers with an alternative", async () => {
    const { modules, listed, propose } = await seed(await backend());
    const first = await propose();
    const alternative = await modules.officialSelection.proposeAlternative.execute({
      actorId: AWAY_CAPTAIN,
      organizationId: ORG,
      encounterId: ENCOUNTER,
      actingTeamId: AWAY,
      proposalId: first.id,
      expectedVersion: 1,
      selections: slot("m-2"),
      reason: "It was the second one",
      commandKey: "alternative",
    });
    if (!alternative.isOk()) throw new Error("alternative failed");
    const status = alternative.value.selection.status;

    expect(await listed(AWAY_TEAM, true)).toEqual([]);
    const pendingForHome = await listed(HOME_TEAM, true);
    expect(pendingForHome.map((row) => row.sourceId)).toEqual(
      status === "awaiting_opponent_confirmation" ? [alternative.value.proposal!.id] : [],
    );
    const firstRow = (await listed(ORGANIZATION)).find((row) => row.sourceId === first.id);
    expect(firstRow).toMatchObject({ status: "closed", closedByActorId: AWAY_CAPTAIN });
  });

  it("closes the proposal when the rival rejects it", async () => {
    const { modules, listed, propose } = await seed(await backend());
    const proposal = await propose();
    const rejected = await modules.officialSelection.reject.execute({
      actorId: AWAY_CAPTAIN,
      organizationId: ORG,
      encounterId: ENCOUNTER,
      actingTeamId: AWAY,
      proposalId: proposal.id,
      expectedVersion: 1,
      reason: "Not this one",
      commandKey: "reject",
    });
    expect(rejected.isOk()).toBe(true);
    expect(await listed(AWAY_TEAM, true)).toEqual([]);
    expect((await listed(AWAY_TEAM))[0]).toMatchObject({
      status: "closed",
      closedByActorId: AWAY_CAPTAIN,
    });
  });

  it("closes the proposal when its confirmation window expires", async () => {
    const { modules, clock, listed, propose } = await seed(await backend());
    const proposal = await propose();
    clock.value = new Date(proposal.confirmationDeadline.getTime() + 60_000);
    const expired = await modules.officialSelection.expire.execute({
      actorId: asActorId("actor-system"),
      organizationId: ORG,
      encounterId: ENCOUNTER,
      proposalId: proposal.id,
    });
    expect(expired.isOk() && expired.value.status).toBe("expired");
    expect((await listed(AWAY_TEAM))[0]).toMatchObject({
      status: "closed",
      closedAt: clock.value,
      closedByActorId: null,
    });
  });

  it("closes the dispute when a Swiss withdrawal or round close cancels the selection", async () => {
    const { modules, listed, propose, openDispute } = await seed(await backend());
    await propose();
    const { input, dispute } = await openDispute();
    await modules.officialSelection.openDispute.execute(input);
    expect((await listed(ORGANIZATION, true)).map((row) => row.sourceId)).toEqual([dispute.id]);

    await modules.encounterOpenSelection.cancelOpen({
      organizationId: ORG,
      competitionId: COMPETITION,
      encounterId: ENCOUNTER,
      actorId: OPERATOR,
      reason: "Team withdrew",
    });

    expect(await listed(ORGANIZATION, true)).toEqual([]);
    expect(await listed(AWAY_TEAM, true)).toEqual([]);
    expect(await listed(HOME_TEAM, true)).toEqual([]);
    expect((await listed(ORGANIZATION)).find((row) => row.sourceId === dispute.id)).toMatchObject({
      status: "closed",
    });
  });

  it("emails the rival that the proposing Team proposed the matches", async () => {
    const { emailed, propose } = await seed(await backend());
    const proposal = await propose();

    const emails = await emailed(`activity:proposal:${proposal.id}`);

    expect(emails.get(AWAY_CAPTAIN)).toMatchObject({
      template: "proposed_selection",
      requiresAction: true,
      teamName: "Home",
    });
  });

  it("asks the competition reviewers, not a denied one, to review an unconfirmed proposal", async () => {
    const { modules, clock, listed, emailed, propose } = await seed(await backend());
    const proposal = await propose();
    clock.value = new Date(proposal.confirmationDeadline.getTime() + 60_000);

    const expired = await modules.officialSelection.expire.execute({
      actorId: SYSTEM,
      organizationId: ORG,
      encounterId: ENCOUNTER,
      proposalId: proposal.id,
    });

    expect(expired.isOk() && expired.value.status).toBe("expired");
    const pending = await listed(ORGANIZATION, true);
    expect(pending).toMatchObject([
      {
        kind: "selection_review",
        requiresAction: true,
        resourceId: ENCOUNTER,
        subject: { encounterLabel: "Home vs Away" },
      },
    ]);
    const emails = await emailed(`activity:selection_review:${pending[0]!.sourceId}`);
    expect([...emails.keys()].sort()).toEqual(REVIEWERS);
    expect(emails.get(ORGANIZER)).toMatchObject({
      template: "result_or_dispute",
      result: "review",
      path: `/orgs/${ORG}/competitions/${COMPETITION}/disputes`,
    });
  });

  it("asks for review when a confirmed match carries an integrity flag, and closes it on return", async () => {
    const { matches, listed, emailed, propose, confirm, returnToSelection } = await seed(
      await backend(),
    );
    await matches.upsertMany([
      {
        ...providerMatch("m-1"),
        metadata: { ...providerMatch("m-1").metadata, wasDisconnected: true },
      },
    ]);
    const proposal = await propose();

    const confirmed = await confirm(proposal.id);

    expect(confirmed.selection.status).toBe("organizer_review");
    const pending = await listed(ORGANIZATION, true);
    expect(pending.map((row) => [row.kind, row.requiresAction])).toEqual([
      ["selection_review", true],
    ]);
    const review = await emailed(`activity:selection_review:${pending[0]!.sourceId}`);
    expect([...review.keys()].sort()).toEqual(REVIEWERS);

    const returned = await returnToSelection(confirmed.selection.version);

    expect(returned.selection.status).toBe("selection_in_progress");
    expect(await listed(ORGANIZATION, true)).toEqual([]);
    for (const team of [HOME_TEAM, AWAY_TEAM]) {
      expect((await listed(team)).find((row) => row.kind === "organizer_decision")).toMatchObject({
        subject: { outcome: "selection_reopened", encounterLabel: "Home vs Away" },
      });
    }
  });

  it("tells both Teams when a dispute goes back to selection", async () => {
    const { modules, listed, emailed, propose, openDispute, returnToSelection } = await seed(
      await backend(),
    );
    await propose();
    const { dispute } = await openDispute();
    await modules.officialSelection.reviewDispute.execute({
      actorId: OPERATOR,
      organizationId: ORG,
      encounterId: ENCOUNTER,
      expectedVersion: 2,
      commandKey: "review",
    });

    await returnToSelection(3);
    await returnToSelection(3);

    expect((await listed(ORGANIZATION)).find((row) => row.sourceId === dispute.id)).toMatchObject({
      status: "closed",
    });
    const reopened = (await listed(HOME_TEAM)).filter((row) => row.kind === "organizer_decision");
    expect(reopened).toMatchObject([{ subject: { outcome: "selection_reopened" } }]);
    expect(
      (await listed(AWAY_TEAM)).filter((row) => row.kind === "organizer_decision"),
    ).toHaveLength(1);
    const emails = await emailed(`activity:organizer_decision:${reopened[0]!.sourceId}`);
    expect(emails.get(HOME_CAPTAIN)).toMatchObject({
      template: "organizer_decision",
      outcome: "selection_reopened",
      path: `/player/competitions/${COMPETITION}/matches`,
    });
    expect(emails.get(AWAY_CAPTAIN)).toMatchObject({ outcome: "selection_reopened" });
  });

  it("records the official result once for both Teams and emails the one that did not approve it", async () => {
    const { listed, emailed, propose, confirm } = await seed(await backend());
    const proposal = await propose();

    const confirmed = await confirm(proposal.id);
    await confirm(proposal.id);

    const approved = confirmed.approvedResult!;
    for (const team of [HOME_TEAM, AWAY_TEAM, ORGANIZATION]) {
      expect((await listed(team)).filter((row) => row.kind === "official_result")).toMatchObject([
        { status: "closed", requiresAction: false, subject: { encounterLabel: "Home vs Away" } },
      ]);
    }
    // The away captain approved it by confirming: only the other Team is told by email.
    const emails = await emailed(`activity:official_result:${approved.id}:${approved.revision}`);
    expect([...emails.keys()]).toEqual([HOME_CAPTAIN]);
    expect(emails.get(HOME_CAPTAIN)).toMatchObject({
      template: "result_or_dispute",
      result: "official",
    });
  });

  it("tells both Teams when the organizer voids the official result", async () => {
    const { modules, listed, emailed, propose, confirm } = await seed(await backend());
    const approved = (await confirm((await propose()).id)).approvedResult!;

    const voided = await modules.voidOfficialResultAndUnproject.execute({
      actorId: OPERATOR,
      officialResultId: approved.id,
      reason: "Wrong evidence",
    });

    expect(voided.isOk()).toBe(true);
    for (const team of [HOME_TEAM, AWAY_TEAM]) {
      expect((await listed(team)).find((row) => row.kind === "organizer_decision")).toMatchObject({
        status: "closed",
        subject: { outcome: "result_voided", encounterLabel: "Home vs Away" },
      });
    }
    const row = (await listed(HOME_TEAM)).find((entry) => entry.kind === "organizer_decision")!;
    const emails = await emailed(`activity:organizer_decision:${row.sourceId}`);
    expect([...emails.keys()].sort()).toEqual([AWAY_CAPTAIN, HOME_CAPTAIN].sort());
    expect(emails.get(AWAY_CAPTAIN)).toMatchObject({
      template: "organizer_decision",
      outcome: "result_voided",
    });
  });
}

describe("official selection activity (composition, in-memory stores)", () => {
  suite(async () => ({ pool: undefined, matches: new InMemoryProviderMatchRepository() }));
});

const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)("official selection activity (composition) on Postgres", () => {
  let isolated: IsolatedSchema;

  beforeAll(async () => {
    isolated = await createIsolatedSchema(databaseUrl ?? "", "official_selection_activity");
    await migrateIsolatedSchema(isolated.pool);
  });

  afterAll(async () => {
    await isolated?.drop();
  });

  suite(async () => {
    const schema = `"${isolated.schema}"`;
    await isolated.pool.query(
      `TRUNCATE ${schema}.organizations, ${schema}.actors, ${schema}.provider_matches RESTART IDENTITY CASCADE`,
    );
    return { pool: isolated.pool, matches: new PostgresProviderMatchRepository(isolated.pool) };
  });
});
