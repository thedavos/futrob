import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { invitationStatusAt, type InvitationStatus } from "@futrob/organizations";
import { asActorId, asOrganizationId } from "@futrob/shared-kernel";
import { Pool, type PoolClient } from "pg";
import { PostgresTransactionPort } from "@/adapters/persistence/pg-transaction.ts";
import { seedActors } from "@/testing/seed-actors.ts";
import { PostgresInvitationRepository } from "./postgres.repository.ts";

const databaseUrl = process.env.TEST_DATABASE_URL;
const suite = describe.skipIf(!databaseUrl);
const schemas: string[] = [];

suite("PostgresInvitationRepository.claimRedemption", () => {
  afterEach(async () => {
    const pool = new Pool({ connectionString: databaseUrl });
    try {
      for (const schema of schemas.splice(0)) {
        await pool.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      }
    } finally {
      await pool.end();
    }
  });

  it.each([1, 3])(
    "keeps concurrent retries by the same actor idempotent with capacity %s",
    async (maxRedemptions) => {
      await withSchema(async (pool, applicationName) => {
        await seedActors(pool, "organizer", "same-actor");
        await pool.query(
          `INSERT INTO organizations (
             id, name, normalized_name, slug, time_zone, created_at, created_by_actor_id
           ) VALUES ('org-race', 'Race League', 'race league', 'race-league', 'America/Lima', NOW(), 'organizer')`,
        );
        await pool.query(
          `INSERT INTO organization_invitations (
             id, organization_id, role, token_hash, status, invited_by_actor_id,
             expires_at, created_at, redeem_policy, max_redemptions, redeemed_count
           ) VALUES (
             'invite-race', 'org-race', 'member', 'hash:race-token', 'pending',
             'organizer', NOW() + INTERVAL '1 day', NOW(), 'multi', $1, 0
           )`,
          [maxRedemptions],
        );
        const invitations = new PostgresInvitationRepository(pool);
        const transaction = new PostgresTransactionPort(pool);
        const actorId = asActorId("same-actor");
        const now = new Date();
        const blocker = await pool.connect();
        await blocker.query("BEGIN");
        await blocker.query(
          `SELECT id FROM organization_invitations
           WHERE token_hash = 'hash:race-token' FOR UPDATE`,
        );
        const claims = [
          transaction.runInTransaction(() =>
            invitations.claimRedemption("hash:race-token", actorId, now),
          ),
          transaction.runInTransaction(() =>
            invitations.claimRedemption("hash:race-token", actorId, now),
          ),
        ] as const;
        let results: Awaited<(typeof claims)[number]>[];
        try {
          await waitForLockWaiters(
            pool,
            applicationName,
            "%organization_invitation_redemptions%",
            2,
          );
          await blocker.query("COMMIT");
          results = await Promise.all(claims);
        } finally {
          await blocker.query("ROLLBACK").catch(() => undefined);
          blocker.release();
          await Promise.allSettled(claims);
        }

        expect(results.every(Boolean)).toBe(true);
        expect(
          results
            .map((result) => result?.outcome)
            .sort((left, right) => left!.localeCompare(right!)),
        ).toEqual(["already-redeemed", "claimed"]);
        const invitation = await pool.query(
          `SELECT redeemed_count FROM organization_invitations WHERE id = 'invite-race'`,
        );
        const ledger = await pool.query(
          `SELECT COUNT(*)::integer AS count
           FROM organization_invitation_redemptions
           WHERE invitation_id = 'invite-race' AND actor_id = 'same-actor'`,
        );
        expect(invitation.rows[0]).toEqual({ redeemed_count: 1 });
        expect(ledger.rows[0]).toEqual({ count: 1 });
      });
    },
  );
});

suite("PostgresInvitationRepository revocation", () => {
  afterEach(async () => {
    const pool = new Pool({ connectionString: databaseUrl });
    try {
      for (const schema of schemas.splice(0)) {
        await pool.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      }
    } finally {
      await pool.end();
    }
  });

  it("lets exactly one of a revoke and a single-use claim win the row", async () => {
    await withSchema(async (pool, applicationName) => {
      await seedOrganization(pool, "claimer");
      await pool.query(
        `INSERT INTO organization_invitations (
           id, organization_id, role, token_hash, status, invited_by_actor_id,
           expires_at, created_at
         ) VALUES (
           'invite-single', 'org-race', 'member', 'hash:single', 'pending',
           'organizer', NOW() + INTERVAL '1 day', NOW()
         )`,
      );
      const invitations = new PostgresInvitationRepository(pool);
      const now = new Date();
      const blocker = await pool.connect();
      await blocker.query("BEGIN");
      await blocker.query(
        `SELECT id FROM organization_invitations WHERE id = 'invite-single' FOR UPDATE`,
      );
      const revoke = invitations.revokePending(asOrganizationId("org-race"), "invite-single", now);
      const claim = invitations.claimPending("hash:single", asActorId("claimer"), now);
      let outcome: [Awaited<typeof revoke>, Awaited<typeof claim>];
      try {
        await waitForLockWaiters(pool, applicationName, "%UPDATE organization_invitations%", 2);
        await blocker.query("COMMIT");
        outcome = await Promise.all([revoke, claim]);
      } finally {
        await blocker.query("ROLLBACK").catch(() => undefined);
        blocker.release();
        await Promise.allSettled([revoke, claim]);
      }

      const [revoked, claimed] = outcome;
      expect([revoked, claimed].filter(Boolean)).toHaveLength(1);
      const stored = await pool.query(
        `SELECT status, accepted_by_actor_id FROM organization_invitations
         WHERE id = 'invite-single'`,
      );
      expect(stored.rows[0]).toEqual(
        revoked
          ? { status: "revoked", accepted_by_actor_id: null }
          : { status: "accepted", accepted_by_actor_id: "claimer" },
      );
    });
  });

  it("turns away a multi-use claim that waited on a revoke that then committed", async () => {
    await withSchema(async (pool, applicationName) => {
      await seedOrganization(pool, "early", "late");
      await pool.query(
        `INSERT INTO organization_invitations (
           id, organization_id, role, token_hash, status, invited_by_actor_id,
           expires_at, created_at, redeem_policy, max_redemptions, redeemed_count
         ) VALUES (
           'invite-multi', 'org-race', 'member', 'hash:multi', 'pending',
           'organizer', NOW() + INTERVAL '1 day', NOW(), 'multi', 3, 1
         );
         INSERT INTO organization_invitation_redemptions (invitation_id, actor_id, created_at)
         VALUES ('invite-multi', 'early', NOW());`,
      );
      const invitations = new PostgresInvitationRepository(pool);
      const transaction = new PostgresTransactionPort(pool);
      const now = new Date();
      const revokeHolding = deferred();
      const releaseRevoke = deferred();
      const revoke = transaction.runInTransaction(async () => {
        const revoked = await invitations.revokePending(
          asOrganizationId("org-race"),
          "invite-multi",
          now,
        );
        revokeHolding.resolve();
        await releaseRevoke.promise;
        return revoked;
      });
      await Promise.race([revokeHolding.promise, revoke]);
      const claim = transaction.runInTransaction(() =>
        invitations.claimRedemption("hash:multi", asActorId("late"), now),
      );
      try {
        await waitForLockWaiters(pool, applicationName, "%organization_invitation_redemptions%", 1);
      } finally {
        releaseRevoke.resolve();
      }
      const [revoked, claimed] = await Promise.all([revoke, claim]);

      expect(revoked?.status).toBe("revoked");
      expect(claimed).toBeNull();
      const stored = await pool.query(
        `SELECT status, redeemed_count FROM organization_invitations WHERE id = 'invite-multi'`,
      );
      const ledger = await pool.query(
        `SELECT actor_id FROM organization_invitation_redemptions
         WHERE invitation_id = 'invite-multi'`,
      );
      expect(stored.rows[0]).toEqual({ status: "revoked", redeemed_count: 1 });
      expect(ledger.rows).toEqual([{ actor_id: "early" }]);
    });
  });

  it("lists and revokes by the status each row has at the given time", async () => {
    await withSchema(async (pool) => {
      await seedOrganization(pool, "acceptor");
      await pool.query(
        `INSERT INTO competitions (id,organization_id,name,status,modality,game_edition,platform,region,time_zone,format,created_by_actor_id,created_at,updated_at)
         VALUES ('comp-race','org-race','Copa','draft','fc-clubs','fc26','playstation','south-america','UTC','league','organizer',NOW(),NOW())`,
      );
      const now = new Date("2026-06-01T12:00:00.000Z");
      const hourMs = 60 * 60 * 1000;
      const rows: ReadonlyArray<{
        readonly id: string;
        readonly expected: InvitationStatus;
        readonly status: InvitationStatus;
        readonly expiresInMs: number;
        readonly max?: number;
        readonly redeemed?: number;
        readonly competitionId?: string;
      }> = [
        { id: "pending-single", expected: "pending", status: "pending", expiresInMs: hourMs },
        {
          id: "partly-used-multi",
          expected: "pending",
          status: "pending",
          expiresInMs: hourMs,
          max: 3,
          redeemed: 2,
        },
        { id: "accepted-single", expected: "accepted", status: "accepted", expiresInMs: hourMs },
        {
          id: "exhausted-multi",
          expected: "accepted",
          status: "pending",
          expiresInMs: hourMs,
          max: 2,
          redeemed: 2,
        },
        {
          id: "exhausted-lapsed-multi",
          expected: "accepted",
          status: "pending",
          expiresInMs: -hourMs,
          max: 1,
          redeemed: 1,
        },
        {
          id: "partly-used-lapsed-multi",
          expected: "expired",
          status: "pending",
          expiresInMs: -hourMs,
          max: 3,
          redeemed: 1,
        },
        { id: "stale-pending", expected: "expired", status: "pending", expiresInMs: -hourMs },
        { id: "due-now-pending", expected: "expired", status: "pending", expiresInMs: 0 },
        { id: "stored-expired", expected: "expired", status: "expired", expiresInMs: -hourMs },
        { id: "revoked-single", expected: "revoked", status: "revoked", expiresInMs: hourMs },
        {
          id: "revoked-exhausted-multi",
          expected: "revoked",
          status: "revoked",
          expiresInMs: hourMs,
          max: 1,
          redeemed: 1,
        },
        {
          id: "competition-pending",
          expected: "pending",
          status: "pending",
          expiresInMs: hourMs,
          competitionId: "comp-race",
        },
      ];
      for (const [index, row] of rows.entries()) {
        await pool.query(
          `INSERT INTO organization_invitations (
             id, organization_id, competition_id, role, token_hash, status, invited_by_actor_id,
             expires_at, accepted_by_actor_id, created_at, redeem_policy, max_redemptions,
             redeemed_count
           ) VALUES ($1, 'org-race', $2, $3, $4, $5, 'organizer', $6, $7, $8, $9, $10, $11)`,
          [
            row.id,
            row.competitionId ?? null,
            row.competitionId ? "player" : "member",
            `hash:${row.id}`,
            row.status,
            new Date(now.getTime() + row.expiresInMs).toISOString(),
            row.id === "accepted-single" ? "acceptor" : null,
            new Date(now.getTime() - (rows.length - index) * 1_000).toISOString(),
            row.max === undefined ? "single" : "multi",
            row.max ?? null,
            row.redeemed ?? 0,
          ],
        );
      }
      const invitations = new PostgresInvitationRepository(pool);
      const organizationRows = rows.filter((row) => !row.competitionId);
      const newestFirst = (status: InvitationStatus) =>
        organizationRows
          .filter((row) => row.expected === status)
          .map((row) => row.id)
          .reverse();

      for (const status of ["pending", "accepted", "expired", "revoked"] as const) {
        const listed = await invitations.listByOrganization({
          organizationId: asOrganizationId("org-race"),
          status,
          now,
          limit: 100,
        });
        expect(listed.map((invitation) => invitation.id)).toEqual(newestFirst(status));
        for (const invitation of listed) expect(invitationStatusAt(invitation, now)).toBe(status);
      }
      const firstPending = await invitations.listByOrganization({
        organizationId: asOrganizationId("org-race"),
        status: "pending",
        now,
        limit: 1,
      });
      expect(firstPending.map((invitation) => invitation.id)).toEqual(["partly-used-multi"]);

      expect(
        await invitations.revokePending(asOrganizationId("org-other"), "partly-used-multi", now),
      ).toBeNull();
      for (const row of organizationRows) {
        const revoked = await invitations.revokePending(asOrganizationId("org-race"), row.id, now);
        expect({ id: row.id, revoked: revoked?.status ?? null }).toEqual({
          id: row.id,
          revoked: row.expected === "pending" ? "revoked" : null,
        });
      }
    });
  });
});

suite("PostgresInvitationRepository expiry and paging", () => {
  afterEach(async () => {
    const pool = new Pool({ connectionString: databaseUrl });
    try {
      for (const schema of schemas.splice(0)) {
        await pool.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      }
    } finally {
      await pool.end();
    }
  });

  it("expires a lapsed pending row but never overwrites a revocation", async () => {
    await withSchema(async (pool) => {
      await seedOrganization(pool);
      const now = new Date("2026-06-01T12:00:00.000Z");
      for (const [id, status] of [
        ["lapsed-pending", "pending"],
        ["lapsed-revoked", "revoked"],
      ] as const) {
        await pool.query(
          `INSERT INTO organization_invitations (
             id, organization_id, role, token_hash, status, invited_by_actor_id,
             expires_at, created_at, redeem_policy, max_redemptions, redeemed_count
           ) VALUES ($1, 'org-race', 'member', $2, $3, 'organizer', $4, $5, 'single', NULL, 0)`,
          [id, `hash:${id}`, status, "2026-06-01T11:00:00.000Z", "2026-05-01T00:00:00.000Z"],
        );
      }
      const invitations = new PostgresInvitationRepository(pool);
      const organizationId = asOrganizationId("org-race");

      expect(await invitations.expirePending(organizationId, "lapsed-revoked", now)).toBeNull();
      expect((await invitations.expirePending(organizationId, "lapsed-pending", now))?.status).toBe(
        "expired",
      );
      const stored = await pool.query(
        `SELECT id, status FROM organization_invitations ORDER BY id`,
      );
      expect(stored.rows).toEqual([
        { id: "lapsed-pending", status: "expired" },
        { id: "lapsed-revoked", status: "revoked" },
      ]);
    });
  });

  it("pages through invitations created in the same instant without skipping or repeating", async () => {
    await withSchema(async (pool) => {
      await seedOrganization(pool);
      const now = new Date("2026-06-01T12:00:00.000Z");
      const ids = ["inv-a", "inv-b", "inv-c", "inv-d", "inv-e"];
      for (const [index, id] of ids.entries()) {
        await pool.query(
          `INSERT INTO organization_invitations (
             id, organization_id, role, token_hash, status, invited_by_actor_id,
             expires_at, created_at, redeem_policy, max_redemptions, redeemed_count
           ) VALUES ($1, 'org-race', 'member', $2, 'pending', 'organizer', $3, $4, 'single', NULL, 0)`,
          [
            id,
            `hash:${id}`,
            "2026-06-08T12:00:00.000Z",
            // Two older rows, then three sharing one created_at.
            index < 2 ? `2026-05-0${index + 1}T00:00:00.000Z` : "2026-05-20T00:00:00.000Z",
          ],
        );
      }
      const invitations = new PostgresInvitationRepository(pool);
      const seen: string[] = [];
      let after: { createdAt: Date; id: string } | undefined;
      for (let page = 0; page < ids.length; page += 1) {
        const rows = await invitations.listByOrganization({
          organizationId: asOrganizationId("org-race"),
          status: "pending",
          now,
          limit: 2,
          ...(after ? { after } : {}),
        });
        if (rows.length === 0) break;
        seen.push(...rows.map((row) => row.id));
        const last = rows.at(-1)!;
        after = { createdAt: last.createdAt, id: last.id };
      }

      expect(seen).toEqual(["inv-e", "inv-d", "inv-c", "inv-b", "inv-a"]);
    });
  });

  it("pages through rows a cursor cannot tell apart below the millisecond", async () => {
    await withSchema(async (pool) => {
      await seedOrganization(pool);
      const createdAt = {
        "inv-late": "2026-05-25T00:00:00.123456Z",
        "inv-early": "2026-05-25T00:00:00.123100Z",
        "inv-older": "2026-05-24T00:00:00.000000Z",
      };
      for (const [id, created] of Object.entries(createdAt)) {
        await pool.query(
          `INSERT INTO organization_invitations (
             id, organization_id, role, token_hash, status, invited_by_actor_id,
             expires_at, created_at, redeem_policy, max_redemptions, redeemed_count
           ) VALUES ($1, 'org-race', 'member', $2, 'pending', 'organizer',
                     '2026-06-08T12:00:00Z', $3, 'single', NULL, 0)`,
          [id, `hash:${id}`, created],
        );
      }
      const invitations = new PostgresInvitationRepository(pool);
      const seen: string[] = [];
      let after: { createdAt: Date; id: string } | undefined;
      for (let page = 0; page < 5; page += 1) {
        const rows = await invitations.listByOrganization({
          organizationId: asOrganizationId("org-race"),
          status: "pending",
          now: new Date("2026-06-01T12:00:00.000Z"),
          limit: 1,
          ...(after ? { after } : {}),
        });
        if (rows.length === 0) break;
        seen.push(...rows.map((row) => row.id));
        const last = rows.at(-1)!;
        after = { createdAt: last.createdAt, id: last.id };
      }

      expect(seen).toEqual(["inv-late", "inv-early", "inv-older"]);
    });
  });
});

async function withSchema(
  run: (pool: Pool, applicationName: string) => Promise<void>,
): Promise<void> {
  const admin = new Pool({ connectionString: databaseUrl });
  const client = await admin.connect();
  const schema = `invitation_redemption_${randomUUID().replaceAll("-", "")}`;
  schemas.push(schema);
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET search_path TO "${schema}"`);
    await applyMigrations(client);
  } finally {
    client.release();
    await admin.end();
  }

  const applicationName = `t07_${schema}`;
  const pool = new Pool({
    connectionString: databaseUrl,
    options: `-c search_path=${schema}`,
    application_name: applicationName,
  });
  try {
    await run(pool, applicationName);
  } finally {
    await pool.end();
  }
}

async function waitForLockWaiters(
  pool: Pool,
  applicationName: string,
  queryPattern: string,
  expected: number,
): Promise<void> {
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline) {
    const result = await pool.query(
      `SELECT COUNT(*)::integer AS count
       FROM pg_stat_activity
       WHERE application_name = $1
         AND state = 'active'
         AND wait_event_type = 'Lock'
         AND query LIKE $2`,
      [applicationName, queryPattern],
    );
    if (result.rows[0]?.count === expected) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`Expected ${expected} statements waiting on the invitation row lock`);
}

async function seedOrganization(pool: Pool, ...actorIds: readonly string[]): Promise<void> {
  await seedActors(pool, "organizer", ...actorIds);
  await pool.query(
    `INSERT INTO organizations (
       id, name, normalized_name, slug, time_zone, created_at, created_by_actor_id
     ) VALUES ('org-race', 'Race League', 'race league', 'race-league', 'America/Lima', NOW(), 'organizer')`,
  );
}

function deferred(): { readonly promise: Promise<void>; readonly resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function applyMigrations(client: PoolClient): Promise<void> {
  const directory = resolve(import.meta.dirname, "../../../migrations");
  const files = (await readdir(directory)).filter((file) => file.endsWith(".sql")).sort();
  for (const file of files) {
    await client.query(await readFile(resolve(directory, file), "utf8"));
  }
}
