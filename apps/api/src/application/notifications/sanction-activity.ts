import type {
  CompetitionSanction,
  ImposeSanctionError,
  ImposeSanctionInput,
  RevokeSanctionError,
  RevokeSanctionInput,
} from "@futrob/competitions";
import type { AdvancementNotReversible, FixtureUpdateConflict } from "@futrob/scheduling";
import {
  err,
  ok,
  type ActorId,
  type CompetitionId,
  type Result,
  type TransactionPort,
} from "@futrob/shared-kernel";
import type { ActivityWriter } from "@/di/notifications.module.ts";
import { runAtomically } from "./run-atomically.ts";
import { competitionName, teamName, type ActivitySubjectReaders } from "./activity-subjects.ts";

/**
 * Activity of a sanction for the affected Team and the organization (ADR-0028). The reason
 * stays in the sanction; the feed only names the decision.
 *
 * Extension point for MAIL-01: when email exists, `imposed` and `revoked` are where the
 * sanctioned Team's captain is mailed. Both receive the stored sanction inside the command
 * transaction, so a mail outbox write commits or rolls back with it. The use cases do not
 * change.
 */
export class SanctionActivity {
  constructor(
    private readonly deps: {
      readonly writer: ActivityWriter;
      readonly readers: ActivitySubjectReaders;
    },
  ) {}

  imposed(sanction: CompetitionSanction): Promise<void> {
    return this.record(sanction, {
      sourceId: `sanction:${sanction.id}`,
      outcome: "sanction_imposed",
      actorId: sanction.imposedByActorId,
      occurredAt: sanction.imposedAt,
    });
  }

  revoked(sanction: CompetitionSanction): Promise<void> {
    if (sanction.revocation === null) return Promise.resolve();
    return this.record(sanction, {
      sourceId: `sanction-revocation:${sanction.id}`,
      outcome: "sanction_revoked",
      actorId: sanction.revocation.actorId,
      occurredAt: sanction.revocation.at,
    });
  }

  private async record(
    sanction: CompetitionSanction,
    fact: {
      readonly sourceId: string;
      readonly outcome: "sanction_imposed" | "sanction_revoked";
      readonly actorId: ActorId;
      readonly occurredAt: Date;
    },
  ): Promise<void> {
    const [competition, team] = await Promise.all([
      competitionName(this.deps.readers, sanction.organizationId, sanction.competitionId),
      teamName(this.deps.readers, sanction.organizationId, sanction.teamId),
    ]);
    await this.deps.writer.record({
      organizationId: sanction.organizationId,
      competitionId: sanction.competitionId,
      kind: "organizer_decision",
      source: { name: "organizer_decision", id: fact.sourceId },
      resource: { type: "competition", id: sanction.competitionId },
      subject: { competitionName: competition, teamName: team, outcome: fact.outcome },
      actorId: fact.actorId,
      occurredAt: fact.occurredAt,
      bornClosed: true,
      recipients: [
        { audience: "team", audienceId: sanction.teamId, requiresAction: false },
        {
          audience: "organization",
          audienceId: sanction.organizationId,
          requiresAction: false,
        },
      ],
    });
  }
}

/** Why a sanction's table effect refuses: the qualifier it moves already plays on (#359). */
export type SanctionTableEffectError = AdvancementNotReversible | FixtureUpdateConflict;

/**
 * The table effect of a sanction: rebuilds statistics when it moves points and reconciles the
 * qualifiers of the bracket with the new table. A refusal rolls the sanction back.
 */
export interface SanctionTableEffect {
  apply(sanction: CompetitionSanction): Promise<Result<void, SanctionTableEffectError>>;
}

/** Serializes the commands of one competition with its approvals and statistics rebuilds. */
export interface CompetitionCommandLock {
  runExclusive<T>(competitionId: CompetitionId, operation: () => Promise<T>): Promise<T>;
}

/**
 * Impose and revoke, each with its table rebuild, bracket reconciliation and activity in one
 * transaction under the competition lock. The lock is taken before the sanction is written, so
 * an approval of the same competition sees the sanction and its table together or neither. If
 * any effect fails or refuses, the sanction is not stored.
 */
export function createSanctionCommands(deps: {
  readonly transaction: TransactionPort;
  readonly competitionLock: CompetitionCommandLock;
  readonly activity: SanctionActivity;
  readonly table: SanctionTableEffect;
  readonly impose: {
    execute(input: ImposeSanctionInput): Promise<Result<CompetitionSanction, ImposeSanctionError>>;
  };
  readonly revoke: {
    execute(input: RevokeSanctionInput): Promise<Result<CompetitionSanction, RevokeSanctionError>>;
  };
}) {
  const { transaction, competitionLock, activity, table } = deps;
  function command<Input extends { readonly competitionId: CompetitionId }, Failure>(
    execute: (input: Input) => Promise<Result<CompetitionSanction, Failure>>,
    record: (sanction: CompetitionSanction) => Promise<void>,
  ) {
    return {
      execute: (input: Input) =>
        runAtomically<CompetitionSanction, Failure | SanctionTableEffectError>(transaction, () =>
          competitionLock.runExclusive(input.competitionId, async () => {
            const result = await execute(input);
            if (!result.isOk()) return err(result.error);
            const applied = await table.apply(result.value);
            if (applied.isErr()) return err(applied.error);
            await record(result.value);
            return ok(result.value);
          }),
        ),
    };
  }
  return {
    impose: command(
      (input: ImposeSanctionInput) => deps.impose.execute(input),
      (sanction) => activity.imposed(sanction),
    ),
    revoke: command(
      (input: RevokeSanctionInput) => deps.revoke.execute(input),
      (sanction) => activity.revoked(sanction),
    ),
  };
}

export type SanctionCommands = ReturnType<typeof createSanctionCommands>;
