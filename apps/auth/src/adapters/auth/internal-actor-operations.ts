import { CREDENTIAL_IDENTITY_PROVIDER } from "@futrob/identity";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { verifyPassword } from "better-auth/crypto";
import type { AuthDb } from "./database.ts";
import { authAccounts, authSessions, authUsers, identitySubjects } from "./drizzle-schema.ts";

/**
 * Auth-owned actor operations called by `apps/api` over the internal HTTP boundary
 * so `apps/api` never reads or writes `auth_*` or `identity_subjects` directly (ADR-0021).
 */
export interface InternalActorOperations {
  verifyPassword(actorId: string, password: string): Promise<boolean>;
  revokeSessions(actorId: string): Promise<void>;
  eraseIdentity(actorId: string): Promise<void>;
}

async function listBetterAuthUserIds(
  db: Pick<AuthDb, "select">,
  actorId: string,
): Promise<readonly string[]> {
  const rows = await db
    .select({ subject: identitySubjects.subject })
    .from(identitySubjects)
    .where(
      and(
        eq(identitySubjects.actorId, actorId),
        eq(identitySubjects.provider, CREDENTIAL_IDENTITY_PROVIDER),
      ),
    );
  return rows.map((row) => row.subject);
}

export function createInternalActorOperations(db: AuthDb): InternalActorOperations {
  return {
    async verifyPassword(actorId, password) {
      const userIds = await listBetterAuthUserIds(db, actorId);
      if (userIds.length === 0) return false;
      const accounts = await db
        .select({ password: authAccounts.password })
        .from(authAccounts)
        .where(
          and(
            eq(authAccounts.providerId, "credential"),
            isNotNull(authAccounts.password),
            inArray(authAccounts.userId, [...userIds]),
          ),
        );
      for (const account of accounts) {
        if (account.password && (await verifyPassword({ hash: account.password, password }))) {
          return true;
        }
      }
      return false;
    },

    async revokeSessions(actorId) {
      const userIds = await listBetterAuthUserIds(db, actorId);
      if (userIds.length === 0) return;
      await db.delete(authSessions).where(inArray(authSessions.userId, [...userIds]));
    },

    async eraseIdentity(actorId) {
      await db.transaction(async (tx) => {
        const userIds = await listBetterAuthUserIds(tx, actorId);
        if (userIds.length > 0) {
          // Cascades auth_sessions and auth_accounts: no cookie or bearer survives.
          await tx.delete(authUsers).where(inArray(authUsers.id, [...userIds]));
        }
        await tx.delete(identitySubjects).where(eq(identitySubjects.actorId, actorId));
      });
    },
  };
}
