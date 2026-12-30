import {
  ACTOR_DELETED_EVENT,
  type ActorDeletedEvent,
  CancelAccountDeletionUseCase,
  ConfirmPublicAccountDeletionUseCase,
  ExecuteAccountDeletionUseCase,
  GetAccountDeletionStatusUseCase,
  InitiatePublicAccountDeletionUseCase,
  RequestAccountDeletionUseCase,
  type AccountDeletionBlockersPort,
  type ActorIdentityEraserPort,
  type ActorSessionsPort,
} from "@futrob/identity";
import type { EmailSenderPort } from "@futrob/notifications";
import {
  asActorId,
  type ActorId,
  type ClockPort,
  type DomainEvent,
  type EventPublisherPort,
  type IdGeneratorPort,
  type TransactionPort,
} from "@futrob/shared-kernel";
import type { Pool } from "pg";
import {
  hasPlayerRenewal,
  listOrganizationsWithRenewal,
  removeDeletedActorBilling,
} from "@/adapters/billing/account-deletion.cleanup.ts";
import { removeDeletedActorFromCompetitions } from "@/adapters/competitions/account-deletion.cleanup.ts";
import {
  InMemoryAccountDeletionRepository,
  InMemoryCredentialVerifier,
  PostgresAccountDeletionRepository,
} from "@/adapters/identity/account-deletion.repositories.ts";
import { InMemoryActorContactReader } from "@/adapters/identity/actor-contact.reader.ts";
import {
  createUnconfiguredAuthInternalAdapters,
  type AuthInternalAdapters,
} from "@/adapters/identity/http-auth-internal.client.ts";
import {
  CryptoPublicAccountDeletionTokenService,
  EmailSenderPublicAccountDeletionMail,
  InMemoryActorByEmailReader,
  InMemoryPublicAccountDeletionTokenRepository,
  PostgresActorByEmailReader,
  PostgresPublicAccountDeletionTokenRepository,
} from "@/adapters/identity/public-account-deletion.adapters.ts";
import {
  closeDeletedActorActivity,
  retireDeletedActorEmail,
} from "@/adapters/notifications/account-deletion.cleanup.ts";
import {
  listSoleOrganizerBlockers,
  removeDeletedActorFromOrganizations,
} from "@/adapters/organizations/account-deletion.adapters.ts";
import { removeDeletedActorPersonalStats } from "@/adapters/statistics/account-deletion.cleanup.ts";
import {
  listActiveCaptainBlockers,
  removeDeletedActorFromTeams,
} from "@/adapters/teams/account-deletion.adapters.ts";
import { logCorrelatedError } from "@/context/request-correlation.ts";
import { captureUnexpectedError } from "@/observability/sentry.ts";

/** One context's reaction to `identity.actor-deleted`. Must be idempotent. */
export type ActorDeletedReaction = (actorId: ActorId, at: Date) => Promise<void>;

/**
 * Delivers `identity.actor-deleted` in process to every context, inside the transaction the
 * job opened, until the outbox is wired (ADR-0030). A failing reaction rolls the deletion back.
 */
export class InProcessActorDeletedPublisher implements EventPublisherPort {
  constructor(private readonly reactions: readonly ActorDeletedReaction[]) {}

  async publish(event: DomainEvent): Promise<void> {
    if (event.eventName !== ACTOR_DELETED_EVENT) return;
    // SAFETY: only ExecuteAccountDeletion publishes ACTOR_DELETED_EVENT, with an ActorDeletedEvent payload.
    const payload = event.payload as ActorDeletedEvent["payload"];
    const actorId = asActorId(payload.actorId);
    const at = new Date(event.occurredAt);
    for (const react of this.reactions) await react(actorId, at);
  }

  async publishMany(events: readonly DomainEvent[]): Promise<void> {
    for (const event of events) await this.publish(event);
  }
}

export function postgresActorDeletedReactions(pool: Pool): ActorDeletedReaction[] {
  return [
    (actorId, at) => removeDeletedActorFromTeams(pool, actorId, at),
    (actorId) => removeDeletedActorFromOrganizations(pool, actorId),
    (actorId, at) => removeDeletedActorFromCompetitions(pool, actorId, at),
    (actorId) => removeDeletedActorBilling(pool, actorId),
    (actorId) => removeDeletedActorPersonalStats(pool, actorId),
    (actorId, at) => closeDeletedActorActivity(pool, actorId, at),
    (actorId, at) => retireDeletedActorEmail(pool, actorId, at),
  ];
}

export function createAccountDeletion(input: {
  readonly pool: Pool | undefined;
  readonly clock: ClockPort;
  readonly ids: IdGeneratorPort;
  readonly transaction: TransactionPort;
  /** Auth-owned internal operations (`apps/auth`); required in Postgres mode. */
  readonly authInternal?: AuthInternalAdapters;
  readonly contacts?: InMemoryActorContactReader;
  readonly emailSender?: EmailSenderPort | null;
  readonly webBaseUrl?: string;
  readonly graceDays?: number;
}) {
  const { pool } = input;
  const authAdapters =
    input.authInternal ?? (pool ? createUnconfiguredAuthInternalAdapters() : undefined);
  const accounts = pool
    ? new PostgresAccountDeletionRepository(pool)
    : new InMemoryAccountDeletionRepository();
  const credentials = authAdapters?.credentials ?? new InMemoryCredentialVerifier();
  const sessions: ActorSessionsPort = authAdapters?.sessions ?? {
    revokeAll: async () => undefined,
  };
  const identityEraser: ActorIdentityEraserPort = authAdapters?.identityEraser ?? {
    eraseIdentity: async () => undefined,
  };
  const blockers: AccountDeletionBlockersPort = {
    async listBlockers(actorId) {
      if (!pool) return [];
      // Store billing is managed outside Futrob and survives account deletion (ADR-0030).
      const personal = (await hasPlayerRenewal(pool, actorId))
        ? [{ kind: "player-subscription" as const }]
        : [];
      return [
        ...personal,
        ...(await listSoleOrganizerBlockers(pool, actorId, (organizationIds) =>
          listOrganizationsWithRenewal(pool, organizationIds),
        )),
        ...(await listActiveCaptainBlockers(pool, actorId)),
      ];
    },
  };
  const events = new InProcessActorDeletedPublisher(
    pool ? postgresActorDeletedReactions(pool) : [],
  );
  const contacts = input.contacts ?? new InMemoryActorContactReader();
  const publicTokens = pool
    ? new PostgresPublicAccountDeletionTokenRepository(pool)
    : new InMemoryPublicAccountDeletionTokenRepository(contacts);
  const tokenService = new CryptoPublicAccountDeletionTokenService();
  const actorsByEmail = pool
    ? new PostgresActorByEmailReader(pool)
    : new InMemoryActorByEmailReader(contacts);
  const webBaseUrl = (input.webBaseUrl ?? "http://localhost:3000").replace(/\/+$/, "");

  return {
    accounts,
    credentials,
    get: new GetAccountDeletionStatusUseCase(accounts, blockers),
    request: new RequestAccountDeletionUseCase({
      accounts,
      blockers,
      credentials,
      sessions,
      clock: input.clock,
      graceDays: input.graceDays,
    }),
    initiatePublic: input.emailSender
      ? new InitiatePublicAccountDeletionUseCase({
          actorsByEmail,
          accounts,
          tokens: publicTokens,
          tokenService,
          mail: new EmailSenderPublicAccountDeletionMail(input.emailSender),
          confirmUrl: (rawToken) =>
            `${webBaseUrl}/account/delete?token=${encodeURIComponent(rawToken)}`,
          clock: input.clock,
          ids: input.ids,
          onDeliveryError: (cause) => {
            logCorrelatedError("identity.public_account_deletion.email_failed", {
              errorName: cause instanceof Error ? cause.name : "UnknownError",
            });
            captureUnexpectedError(cause);
          },
        })
      : null,
    confirmPublic: new ConfirmPublicAccountDeletionUseCase({
      actorsByEmail,
      accounts,
      blockers,
      sessions,
      tokens: publicTokens,
      tokenService,
      transaction: input.transaction,
      clock: input.clock,
      graceDays: input.graceDays,
    }),
    cancel: new CancelAccountDeletionUseCase(accounts, blockers),
    run: new ExecuteAccountDeletionUseCase({
      accounts,
      blockers,
      events,
      sessions,
      identityEraser,
      transaction: input.transaction,
      clock: input.clock,
      onErasureError: (cause) => {
        logCorrelatedError("identity.account_deletion.erasure_failed", {
          errorName: cause instanceof Error ? cause.name : "UnknownError",
        });
        // Wrapped because the Sentry policy drops tagged errors, and auth outages arrive as one.
        captureUnexpectedError(new Error("Account erasure failed", { cause }));
      },
    }),
  };
}

export type AccountDeletionComposition = ReturnType<typeof createAccountDeletion>;
