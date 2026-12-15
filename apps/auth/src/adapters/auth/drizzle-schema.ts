import {
  bigint,
  boolean,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

/**
 * Drizzle mirror of migrations `0043_auth_and_actors.sql`, `0056_actor_contact_profiles.sql` and
 * `0081_auth_session_revocations.sql`.
 * Property names are Better Auth's field names; SQL columns are snake_case.
 */
const timestamptz = (column: string) => timestamp(column, { withTimezone: true, mode: "date" });

export const authUsers = pgTable("auth_users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamptz("created_at").notNull(),
  updatedAt: timestamptz("updated_at").notNull(),
});

export const authSessions = pgTable(
  "auth_sessions",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamptz("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamptz("created_at").notNull(),
    updatedAt: timestamptz("updated_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
  },
  (t) => [index("auth_sessions_user_id_index").on(t.userId)],
);

export const authAccounts = pgTable(
  "auth_accounts",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamptz("access_token_expires_at"),
    refreshTokenExpiresAt: timestamptz("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamptz("created_at").notNull(),
    updatedAt: timestamptz("updated_at").notNull(),
  },
  (t) => [index("auth_accounts_user_id_index").on(t.userId)],
);

export const authVerifications = pgTable(
  "auth_verifications",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamptz("expires_at").notNull(),
    createdAt: timestamptz("created_at").notNull(),
    updatedAt: timestamptz("updated_at").notNull(),
  },
  (t) => [index("auth_verifications_identifier_index").on(t.identifier)],
);

export const authRateLimits = pgTable("auth_rate_limits", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

export const actors = pgTable("actors", {
  id: text("id").primaryKey(),
  createdAt: timestamptz("created_at").notNull(),
});

export const actorContactProfiles = pgTable("actor_contact_profiles", {
  actorId: text("actor_id")
    .primaryKey()
    .references(() => actors.id, { onDelete: "cascade" }),
  displayName: text("display_name").notNull(),
  email: text("email").notNull(),
  /** Projection of `auth_users.email_verified` for `email` (migration 0069). */
  emailVerified: boolean("email_verified").notNull().default(false),
  updatedAt: timestamptz("updated_at").notNull(),
});

export const identitySubjects = pgTable(
  "identity_subjects",
  {
    provider: text("provider").notNull(),
    subject: text("subject").notNull(),
    actorId: text("actor_id")
      .notNull()
      .references(() => actors.id, { onDelete: "cascade" }),
    createdAt: timestamptz("created_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.provider, t.subject] }),
    index("identity_subjects_actor_id_index").on(t.actorId),
  ],
);

/**
 * Keys are Better Auth model names (`user`, `session`, `account`, `verification`,
 * `rateLimit`); the Drizzle adapter resolves tables through them.
 */
/** Written only by the `auth_sessions` triggers of migration 0081; read by the revocation feed. */
export const authSessionRevocations = pgTable(
  "auth_session_revocations",
  {
    seq: bigint("seq", { mode: "number" }).primaryKey(),
    userId: text("user_id").notNull(),
    revokedAt: timestamptz("revoked_at").notNull(),
  },
  (t) => [index("auth_session_revocations_revoked_at_index").on(t.revokedAt)],
);

export const authSchema = {
  user: authUsers,
  session: authSessions,
  account: authAccounts,
  verification: authVerifications,
  rateLimit: authRateLimits,
  actors,
  identitySubjects,
  actorContactProfiles,
};
