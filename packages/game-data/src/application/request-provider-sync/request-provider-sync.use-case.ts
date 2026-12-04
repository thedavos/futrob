import { err, ok, type ClockPort, type Result } from "@futrob/shared-kernel";
import type { ProviderSyncJob } from "../../domain/entities/provider-sync-job.ts";
import { providerSyncDedupeKey } from "../../domain/entities/provider-sync-job.ts";
import type { ProviderSyncQuotaExhausted } from "../../domain/errors/provider-sync-job.errors.ts";
import type { GetRecentMatchesInput } from "../../domain/ports/game-data-provider.port.ts";
import type { ProviderSyncJobRepository } from "../../domain/ports/provider-sync-job.repository.ts";
import { providerSyncStillCovered } from "../../domain/policies/provider-sync-enqueue-coverage.ts";
import {
  PROVIDER_SYNC_MANUAL_COOLDOWN_MS,
  summarizeProviderSync,
  type ProviderSyncSummary,
} from "../../domain/policies/provider-sync-summary.ts";
import type { GameDataProviderKey } from "../../domain/value-objects/provider-key.ts";
import type { EnqueuedProviderSyncJobRef } from "../enqueue-due-provider-syncs/enqueue-due-provider-syncs.use-case.ts";
import type { EnqueueProviderSyncJobUseCase } from "../enqueue-provider-sync-job/enqueue-provider-sync-job.use-case.ts";

/** One club and mode to sync for an organization. */
export interface ProviderSyncTarget {
  readonly providerKey: GameDataProviderKey;
  readonly sync: GetRecentMatchesInput;
}

export interface RequestedProviderSync {
  /** Jobs this request created; the caller publishes them to the queue. */
  readonly jobs: readonly EnqueuedProviderSyncJobRef[];
  readonly summary: ProviderSyncSummary;
  /** Set when the quota ran out after some jobs, so the rest of the targets were not synced. */
  readonly quotaExhausted: ProviderSyncQuotaExhausted | null;
}

/**
 * A person's sync of several targets. A target with an active job, or one that finished
 * within the cooldown, is left as is and charged nothing. Targets are tried in order; the
 * request fails with the quota error only when the quota stopped it before any new job.
 */
export class RequestProviderSyncUseCase {
  constructor(
    private readonly deps: {
      readonly jobs: Pick<ProviderSyncJobRepository, "findLatest">;
      readonly enqueue: Pick<EnqueueProviderSyncJobUseCase, "execute">;
      readonly clock: ClockPort;
      readonly cooldownMs?: number;
    },
  ) {}

  async execute(input: {
    readonly organizationId: string;
    readonly requestId: string;
    readonly targets: readonly ProviderSyncTarget[];
  }): Promise<Result<RequestedProviderSync, ProviderSyncQuotaExhausted>> {
    const now = this.deps.clock.now();
    const cooldownMs = this.deps.cooldownMs ?? PROVIDER_SYNC_MANUAL_COOLDOWN_MS;
    const latest: (ProviderSyncJob | null)[] = [];
    const jobs: EnqueuedProviderSyncJobRef[] = [];
    let refusal: ProviderSyncQuotaExhausted | null = null;

    for (const target of input.targets) {
      const current = await this.deps.jobs.findLatest({
        organizationId: input.organizationId,
        dedupeKey: providerSyncDedupeKey(target),
      });
      if (refusal || providerSyncStillCovered(current, now, cooldownMs)) {
        latest.push(current);
        continue;
      }
      const enqueued = await this.deps.enqueue.execute({
        organizationId: input.organizationId,
        providerKey: target.providerKey,
        requestId: input.requestId,
        sync: target.sync,
      });
      if (!enqueued.isOk()) {
        refusal = enqueued.error;
        latest.push(current);
        continue;
      }
      latest.push(enqueued.value);
      // A concurrent request may have won the dedupe key; its caller publishes that job.
      if (enqueued.value.requestId === input.requestId) {
        jobs.push({ id: enqueued.value.id, requestId: enqueued.value.requestId });
      }
    }

    if (refusal && jobs.length === 0) return err(refusal);
    return ok({
      jobs,
      summary: summarizeProviderSync(latest, now, cooldownMs),
      quotaExhausted: refusal,
    });
  }
}
