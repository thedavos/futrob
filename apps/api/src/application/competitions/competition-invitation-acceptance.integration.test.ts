import { createInvitationResponseSchema } from "@futrob/api-contracts";
import { CompetitionNotFound } from "@futrob/competitions";
import { asActorId, err, type ClockPort } from "@futrob/shared-kernel";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { createApp } from "@/app.ts";
import { createModules } from "@/di/create-modules.ts";
import {
  INTERNAL_JOB_SECRET,
  onboardingCompetition,
  serviceHeaders,
  stubFetch,
} from "@/http/http-app.harness.ts";
import { createOrganizationCompetitionFixture } from "@/http/organization-competition.fixture.ts";
import { parseResponse } from "@/http/parse-response.ts";
import { createIsolatedSchema, migrateIsolatedSchema } from "@/testing/isolated-schema.ts";
import { seedActors } from "@/testing/seed-actors.ts";

const databaseUrl = process.env.TEST_DATABASE_URL;
const suite = describe.skipIf(!databaseUrl);
const ACCEPT_PATH = "/v1/competitions/invitations/accept";

/** A clock the test moves forward between the inspection and the claim. */
class MovableClock implements ClockPort {
  current = new Date();
  now(): Date {
    return new Date(this.current);
  }
}

suite("competition invitation acceptance on Postgres", () => {
  let migrated: Awaited<ReturnType<typeof createIsolatedSchema>>;
  let pool: Pool;
  const applicationName = `competition_invite_${randomUUID().replaceAll("-", "").slice(0, 16)}`;

  beforeAll(async () => {
    migrated = await createIsolatedSchema(databaseUrl ?? "", "competition_invite_accept");
    await migrateIsolatedSchema(migrated.pool);
    // Its own pool, so the lock waits it looks for are only this suite's requests.
    pool = new Pool({
      connectionString: databaseUrl,
      options: `-c search_path=${migrated.schema}`,
      application_name: applicationName,
    });
  });

  afterAll(async () => {
    await pool?.end();
    await migrated?.drop();
  });

  async function setup(input: { readonly invitation?: Record<string, unknown> } = {}) {
    const clock = new MovableClock();
    // Onboarding creates one organization per actor, so every case has its own organizer.
    const organizer = `organizer-${randomUUID()}`;
    await seedActors(pool, organizer);
    const modules = createModules({
      fetcher: stubFetch,
      eaClubsBaseUrl: "https://example.test",
      pool,
      clock,
    });
    const app = createApp({
      modules,
      internalJobSecret: INTERNAL_JOB_SECRET,
      correlationLogger: { info: () => undefined, error: () => undefined },
      checkDbHealth: async () => "ok",
    });
    const { organizationId, competition } = await createOrganizationCompetitionFixture(app, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        name: `Liga ${randomUUID()}`,
        competition: onboardingCompetition,
        gameAccount: null,
      }),
    });
    const competitionId = competition.competition.id;
    const created = await app.request(
      `/v1/organizations/${organizationId}/competitions/${competitionId}/invitations`,
      {
        method: "POST",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({ role: "player", ...input.invitation }),
      },
    );
    const invitation = await parseResponse(createInvitationResponseSchema, created);
    const accept = (actorId: string) =>
      app.request(ACCEPT_PATH, {
        method: "POST",
        headers: serviceHeaders(actorId),
        body: JSON.stringify({ token: invitation.token }),
      });
    return { app, modules, clock, organizationId, competitionId, invitation, accept };
  }

  async function membershipsOf(actorId: string, organizationId: string) {
    const organization = await pool.query(
      `SELECT role FROM organization_memberships WHERE organization_id = $1 AND actor_id = $2`,
      [organizationId, actorId],
    );
    const competition = await pool.query(
      `SELECT role FROM competition_memberships WHERE organization_id = $1 AND actor_id = $2`,
      [organizationId, actorId],
    );
    const redemptions = await pool.query(
      `SELECT invitation_id FROM organization_invitation_redemptions WHERE actor_id = $1`,
      [actorId],
    );
    return {
      organization: organization.rowCount,
      competition: competition.rowCount,
      redemptions: redemptions.rowCount,
    };
  }

  async function organizerOf(organizationId: string): Promise<string> {
    const result = await pool.query<{ actor_id: string }>(
      `SELECT actor_id FROM organization_memberships
       WHERE organization_id = $1 AND role = 'organizer'`,
      [organizationId],
    );
    return result.rows[0]!.actor_id;
  }

  async function invitationRow(invitationId: string) {
    const result = await pool.query(
      `SELECT status, accepted_by_actor_id, redeemed_count
       FROM organization_invitations WHERE id = $1`,
      [invitationId],
    );
    return result.rows[0];
  }

  it.each([
    { policy: "single", invitation: {}, loserCode: "organizations.invitation_invalid" },
    {
      policy: "multi",
      invitation: { redeemPolicy: "multi", maxRedemptions: 1 },
      loserCode: "organizations.invitation_exhausted",
    },
  ])(
    "lets exactly one of two concurrent actors redeem a $policy invitation with one use",
    async ({ invitation, loserCode }) => {
      const { organizationId, invitation: created, accept } = await setup({ invitation });
      const actors = [`racer-a-${randomUUID()}`, `racer-b-${randomUUID()}`] as const;
      await seedActors(pool, ...actors);

      // Hold the invitation row so both requests reach the claim before either commits.
      const blocker = await pool.connect();
      await blocker.query("BEGIN");
      await blocker.query(`SELECT id FROM organization_invitations WHERE id = $1 FOR UPDATE`, [
        created.invitationId,
      ]);
      const requests = actors.map((actorId) => accept(actorId));
      let responses: Response[];
      try {
        await waitForLockWaiters(pool, applicationName, 2, requests);
        await blocker.query("COMMIT");
        responses = await Promise.all(requests);
      } finally {
        await blocker.query("ROLLBACK").catch(() => undefined);
        blocker.release();
        await Promise.allSettled(requests);
      }

      const statuses = responses.map((response) => response.status);
      expect([...statuses].sort()).toEqual([200, 409]);
      const winner = actors[statuses.indexOf(200)]!;
      const loser = actors[statuses.indexOf(409)]!;
      expect(await responses[statuses.indexOf(409)]!.json()).toMatchObject({ code: loserCode });
      expect(await membershipsOf(winner, organizationId)).toMatchObject({
        organization: 1,
        competition: 1,
      });
      expect(await membershipsOf(loser, organizationId)).toEqual({
        organization: 0,
        competition: 0,
        redemptions: 0,
      });
    },
  );

  it("leaves no membership when the invitation is revoked between inspection and claim", async () => {
    const { modules, organizationId, invitation, accept } = await setup();
    const actorId = `revoked-${randomUUID()}`;
    await seedActors(pool, actorId);
    const inspect = modules.organizations.inspectCompetitionInvitation;
    const original = inspect.execute.bind(inspect);
    vi.spyOn(inspect, "execute").mockImplementationOnce(async (input) => {
      const inspected = await original(input);
      await pool.query(`UPDATE organization_invitations SET status = 'revoked' WHERE id = $1`, [
        invitation.invitationId,
      ]);
      return inspected;
    });

    const response = await accept(actorId);

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "organizations.invitation_revoked" });
    expect(await membershipsOf(actorId, organizationId)).toEqual({
      organization: 0,
      competition: 0,
      redemptions: 0,
    });
  });

  it("leaves no membership when the invitation expires between inspection and claim", async () => {
    const { modules, clock, organizationId, invitation, accept } = await setup({
      invitation: { expiresInMs: 60_000 },
    });
    const actorId = `expired-${randomUUID()}`;
    await seedActors(pool, actorId);
    const inspect = modules.organizations.inspectCompetitionInvitation;
    const original = inspect.execute.bind(inspect);
    vi.spyOn(inspect, "execute").mockImplementationOnce(async (input) => {
      const inspected = await original(input);
      clock.current = new Date(Date.parse(invitation.expiresAt) + 1);
      return inspected;
    });

    const response = await accept(actorId);

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "organizations.invitation_expired" });
    expect(await membershipsOf(actorId, organizationId)).toEqual({
      organization: 0,
      competition: 0,
      redemptions: 0,
    });
  });

  it.each([
    { policy: "single", invitation: { expiresInMs: 60_000 } },
    {
      policy: "multi",
      invitation: { expiresInMs: 60_000, redeemPolicy: "multi", maxRedemptions: 3 },
    },
  ])(
    "rejects a $policy invitation that expires while its claim waits for the row",
    async ({ invitation: options }) => {
      const { clock, organizationId, invitation, accept } = await setup({ invitation: options });
      const actorId = `expires-waiting-${randomUUID()}`;
      await seedActors(pool, actorId);
      const before = await invitationRow(invitation.invitationId);

      const blocker = await pool.connect();
      await blocker.query("BEGIN");
      await blocker.query(`SELECT id FROM organization_invitations WHERE id = $1 FOR UPDATE`, [
        invitation.invitationId,
      ]);
      const request = accept(actorId);
      let response: Response;
      try {
        await waitForLockWaiters(pool, applicationName, 1, [request]);
        clock.current = new Date(Date.parse(invitation.expiresAt) + 1);
        await blocker.query("COMMIT");
        response = await request;
      } finally {
        await blocker.query("ROLLBACK").catch(() => undefined);
        blocker.release();
        await Promise.allSettled([request]);
      }

      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ code: "organizations.invitation_expired" });
      expect(await invitationRow(invitation.invitationId)).toEqual(before);
      expect(await membershipsOf(actorId, organizationId)).toEqual({
        organization: 0,
        competition: 0,
        redemptions: 0,
      });
    },
  );

  it.each([
    { policy: "single", invitation: {} },
    { policy: "multi", invitation: { redeemPolicy: "multi", maxRedemptions: 3 } },
  ])(
    "rolls back the $policy claim and the organization membership when join fails",
    async ({ invitation: options }) => {
      const { modules, organizationId, invitation, accept } = await setup({
        invitation: options,
      });
      const actorId = `join-fails-${randomUUID()}`;
      await seedActors(pool, actorId);
      const before = await invitationRow(invitation.invitationId);
      vi.spyOn(modules.competitions.join, "execute").mockResolvedValueOnce(
        err(
          new CompetitionNotFound({
            code: "competitions.not_found",
            message: "Competition removed during the acceptance",
          }),
        ),
      );

      const failed = await accept(actorId);

      expect(failed.status).toBe(404);
      expect(await failed.json()).toMatchObject({ code: "competitions.not_found" });
      expect(await invitationRow(invitation.invitationId)).toEqual(before);
      expect(await membershipsOf(actorId, organizationId)).toEqual({
        organization: 0,
        competition: 0,
        redemptions: 0,
      });

      const retried = await accept(actorId);
      expect(retried.status).toBe(200);
      expect(await membershipsOf(actorId, organizationId)).toMatchObject({
        organization: 1,
        competition: 1,
      });
    },
  );

  it("answers 404 without consuming the invitation when the competition is missing", async () => {
    const { modules, organizationId, invitation, accept } = await setup();
    const actorId = `missing-competition-${randomUUID()}`;
    await seedActors(pool, actorId);
    vi.spyOn(modules.competitions.getDraft, "execute").mockResolvedValueOnce(null);

    const response = await accept(actorId);

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: "competitions.not_found" });
    expect(await invitationRow(invitation.invitationId)).toMatchObject({
      status: "pending",
      accepted_by_actor_id: null,
    });
    expect(await membershipsOf(actorId, organizationId)).toEqual({
      organization: 0,
      competition: 0,
      redemptions: 0,
    });
  });

  it("lets one of two admissions on different paths take the last staff seat", async () => {
    const { app, organizationId, competitionId, accept } = await setup();
    const organizer = await organizerOf(organizationId);
    const promoted = `seat-promoted-${randomUUID()}`;
    const invited = `seat-invited-${randomUUID()}`;
    await seedActors(pool, promoted, invited);
    expect((await accept(promoted)).status).toBe(200);
    const staffInvitation = await parseResponse(
      createInvitationResponseSchema,
      await app.request(`/v1/organizations/${organizationId}/invitations`, {
        method: "POST",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({ role: "staff" }),
      }),
    );

    // Hold the organization's seat lock so both admissions queue on it before either commits.
    const blocker = await pool.connect();
    await blocker.query("BEGIN");
    await blocker.query(`SELECT pg_advisory_xact_lock(hashtextextended('staff-seats:' || $1, 0))`, [
      organizationId,
    ]);
    const requests = [
      app.request(
        `/v1/organizations/${organizationId}/competitions/${competitionId}/members/${promoted}/role`,
        {
          method: "PATCH",
          headers: serviceHeaders(organizer),
          body: JSON.stringify({ role: "staff" }),
        },
      ),
      app.request("/v1/organizations/invitations/accept", {
        method: "POST",
        headers: serviceHeaders(invited),
        body: JSON.stringify({ token: staffInvitation.token }),
      }),
    ];
    let responses: Response[];
    try {
      await waitForLockWaiters(pool, applicationName, 2, requests, "%pg_advisory_xact_lock%");
      await blocker.query("COMMIT");
      responses = await Promise.all(requests);
    } finally {
      await blocker.query("ROLLBACK").catch(() => undefined);
      blocker.release();
      await Promise.allSettled(requests);
    }

    const statuses = responses.map((response) => response.status);
    expect([...statuses].sort()).toEqual([200, 402]);
    expect(await responses[statuses.indexOf(402)]!.json()).toMatchObject({
      code: "organizations.staff_limit_reached",
    });
    const plan = await app.request(`/v1/organizations/${organizationId}/billing/plan`, {
      headers: serviceHeaders(organizer),
    });
    expect(await plan.json()).toMatchObject({ usage: { staffMembers: 2 } });
    const seats = await pool.query(
      `SELECT actor_id FROM organization_memberships
       WHERE organization_id = $1 AND role IN ('organizer', 'staff')
       UNION
       SELECT actor_id FROM competition_memberships
       WHERE organization_id = $1 AND role = 'staff'`,
      [organizationId],
    );
    expect(seats.rows.map((row) => row.actor_id).sort()).toEqual(
      [organizer, statuses[0] === 200 ? promoted : invited].sort(),
    );
  });

  it("keeps a retry by the actor that already redeemed the invitation idempotent", async () => {
    const { organizationId, competitionId, invitation, accept } = await setup();
    const actorId = asActorId(`retry-${randomUUID()}`);
    await seedActors(pool, actorId);

    const first = await accept(actorId);
    const second = await accept(actorId);

    expect([first.status, second.status]).toEqual([200, 200]);
    expect(await second.json()).toMatchObject({
      organizationId,
      competitionId,
      competitionRole: "player",
      destination: { kind: "competition", organizationId, competitionId },
    });
    expect(await invitationRow(invitation.invitationId)).toMatchObject({
      status: "accepted",
      accepted_by_actor_id: actorId,
    });
    expect(await membershipsOf(actorId, organizationId)).toMatchObject({
      organization: 1,
      competition: 1,
    });
  });

  it("redeems both organization staff and competition invitations through POST /v1/invitations/accept", async () => {
    const { app, organizationId, competitionId, invitation } = await setup();
    const organizer = await organizerOf(organizationId);
    const staffActor = asActorId(`unified-staff-${randomUUID()}`);
    const playerActor = asActorId(`unified-player-${randomUUID()}`);
    await seedActors(pool, staffActor, playerActor);

    const staffInvitation = await parseResponse(
      createInvitationResponseSchema,
      await app.request(`/v1/organizations/${organizationId}/invitations`, {
        method: "POST",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({ role: "staff" }),
      }),
    );

    const staffRes = await app.request("/v1/invitations/accept", {
      method: "POST",
      headers: serviceHeaders(staffActor),
      body: JSON.stringify({ token: staffInvitation.token }),
    });
    expect(staffRes.status).toBe(200);
    expect(await staffRes.json()).toMatchObject({
      organizationId,
      role: "staff",
      competitionId: null,
      competitionName: null,
      competitionRole: null,
      destination: { kind: "organization", organizationId },
    });
    expect(await membershipsOf(staffActor, organizationId)).toMatchObject({
      organization: 1,
      competition: 0,
    });

    const compRes = await app.request("/v1/invitations/accept", {
      method: "POST",
      headers: serviceHeaders(playerActor),
      body: JSON.stringify({ token: invitation.token }),
    });
    expect(compRes.status).toBe(200);
    expect(await compRes.json()).toMatchObject({
      organizationId,
      role: "member",
      competitionId,
      competitionRole: "player",
      destination: { kind: "competition", organizationId, competitionId },
    });
    expect(await membershipsOf(playerActor, organizationId)).toMatchObject({
      organization: 1,
      competition: 1,
    });
  });
});

/**
 * Resolves once `count` of this suite's sessions wait on a lock taken by a query matching
 * `queryPattern`, the invitation row by default.
 * Fails as soon as a watched request settles first, so the caller's `finally` releases the row.
 */
async function waitForLockWaiters(
  pool: Pool,
  applicationName: string,
  count: number,
  requests: readonly unknown[],
  queryPattern = "%organization_invitations%",
) {
  let settled = false;
  for (const request of requests) {
    Promise.resolve(request).then(
      () => (settled = true),
      () => (settled = true),
    );
  }
  for (;;) {
    const result = await pool.query(
      `SELECT COUNT(*)::integer AS count
       FROM pg_stat_activity
       WHERE application_name = $1
         AND state = 'active'
         AND wait_event_type = 'Lock'
         AND query LIKE $2`,
      [applicationName, queryPattern],
    );
    if (result.rows[0]?.count === count) return;
    if (settled) throw new Error("A request settled before reaching the lock");
  }
}
