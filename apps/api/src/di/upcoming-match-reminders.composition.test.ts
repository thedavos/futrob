import { runUpcomingMatchRemindersResponseSchema } from "@futrob/api-contracts";
import type { CompetitionStatus } from "@futrob/competitions";
import type { ProviderMatchRepository } from "@futrob/game-data";
import { asFixtureStageId } from "@futrob/scheduling";
import { asEncounterId, asOfficialMatchSlotId, asTeamId, type TeamId } from "@futrob/shared-kernel";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { InMemoryProviderMatchRepository } from "@/adapters/game-data/persistence/in-memory.repository.ts";
import { PostgresProviderMatchRepository } from "@/adapters/game-data/persistence/postgres.repository.ts";
import { createApp } from "@/app.ts";
import { INTERNAL_JOB_SECRET } from "@/http/http-app.harness.ts";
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
  seedComposition,
} from "./official-selection.composition.fixture.ts";

/** Issue #367: participants hear of each OfficialMatch once, in the 2 h before its current start. */

const SCHEDULING_SYSTEM = "actor-scheduling-system";
const KICKOFF = new Date("2026-09-20T20:00:00.000Z");
const SLOT_2 = new Date("2026-09-20T22:30:00.000Z");
const MINUTE = 60_000;

interface Backend {
  readonly pool: Pool | undefined;
  readonly matches: ProviderMatchRepository;
}

async function seed(backend: Backend) {
  const clock = { value: NOW, now: () => clock.value };
  const { modules } = await seedComposition({
    ...backend,
    clock,
    schedulingSystemActorId: SCHEDULING_SYSTEM,
  });
  if (backend.pool) await seedActors(backend.pool, SCHEDULING_SYSTEM);
  // The first Encounter plays two OfficialMatches: slot 2 starts 2 h 30 min after slot 1.
  await modules.scheduling.encounters.upsert({
    encounterId: ENCOUNTER,
    organizationId: ORG,
    competitionId: COMPETITION,
    homeTeamId: HOME,
    awayTeamId: AWAY,
    scheduledStartAt: KICKOFF,
    officialMatchCount: 2,
    stageId: asFixtureStageId("stage-1"),
  });
  const slot = (number: 1 | 2, scheduledStartAt: Date) => ({
    id: asOfficialMatchSlotId(`${ENCOUNTER}:official-match:${number}`),
    encounterId: ENCOUNTER,
    organizationId: ORG,
    competitionId: COMPETITION,
    slot: number,
    status: "scheduled" as const,
    scheduledStartAt,
    createdAt: NOW,
  });
  await modules.scheduling.officialMatches.saveSchedules([slot(1, KICKOFF), slot(2, SLOT_2)]);
  // The fixture's second Encounter started days before: no run reminds it.

  const run = async (at: Date) => {
    clock.value = at;
    const result = await modules.runUpcomingMatchReminders.execute();
    if (!result.isOk()) throw result.error;
    return result.value;
  };
  const reminders = async (teamId: TeamId) => {
    const listed = await modules.notifications.listActivities.execute({
      audiences: [{ audience: "team", audienceId: teamId }],
    });
    if (!listed.isOk()) throw listed.error;
    const rows = listed.value.items
      .filter((row) => row.kind === "upcoming_match")
      .sort((left, right) => left.sourceId.localeCompare(right.sourceId));
    const emails = await Promise.all(
      rows.map((row) =>
        modules.notifications.email.outbox.listByEvent(`activity:upcoming_match:${row.sourceId}`),
      ),
    );
    return { rows, emails: emails.flat() };
  };
  const moveSlot2 = (scheduledStartAt: Date) =>
    modules.scheduling.officialMatches.saveSchedules([slot(1, KICKOFF), slot(2, scheduledStartAt)]);
  return { modules, clock, run, reminders, moveSlot2 };
}

function suite(backend: () => Promise<Backend>) {
  it("answers the Cron through the internal route, with service auth only", async () => {
    const { modules } = await seed(await backend());
    const app = createApp({
      modules,
      checkDbHealth: () => Promise.resolve("skipped"),
      internalJobSecret: INTERNAL_JOB_SECRET,
      correlationLogger: { info: () => {}, error: () => {} },
    });
    const path = "/v1/internal/notifications/upcoming-matches/run";

    expect((await app.request(path, { method: "POST" })).status).toBe(401);
    const ran = await app.request(path, {
      method: "POST",
      headers: { Authorization: `Bearer ${INTERNAL_JOB_SECRET}` },
    });
    expect(ran.status).toBe(200);
    expect(runUpcomingMatchRemindersResponseSchema.parse(await ran.json())).toEqual({
      reminded: 0,
    });
  });

  it("reminds every Encounter of a crowded kickoff once, past one page of the window", async () => {
    const { modules, run } = await seed(await backend());
    // 201 more single-match Encounters start with the first one: more than a page.
    for (let index = 0; index < 201; index++) {
      await modules.scheduling.encounters.upsert({
        encounterId: asEncounterId(`enc-crowded-${String(index).padStart(3, "0")}`),
        organizationId: ORG,
        competitionId: COMPETITION,
        homeTeamId: HOME,
        awayTeamId: AWAY,
        scheduledStartAt: KICKOFF,
        officialMatchCount: 1,
        stageId: asFixtureStageId("stage-1"),
      });
    }
    const inWindow = new Date(KICKOFF.getTime() - 90 * MINUTE);

    const one = vi.spyOn(modules.competitions.repository, "findById");
    const many = vi.spyOn(modules.competitions.repository, "findByIds");
    expect(await run(inWindow)).toEqual({ reminded: 202 });
    // The competition is read once per run, not once per Encounter it has in the window.
    expect(one.mock.calls.length).toBeLessThanOrEqual(1);
    expect(many).toHaveBeenCalledTimes(1);
    // Every later run of the window skips them before opening a transaction.
    const record = vi.spyOn(modules.notifications.writer, "record");
    expect(await run(inWindow)).toEqual({ reminded: 0 });
    expect(record).not.toHaveBeenCalled();
  });

  it("reminds the Team that replaces another in an Encounter already reminded", async () => {
    const { modules, run, reminders } = await seed(await backend());
    const inWindow = new Date(KICKOFF.getTime() - 90 * MINUTE);
    expect(await run(inWindow)).toEqual({ reminded: 1 });

    const replacement = asTeamId("team-replacement");
    await modules.teams.repositories.teams.save({
      id: replacement,
      organizationId: ORG,
      name: "Replacement",
      createdAt: NOW,
      createdByActorId: OPERATOR,
      creationKey: null,
    });
    await modules.scheduling.encounters.upsert({
      encounterId: ENCOUNTER,
      organizationId: ORG,
      competitionId: COMPETITION,
      homeTeamId: HOME,
      awayTeamId: replacement,
      scheduledStartAt: KICKOFF,
      officialMatchCount: 2,
      stageId: asFixtureStageId("stage-1"),
    });

    expect(await run(inWindow)).toEqual({ reminded: 1 });
    expect(await run(inWindow)).toEqual({ reminded: 0 });
    expect((await reminders(replacement)).rows).toMatchObject([
      { subject: { competitionName: "Copa", encounterLabel: "Home vs Replacement" } },
    ]);
    expect((await reminders(HOME)).rows).toHaveLength(1);
  });

  it.each(["paused", "finished", "archived"] as const)(
    "does not remind the matches of a %s competition",
    async (status) => {
      const { modules, run, reminders } = await seed(await backend());
      const setStatus = async (next: CompetitionStatus) => {
        const draft = (await modules.competitions.repository.findById(ORG, COMPETITION))!;
        const { status: previous } = draft.competition;
        await modules.competitions.repository.changeStatus(
          { ...draft, competition: { ...draft.competition, status: next } },
          previous,
        );
        return previous;
      };
      const playing = await setStatus(status);
      const inWindow = new Date(KICKOFF.getTime() - 90 * MINUTE);

      expect(await run(inWindow)).toEqual({ reminded: 0 });
      expect((await reminders(HOME)).rows).toEqual([]);

      await setStatus(playing);
      expect(await run(inWindow)).toEqual({ reminded: 1 });
    },
  );

  it("reminds both Teams of each slot once, inside the 2 h before its current start", async () => {
    const { run, reminders, moveSlot2 } = await seed(await backend());

    expect(await run(new Date(KICKOFF.getTime() - 121 * MINUTE))).toEqual({ reminded: 0 });
    expect((await reminders(HOME)).rows).toEqual([]);

    const inWindow = new Date(KICKOFF.getTime() - 90 * MINUTE);
    expect(await run(inWindow)).toEqual({ reminded: 1 });
    expect(await run(inWindow)).toEqual({ reminded: 0 });
    for (const teamId of [HOME, AWAY]) {
      expect((await reminders(teamId)).rows).toMatchObject([
        {
          kind: "upcoming_match",
          status: "closed",
          requiresAction: false,
          resourceId: ENCOUNTER,
          subject: { competitionName: "Copa", encounterLabel: "Home vs Away" },
        },
      ]);
    }
    const { emails: kickoffEmails } = await reminders(HOME);
    expect(
      kickoffEmails
        .map((email) => [email.recipientActorId, email.intent] as const)
        .sort(([left], [right]) => left.localeCompare(right)),
    ).toEqual(
      [AWAY_CAPTAIN, HOME_CAPTAIN].map((captain) => [
        captain,
        expect.objectContaining({
          template: "upcoming_match",
          startsAt: KICKOFF.toISOString(),
          path: `/player/competitions/${COMPETITION}/matches`,
        }),
      ]),
    );

    // Slot 1 has started; slot 2 enters its window.
    const afterKickoff = new Date(KICKOFF.getTime() + 60 * MINUTE);
    expect(await run(afterKickoff)).toEqual({ reminded: 1 });
    expect(await run(afterKickoff)).toEqual({ reminded: 0 });
    expect((await reminders(AWAY)).rows).toHaveLength(2);

    // Slot 2 moves: its new start is the one participants must know.
    const moved = new Date(SLOT_2.getTime() + 15 * MINUTE);
    await moveSlot2(moved);
    expect(await run(afterKickoff)).toEqual({ reminded: 1 });
    const { emails } = await reminders(HOME);
    expect(emails.map((email) => email.intent).filter((intent) => "startsAt" in intent)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ startsAt: KICKOFF.toISOString() }),
        expect.objectContaining({ startsAt: SLOT_2.toISOString() }),
        expect.objectContaining({ startsAt: moved.toISOString() }),
      ]),
    );
  });
}

describe("upcoming match reminders composition (in-memory stores)", () => {
  suite(async () => ({ pool: undefined, matches: new InMemoryProviderMatchRepository() }));
});

const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)("upcoming match reminders composition on Postgres", () => {
  let isolated: IsolatedSchema;

  beforeAll(async () => {
    isolated = await createIsolatedSchema(databaseUrl ?? "", "upcoming_match_reminders");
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
