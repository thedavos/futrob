import { createHash, randomBytes } from "node:crypto";
import type {
  ActorByEmailReaderPort,
  PublicAccountDeletionMailPort,
  PublicAccountDeletionTokenRepository,
  PublicAccountDeletionTokenServicePort,
} from "@futrob/identity";
import type { EmailSenderPort } from "@futrob/notifications";
import { asActorId, type ActorId } from "@futrob/shared-kernel";
import type { Pool } from "pg";
import { z } from "zod";
import { pgTextSchema } from "@/adapters/persistence/pg-scalar.ts";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";
import type { InMemoryActorContactReader } from "./actor-contact.reader.ts";

const actorEmailRowSchema = z.object({
  actor_id: pgTextSchema,
  display_name: pgTextSchema,
  email: pgTextSchema,
});

const tokenActorRowSchema = z.object({
  actor_id: pgTextSchema,
  email: pgTextSchema,
});

export class CryptoPublicAccountDeletionTokenService implements PublicAccountDeletionTokenServicePort {
  generate() {
    const rawToken = randomBytes(32).toString("base64url");
    return { rawToken, tokenHash: this.hash(rawToken) };
  }

  hash(rawToken: string): string {
    return createHash("sha256").update(rawToken).digest("hex");
  }
}

/** Looks up an active, non-deleted actor by normalized contact email. */
export class PostgresActorByEmailReader implements ActorByEmailReaderPort {
  constructor(private readonly pool: Pool) {}

  async findActiveByEmail(email: string) {
    const normalized = email.trim().toLowerCase();
    if (!normalized) return null;
    const result = await getPgExecutor(this.pool).query(
      `SELECT c.actor_id, c.display_name, c.email
       FROM actor_contact_profiles c
       JOIN actors a ON a.id = c.actor_id
       WHERE lower(c.email) = $1
         AND a.deleted_at IS NULL
         AND a.deletion_erasure_started_at IS NULL
       LIMIT 1`,
      [normalized],
    );
    const row = result.rows[0];
    if (!row) return null;
    const parsed = actorEmailRowSchema.parse(row);
    return {
      actorId: asActorId(parsed.actor_id),
      displayName: parsed.display_name,
      email: parsed.email,
    };
  }
}

export class InMemoryActorByEmailReader implements ActorByEmailReaderPort {
  constructor(private readonly contacts: InMemoryActorContactReader) {}

  async findActiveByEmail(email: string) {
    const normalized = email.trim().toLowerCase();
    if (!normalized) return null;
    for (const contact of this.contacts.rows.values()) {
      if (contact.email.trim().toLowerCase() === normalized) {
        return {
          actorId: contact.actorId,
          displayName: contact.displayName,
          email: contact.email,
        };
      }
    }
    return null;
  }
}

export class PostgresPublicAccountDeletionTokenRepository implements PublicAccountDeletionTokenRepository {
  constructor(private readonly pool: Pool) {}

  async create(input: {
    readonly id: string;
    readonly actorId: ActorId;
    readonly email: string;
    readonly tokenHash: string;
    readonly createdAt: Date;
    readonly expiresAt: Date;
  }): Promise<void> {
    await getPgExecutor(this.pool).query(
      `INSERT INTO account_deletion_tokens (
         id, actor_id, email, token_hash, created_at, expires_at, consumed_at
       ) VALUES ($1, $2, $3, $4, $5, $6, NULL)`,
      [
        input.id,
        input.actorId,
        input.email.trim().toLowerCase(),
        input.tokenHash,
        input.createdAt,
        input.expiresAt,
      ],
    );
  }

  async findActiveByHash(input: {
    readonly tokenHash: string;
    readonly now: Date;
  }): Promise<{ readonly actorId: ActorId; readonly email: string } | null> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT t.actor_id, t.email
       FROM account_deletion_tokens t
       JOIN actor_contact_profiles c
         ON c.actor_id = t.actor_id
        AND lower(btrim(c.email)) = t.email
       WHERE t.token_hash = $1 AND t.consumed_at IS NULL AND t.expires_at > $2`,
      [input.tokenHash, input.now],
    );
    const row = result.rows[0];
    if (!row) return null;
    const parsed = tokenActorRowSchema.parse(row);
    return { actorId: asActorId(parsed.actor_id), email: parsed.email };
  }

  async consumeByHash(input: {
    readonly tokenHash: string;
    readonly now: Date;
  }): Promise<{ readonly actorId: ActorId; readonly email: string } | null> {
    const db = getPgExecutor(this.pool);
    // Lock the actor row before updating tokens so concurrent confirmations of two sibling
    // links serialize cleanly instead of deadlocking (40P01) across token rows.
    await db.query(
      `SELECT a.id
       FROM actors a
       JOIN account_deletion_tokens t ON t.actor_id = a.id
       WHERE t.token_hash = $1
       FOR UPDATE OF a`,
      [input.tokenHash],
    );
    const result = await db.query(
      `WITH consumed AS (
         UPDATE account_deletion_tokens t
         SET consumed_at = $2
         FROM actor_contact_profiles c
         WHERE t.token_hash = $1
           AND t.consumed_at IS NULL
           AND t.expires_at > $2
           AND c.actor_id = t.actor_id
           AND lower(btrim(c.email)) = t.email
         RETURNING t.actor_id, t.email
       ),
       siblings AS (
         UPDATE account_deletion_tokens t
         SET consumed_at = $2
         FROM consumed
         WHERE t.actor_id = consumed.actor_id
           AND t.consumed_at IS NULL
           AND t.token_hash <> $1
       )
       SELECT actor_id, email FROM consumed`,
      [input.tokenHash, input.now],
    );
    const row = result.rows[0];
    if (!row) return null;
    const parsed = tokenActorRowSchema.parse(row);
    return { actorId: asActorId(parsed.actor_id), email: parsed.email };
  }
}

interface StoredToken {
  readonly id: string;
  readonly actorId: ActorId;
  readonly email: string;
  readonly tokenHash: string;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  consumedAt: Date | null;
}

export class InMemoryPublicAccountDeletionTokenRepository implements PublicAccountDeletionTokenRepository {
  readonly tokens = new Map<string, StoredToken>();

  constructor(private readonly contacts: InMemoryActorContactReader) {}

  private matchesCurrentEmail(actorId: ActorId, tokenEmail: string): boolean {
    const contact = this.contacts.rows.get(actorId);
    return contact !== undefined && contact.email.trim().toLowerCase() === tokenEmail;
  }

  async create(input: {
    readonly id: string;
    readonly actorId: ActorId;
    readonly email: string;
    readonly tokenHash: string;
    readonly createdAt: Date;
    readonly expiresAt: Date;
  }): Promise<void> {
    this.tokens.set(input.tokenHash, {
      ...input,
      email: input.email.trim().toLowerCase(),
      consumedAt: null,
    });
  }

  async findActiveByHash(input: {
    readonly tokenHash: string;
    readonly now: Date;
  }): Promise<{ readonly actorId: ActorId; readonly email: string } | null> {
    const record = this.tokens.get(input.tokenHash);
    if (
      !record ||
      record.consumedAt !== null ||
      record.expiresAt <= input.now ||
      !this.matchesCurrentEmail(record.actorId, record.email)
    ) {
      return null;
    }
    return { actorId: record.actorId, email: record.email };
  }

  async consumeByHash(input: {
    readonly tokenHash: string;
    readonly now: Date;
  }): Promise<{ readonly actorId: ActorId; readonly email: string } | null> {
    const record = this.tokens.get(input.tokenHash);
    if (
      !record ||
      record.consumedAt !== null ||
      record.expiresAt <= input.now ||
      !this.matchesCurrentEmail(record.actorId, record.email)
    ) {
      return null;
    }
    record.consumedAt = input.now;
    for (const token of this.tokens.values()) {
      if (token.actorId === record.actorId && token.consumedAt === null) {
        token.consumedAt = input.now;
      }
    }
    return { actorId: record.actorId, email: record.email };
  }
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * Sends the short-lived deletion verification link directly through the configured
 * `EmailSenderPort` (Resend in production, in-memory in dev/tests). Never writes raw
 * secret tokens into `email_outbox` (ADR-0031).
 */
export class EmailSenderPublicAccountDeletionMail implements PublicAccountDeletionMailPort {
  constructor(private readonly sender: EmailSenderPort) {}

  async sendVerification(input: {
    readonly to: string;
    readonly displayName: string;
    readonly locale: "es" | "en";
    readonly confirmUrl: string;
    readonly expiresAt: Date;
  }): Promise<void> {
    const isEn = input.locale === "en";
    const subject = isEn
      ? "Confirm your Futrob account deletion request"
      : "Confirma la solicitud de eliminación de tu cuenta de Futrob";
    const greeting = isEn
      ? `Hi ${input.displayName || "there"},`
      : `Hola${input.displayName ? `, ${input.displayName}` : ""}:`;
    const intro = isEn
      ? "We received a request to delete your Futrob account. Open the link below within 60 minutes to confirm ownership and schedule deletion (with a 30-day grace period to cancel)."
      : "Recibimos una solicitud para eliminar tu cuenta de Futrob. Abre el siguiente enlace en los próximos 60 minutos para verificar tu titularidad y programar la eliminación (con 30 días de plazo para cancelar).";
    const ignore = isEn
      ? "If you did not request this, ignore this email and your account will remain unchanged."
      : "Si no realizaste esta solicitud, ignora este correo y tu cuenta seguirá igual.";
    const cta = isEn ? "Confirm account deletion" : "Confirmar eliminación de cuenta";

    const text = `${greeting}\n\n${intro}\n\n${cta}: ${input.confirmUrl}\n\n${ignore}`;
    const html = [
      `<p>${escapeHtml(greeting)}</p>`,
      `<p>${escapeHtml(intro)}</p>`,
      `<p><a href="${escapeHtml(input.confirmUrl)}">${escapeHtml(cta)}</a></p>`,
      `<p>${escapeHtml(ignore)}</p>`,
    ].join("");

    const key = createHash("sha256").update(input.confirmUrl).digest("hex").slice(0, 32);
    const result = await this.sender.send({
      to: input.to,
      subject,
      html,
      text,
      headers: {},
      idempotencyKey: `account-deletion-verify/${key}`,
    });
    if (!result.isOk()) {
      throw result.error;
    }
  }
}
