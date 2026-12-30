import {
  type AccountDeletionRepository,
  type AccountDeletionState,
  type CredentialVerifierPort,
} from "@futrob/identity";
import { asActorId, type ActorId } from "@futrob/shared-kernel";
import type { Pool } from "pg";
import { z } from "zod";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";

const deletionRowSchema = z.object({
  deletion_requested_at: z.date().nullable(),
  deletion_scheduled_for: z.date().nullable(),
  deleted_at: z.date().nullable(),
});

const erasureRowSchema = z.object({
  deletion_scheduled_for: z.date().nullable(),
  deletion_sessions_revoked_at: z.date().nullable(),
  deletion_erasure_started_at: z.date().nullable(),
  deleted_at: z.date().nullable(),
});

/** Account lifecycle columns on `actors` (migrations 0067 and 0071, ADR-0030). */
export class PostgresAccountDeletionRepository implements AccountDeletionRepository {
  constructor(private readonly pool: Pool) {}

  async findState(actorId: ActorId): Promise<AccountDeletionState> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT deletion_requested_at, deletion_scheduled_for, deleted_at
       FROM actors WHERE id = $1`,
      [actorId],
    );
    const row = result.rows[0];
    if (!row) return { kind: "active" };
    const parsed = deletionRowSchema.parse(row);
    if (parsed.deleted_at) return { kind: "deleted", deletedAt: parsed.deleted_at };
    if (parsed.deletion_requested_at && parsed.deletion_scheduled_for) {
      return {
        kind: "scheduled",
        requestedAt: parsed.deletion_requested_at,
        scheduledFor: parsed.deletion_scheduled_for,
      };
    }
    return { kind: "active" };
  }

  async schedule(input: {
    readonly actorId: ActorId;
    readonly requestedAt: Date;
    readonly scheduledFor: Date;
  }): Promise<void> {
    // A concurrent request that scheduled first keeps its dates.
    await getPgExecutor(this.pool).query(
      `UPDATE actors SET deletion_requested_at = $2, deletion_scheduled_for = $3,
         deletion_sessions_revoked_at = NULL
       WHERE id = $1 AND deletion_requested_at IS NULL AND deleted_at IS NULL`,
      [input.actorId, input.requestedAt, input.scheduledFor],
    );
  }

  async cancel(actorId: ActorId): Promise<"cancelled" | "erasing" | "not-scheduled"> {
    const db = getPgExecutor(this.pool);
    // Waits on the job's row lock; once erasure started, the cancel matches nothing.
    const cancelled = await db.query(
      `UPDATE actors SET deletion_requested_at = NULL, deletion_scheduled_for = NULL,
         deletion_sessions_revoked_at = NULL
       WHERE id = $1 AND deletion_requested_at IS NOT NULL AND deleted_at IS NULL
         AND deletion_erasure_started_at IS NULL`,
      [actorId],
    );
    if (cancelled.rowCount) return "cancelled";
    // The erasure marker only moves forward (until `deleted_at`), so reading it after the
    // UPDATE tells why nothing matched.
    const erasing = await db.query(
      `SELECT 1 FROM actors
       WHERE id = $1 AND deleted_at IS NULL AND deletion_erasure_started_at IS NOT NULL`,
      [actorId],
    );
    return erasing.rowCount ? "erasing" : "not-scheduled";
  }

  async lockForErasure(input: {
    readonly actorId: ActorId;
    readonly now: Date;
  }): Promise<"not-due" | "pending" | "erasing"> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT deletion_scheduled_for, deletion_sessions_revoked_at,
              deletion_erasure_started_at, deleted_at
       FROM actors WHERE id = $1 FOR UPDATE`,
      [input.actorId],
    );
    const row = result.rows[0];
    if (!row) return "not-due";
    const parsed = erasureRowSchema.parse(row);
    if (parsed.deleted_at) return "not-due";
    if (parsed.deletion_erasure_started_at) return "erasing";
    if (!parsed.deletion_scheduled_for || parsed.deletion_scheduled_for > input.now) {
      return "not-due";
    }
    return parsed.deletion_sessions_revoked_at ? "pending" : "not-due";
  }

  async markErasureStarted(input: {
    readonly actorId: ActorId;
    readonly startedAt: Date;
  }): Promise<void> {
    await getPgExecutor(this.pool).query(
      `UPDATE actors SET deletion_erasure_started_at = $2
       WHERE id = $1 AND deletion_scheduled_for IS NOT NULL AND deleted_at IS NULL
         AND deletion_erasure_started_at IS NULL`,
      [input.actorId, input.startedAt],
    );
  }

  async markSessionsRevoked(input: {
    readonly actorId: ActorId;
    readonly revokedAt: Date;
  }): Promise<void> {
    await getPgExecutor(this.pool).query(
      `UPDATE actors SET deletion_sessions_revoked_at = $2
       WHERE id = $1 AND deletion_requested_at IS NOT NULL AND deleted_at IS NULL
         AND deletion_sessions_revoked_at IS NULL`,
      [input.actorId, input.revokedAt],
    );
  }

  async listPendingSessionRevocations(input: {
    readonly limit: number;
  }): Promise<readonly ActorId[]> {
    const result = await getPgExecutor(this.pool).query<{ id: string }>(
      `SELECT id FROM actors
       WHERE deletion_requested_at IS NOT NULL AND deletion_sessions_revoked_at IS NULL
         AND deleted_at IS NULL
       ORDER BY deletion_requested_at, id
       LIMIT $1`,
      [input.limit],
    );
    return result.rows.map((row) => asActorId(row.id));
  }

  async listDue(input: {
    readonly now: Date;
    readonly limit: number;
    readonly exclude: readonly ActorId[];
  }): Promise<readonly ActorId[]> {
    const result = await getPgExecutor(this.pool).query<{ id: string }>(
      `SELECT id FROM actors
       WHERE deletion_scheduled_for <= $1 AND deleted_at IS NULL AND NOT (id = ANY($3::text[]))
       ORDER BY deletion_scheduled_for, id
       LIMIT $2`,
      [input.now, input.limit, input.exclude],
    );
    return result.rows.map((row) => asActorId(row.id));
  }

  async anonymize(input: {
    readonly actorId: ActorId;
    readonly deletedAt: Date;
  }): Promise<boolean> {
    const db = getPgExecutor(this.pool);
    // Marking first takes the row lock, so a cancel that won the race leaves nothing to do.
    // Auth-owned tables (`auth_users`, `auth_sessions`, `auth_accounts`, `identity_subjects`)
    // are erased by `apps/auth` through `ActorIdentityEraserPort` (ADR-0021).
    const marked = await db.query(
      `UPDATE actors SET deleted_at = $2
       WHERE id = $1 AND deleted_at IS NULL AND deletion_scheduled_for <= $2`,
      [input.actorId, input.deletedAt],
    );
    if (marked.rowCount === 0) return false;
    await db.query(`DELETE FROM account_deletion_tokens WHERE actor_id = $1`, [input.actorId]);
    await db.query(`DELETE FROM actor_contact_profiles WHERE actor_id = $1`, [input.actorId]);
    await db.query(`DELETE FROM actor_preferences WHERE actor_id = $1`, [input.actorId]);
    return true;
  }
}

/** Process-local lifecycle for the API without `DATABASE_URL`, where auth is unavailable. */
export class InMemoryAccountDeletionRepository implements AccountDeletionRepository {
  readonly states = new Map<ActorId, AccountDeletionState>();
  readonly sessionsRevoked = new Set<ActorId>();
  readonly erasing = new Set<ActorId>();

  async findState(actorId: ActorId): Promise<AccountDeletionState> {
    return this.states.get(actorId) ?? { kind: "active" };
  }

  async schedule(input: {
    readonly actorId: ActorId;
    readonly requestedAt: Date;
    readonly scheduledFor: Date;
  }): Promise<void> {
    if (this.states.has(input.actorId)) return;
    this.states.set(input.actorId, {
      kind: "scheduled",
      requestedAt: input.requestedAt,
      scheduledFor: input.scheduledFor,
    });
  }

  async cancel(actorId: ActorId): Promise<"cancelled" | "erasing" | "not-scheduled"> {
    if (this.states.get(actorId)?.kind !== "scheduled") return "not-scheduled";
    if (this.erasing.has(actorId)) return "erasing";
    this.states.delete(actorId);
    this.sessionsRevoked.delete(actorId);
    return "cancelled";
  }

  async lockForErasure(input: {
    readonly actorId: ActorId;
    readonly now: Date;
  }): Promise<"not-due" | "pending" | "erasing"> {
    const state = this.states.get(input.actorId);
    if (state?.kind !== "scheduled") return "not-due";
    if (this.erasing.has(input.actorId)) return "erasing";
    if (state.scheduledFor > input.now || !this.sessionsRevoked.has(input.actorId)) {
      return "not-due";
    }
    return "pending";
  }

  async markErasureStarted(input: { readonly actorId: ActorId }): Promise<void> {
    if (this.states.get(input.actorId)?.kind === "scheduled") this.erasing.add(input.actorId);
  }

  async markSessionsRevoked(input: { readonly actorId: ActorId }): Promise<void> {
    if (this.states.get(input.actorId)?.kind === "scheduled") {
      this.sessionsRevoked.add(input.actorId);
    }
  }

  async listPendingSessionRevocations(input: {
    readonly limit: number;
  }): Promise<readonly ActorId[]> {
    return [...this.states]
      .flatMap(([actorId, state]) =>
        state.kind === "scheduled" && !this.sessionsRevoked.has(actorId) ? [actorId] : [],
      )
      .slice(0, input.limit);
  }

  async listDue(input: {
    readonly now: Date;
    readonly limit: number;
    readonly exclude: readonly ActorId[];
  }): Promise<readonly ActorId[]> {
    return [...this.states]
      .flatMap(([actorId, state]) =>
        state.kind === "scheduled" &&
        state.scheduledFor <= input.now &&
        !input.exclude.includes(actorId)
          ? [actorId]
          : [],
      )
      .slice(0, input.limit);
  }

  async anonymize(input: {
    readonly actorId: ActorId;
    readonly deletedAt: Date;
  }): Promise<boolean> {
    const state = this.states.get(input.actorId);
    if (state?.kind !== "scheduled" || state.scheduledFor > input.deletedAt) return false;
    this.states.set(input.actorId, { kind: "deleted", deletedAt: input.deletedAt });
    return true;
  }
}

/** Without Postgres there are no credentials; tests register the passwords they use. */
export class InMemoryCredentialVerifier implements CredentialVerifierPort {
  readonly passwords = new Map<ActorId, string>();

  async verifyPassword(input: { readonly actorId: ActorId; readonly password: string }) {
    return this.passwords.get(input.actorId) === input.password;
  }
}
