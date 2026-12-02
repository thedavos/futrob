import {
  ArchiveCompetitionUseCase,
  DeleteCompetitionDraftUseCase,
  FinishCompetitionUseCase,
  PauseCompetitionUseCase,
  ResumeCompetitionUseCase,
} from "@futrob/competitions";
import type { OrganizationOperationAuditRepository } from "@futrob/organizations";
import type {
  AuthorizationPort,
  ClockPort,
  IdGeneratorPort,
  TransactionPort,
} from "@futrob/shared-kernel";
import { CompetitionEncounterProgressBridge } from "@/adapters/competitions/competition-encounter-progress.bridge.ts";
import { CompetitionLifecycleOperationAudit } from "@/adapters/competitions/competition-lifecycle-audit.adapter.ts";
import type { CompetitionsModule } from "./competitions.module.ts";
import type { ResultsModule } from "./results.module.ts";
import type { SchedulingModule } from "./scheduling.module.ts";

/**
 * Pause, resume, finish, archive and delete-draft. Each one writes the status and its
 * `organization_operation_audit` entry in one transaction under the organization's quota lock.
 */
export function createCompetitionLifecycle(input: {
  readonly authorization: AuthorizationPort;
  readonly clock: ClockPort;
  readonly ids: IdGeneratorPort;
  readonly transaction: TransactionPort;
  readonly operations: OrganizationOperationAuditRepository;
  readonly competitions: CompetitionsModule;
  readonly scheduling: SchedulingModule;
  readonly results: ResultsModule;
}) {
  const deps = {
    competitions: input.competitions.repository,
    authorization: input.authorization,
    clock: input.clock,
    transaction: input.transaction,
    quotaLock: input.competitions.quotaLock,
    audit: new CompetitionLifecycleOperationAudit({ operations: input.operations, ids: input.ids }),
  };
  return {
    pause: new PauseCompetitionUseCase(deps),
    resume: new ResumeCompetitionUseCase(deps),
    finish: new FinishCompetitionUseCase({
      ...deps,
      encounters: new CompetitionEncounterProgressBridge({
        fixturePlans: input.scheduling.fixturePlans,
        officialResults: input.results.officialResultReader,
      }),
    }),
    archive: new ArchiveCompetitionUseCase(deps),
    deleteDraft: new DeleteCompetitionDraftUseCase(deps),
  };
}

export type CompetitionLifecycleCommands = ReturnType<typeof createCompetitionLifecycle>;
