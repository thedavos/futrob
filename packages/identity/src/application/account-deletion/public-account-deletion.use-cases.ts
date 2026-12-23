import {
  addDays,
  err,
  ok,
  type ActorId,
  type ClockPort,
  type IdGeneratorPort,
  type Result,
  type TransactionPort,
} from "@futrob/shared-kernel";
import {
  AccountDeleted,
  AccountDeletionBlocked,
  PublicAccountDeletionTokenInvalid,
} from "../../domain/errors/account-deletion.errors.ts";
import type {
  AccountDeletionBlockersPort,
  AccountDeletionRepository,
  ActorByEmailReaderPort,
  ActorSessionsPort,
  PublicAccountDeletionMailPort,
  PublicAccountDeletionTokenRepository,
  PublicAccountDeletionTokenServicePort,
} from "../../domain/ports/account-deletion.port.ts";
import {
  ACCOUNT_DELETION_GRACE_DAYS,
  PUBLIC_ACCOUNT_DELETION_TOKEN_TTL_MINUTES,
} from "../../domain/value-objects/account-deletion.ts";
import type { AccountDeletionStatus } from "./account-deletion.use-cases.ts";

export interface InitiatePublicAccountDeletionInput {
  readonly email: string;
  readonly locale: "es" | "en";
}

export interface InitiatePublicAccountDeletionResult {
  readonly accepted: true;
}

/**
 * Starts the signed-out account deletion flow (ADR-0030 / LEGAL-01).
 * Always returns `{ accepted: true }` regardless of whether the email belongs to an
 * active account, preventing account enumeration. An ownership verification email is sent
 * only when an active, non-deleted account matches the normalized address.
 */
export class InitiatePublicAccountDeletionUseCase {
  constructor(
    private readonly deps: {
      readonly actorsByEmail: ActorByEmailReaderPort;
      readonly accounts: AccountDeletionRepository;
      readonly tokens: PublicAccountDeletionTokenRepository;
      readonly tokenService: PublicAccountDeletionTokenServicePort;
      readonly mail: PublicAccountDeletionMailPort;
      readonly confirmUrl: (rawToken: string) => string;
      readonly clock: ClockPort;
      readonly ids: IdGeneratorPort;
      readonly ttlMinutes?: number;
      readonly onDeliveryError?: (cause: unknown) => void;
    },
  ) {}

  async execute(
    input: InitiatePublicAccountDeletionInput,
  ): Promise<InitiatePublicAccountDeletionResult> {
    const normalizedEmail = input.email.trim().toLowerCase();
    if (!normalizedEmail) return { accepted: true };

    const actor = await this.deps.actorsByEmail.findActiveByEmail(normalizedEmail);
    if (!actor) return { accepted: true };

    const state = await this.deps.accounts.findState(actor.actorId);
    if (state.kind === "deleted") return { accepted: true };

    const now = this.deps.clock.now();
    const ttlMinutes = this.deps.ttlMinutes ?? PUBLIC_ACCOUNT_DELETION_TOKEN_TTL_MINUTES;
    const expiresAt = new Date(now.getTime() + ttlMinutes * 60_000);
    const { rawToken, tokenHash } = this.deps.tokenService.generate();

    await this.deps.tokens.create({
      id: this.deps.ids.generate(),
      actorId: actor.actorId,
      email: normalizedEmail,
      tokenHash,
      createdAt: now,
      expiresAt,
    });

    try {
      await this.deps.mail.sendVerification({
        to: actor.email,
        displayName: actor.displayName,
        locale: input.locale,
        confirmUrl: this.deps.confirmUrl(rawToken),
        expiresAt,
      });
    } catch (cause) {
      this.deps.onDeliveryError?.(cause);
    }

    return { accepted: true };
  }
}

export interface ConfirmPublicAccountDeletionInput {
  readonly token: string;
}

/**
 * Completes ownership verification for a signed-out deletion request and schedules
 * anonymization through the exact ADR-0030 lifecycle (blockers, 30-day grace period,
 * session revocation). Single-use and expiring.
 */
export class ConfirmPublicAccountDeletionUseCase {
  constructor(
    private readonly deps: {
      readonly actorsByEmail: ActorByEmailReaderPort;
      readonly accounts: AccountDeletionRepository;
      readonly blockers: AccountDeletionBlockersPort;
      readonly sessions: ActorSessionsPort;
      readonly tokens: PublicAccountDeletionTokenRepository;
      readonly tokenService: PublicAccountDeletionTokenServicePort;
      readonly transaction: TransactionPort;
      readonly clock: ClockPort;
      readonly graceDays?: number;
    },
  ) {}

  async execute(
    input: ConfirmPublicAccountDeletionInput,
  ): Promise<
    Result<
      AccountDeletionStatus,
      PublicAccountDeletionTokenInvalid | AccountDeleted | AccountDeletionBlocked
    >
  > {
    const rawToken = input.token.trim();
    if (!rawToken) return err(invalidTokenError());

    const tokenHash = this.deps.tokenService.hash(rawToken);
    const now = this.deps.clock.now();
    const record = await this.deps.tokens.findActiveByHash({ tokenHash, now });
    if (!record) return err(invalidTokenError());

    const currentOwner = await this.deps.actorsByEmail.findActiveByEmail(record.email);
    if (!currentOwner || currentOwner.actorId !== record.actorId) {
      return err(invalidTokenError());
    }

    const current = await this.deps.accounts.findState(record.actorId);
    if (current.kind === "deleted") {
      await this.deps.tokens.consumeByHash({ tokenHash, now });
      return err(
        new AccountDeleted({
          code: "identity.account_deleted",
          message: "This account was deleted",
        }),
      );
    }

    if (current.kind === "scheduled") {
      const consumed = await this.deps.transaction.runInTransaction(() =>
        this.deps.tokens.consumeByHash({ tokenHash, now }),
      );
      if (!consumed) return err(invalidTokenError());
      await revokeActorSessions(this.deps, record.actorId);
      return ok({ state: current, blockers: [] });
    }

    const blockers = await this.deps.blockers.listBlockers(record.actorId);
    if (blockers.length > 0) {
      return err(
        new AccountDeletionBlocked({
          code: "identity.account_deletion_blocked",
          message: "Resolve the listed responsibilities before deleting the account",
          details: { blockers },
        }),
      );
    }

    const requestedAt = this.deps.clock.now();
    const scheduledFor = addDays(requestedAt, this.deps.graceDays ?? ACCOUNT_DELETION_GRACE_DAYS);
    const committed = await this.deps.transaction.runInTransaction(async () => {
      const consumed = await this.deps.tokens.consumeByHash({ tokenHash, now: requestedAt });
      if (!consumed) return null;
      await this.deps.accounts.schedule({
        actorId: consumed.actorId,
        requestedAt,
        scheduledFor,
      });
      return consumed.actorId;
    });
    if (!committed) return err(invalidTokenError());

    await revokeActorSessions(this.deps, committed);
    return ok({ state: { kind: "scheduled", requestedAt, scheduledFor }, blockers: [] });
  }
}

function invalidTokenError(): PublicAccountDeletionTokenInvalid {
  return new PublicAccountDeletionTokenInvalid({
    code: "identity.account_deletion_token_invalid",
    message: "The account deletion link is invalid or has expired",
  });
}

async function revokeActorSessions(
  deps: {
    readonly accounts: AccountDeletionRepository;
    readonly sessions: ActorSessionsPort;
    readonly clock: ClockPort;
  },
  actorId: ActorId,
): Promise<void> {
  await deps.sessions.revokeAll(actorId);
  await deps.accounts.markSessionsRevoked({ actorId, revokedAt: deps.clock.now() });
}
