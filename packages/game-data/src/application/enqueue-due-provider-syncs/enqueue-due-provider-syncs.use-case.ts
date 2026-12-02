import type { IdGeneratorPort, ClockPort } from "@futrob/shared-kernel";
import { providerSyncDedupeKey } from "../../domain/entities/provider-sync-job.ts";
import type { AutomaticProviderSyncAccessPort } from "../../domain/ports/automatic-provider-sync-access.port.ts";
import type { DueProviderSyncTargetFeed } from "../../domain/ports/due-provider-sync-target.feed.ts";
import type { ProviderSyncJobRepository } from "../../domain/ports/provider-sync-job.repository.ts";
import {
  PROVIDER_SYNC_DUE_ENQUEUE_LIMIT,
  PROVIDER_SYNC_DUE_SCAN_LIMIT,
  PROVIDER_SYNC_ENQUEUE_COOLDOWN_MS,
  providerSyncStillCovered,
} from "../../domain/policies/provider-sync-enqueue-coverage.ts";
import type { EnqueueProviderSyncJobUseCase } from "../enqueue-provider-sync-job/enqueue-provider-sync-job.use-case.ts";

export interface EnqueuedProviderSyncJobRef {
  readonly id: string;
  readonly requestId: string;
}

export interface EnqueueDueProviderSyncsResult {
  readonly enqueued: number;
  readonly alreadyCovered: number;
  /** Left for a later run: over the tick cap, or refused by the monthly quota. */
  readonly deferred: number;
  /** Targets (club and match type) of organizations whose plan excludes automatic sync. */
  readonly skippedByPlan: number;
  readonly jobs: readonly EnqueuedProviderSyncJobRef[];
}

/**
 * Persists the cron's due syncs. Organizations without automatic sync in their plan are
 * skipped before any quota is reserved, and the scan pages past them so they never starve
 * eligible organizations. Each run reads each organization's plan at most once.
 */
export class EnqueueDueProviderSyncsUseCase {
  constructor(
    private readonly deps: {
      readonly targets: DueProviderSyncTargetFeed;
      readonly jobs: Pick<ProviderSyncJobRepository, "findLatest">;
      readonly enqueue: Pick<EnqueueProviderSyncJobUseCase, "execute">;
      readonly automaticSync: AutomaticProviderSyncAccessPort;
      readonly ids: IdGeneratorPort;
      readonly clock: ClockPort;
      readonly cooldownMs?: number;
      readonly maxEnqueues?: number;
      readonly scanLimit?: number;
    },
  ) {}

  async execute(): Promise<EnqueueDueProviderSyncsResult> {
    const now = this.deps.clock.now();
    const maxEnqueues = this.deps.maxEnqueues ?? PROVIDER_SYNC_DUE_ENQUEUE_LIMIT;
    const cooldownMs = this.deps.cooldownMs ?? PROVIDER_SYNC_ENQUEUE_COOLDOWN_MS;
    const scanLimit = this.deps.scanLimit ?? PROVIDER_SYNC_DUE_SCAN_LIMIT;
    const allowed = new Map<string, boolean>();
    const excluded: string[] = [];
    const seen = new Set<string>();
    let enqueued = 0;
    let deferred = 0;
    let alreadyCovered = 0;
    let skippedByPlan = 0;
    const jobs: EnqueuedProviderSyncJobRef[] = [];

    for (;;) {
      const page = await this.deps.targets.list({
        now,
        cooldownMs,
        limit: scanLimit,
        excludeOrganizationIds: [...excluded],
      });
      let excludedMore = false;
      let index = 0;
      while (index < page.length && enqueued < maxEnqueues) {
        const target = page[index];
        if (!target) break;
        index += 1;
        const dedupeKey = providerSyncDedupeKey({
          providerKey: target.providerKey,
          sync: target,
        });
        // A later page repeats eligible targets that this run already handled.
        const seenKey = `${target.organizationId}\u0000${dedupeKey}`;
        if (seen.has(seenKey)) continue;
        seen.add(seenKey);
        if (!(await this.allowsAutomaticSync(target.organizationId, allowed))) {
          skippedByPlan += 1;
          if (!excluded.includes(target.organizationId)) {
            excluded.push(target.organizationId);
            excludedMore = true;
          }
          continue;
        }
        const latest = await this.deps.jobs.findLatest({
          organizationId: target.organizationId,
          dedupeKey,
        });
        if (providerSyncStillCovered(latest, now, cooldownMs)) {
          alreadyCovered += 1;
          continue;
        }
        const requestId = this.deps.ids.generate();
        const job = await this.deps.enqueue.execute({
          organizationId: target.organizationId,
          providerKey: target.providerKey,
          requestId,
          sync: {
            externalClubId: target.externalClubId,
            platform: target.platform,
            gameEdition: target.gameEdition,
            matchType: target.matchType,
            maxResultCount: target.maxResultCount,
          },
        });
        if (!job.isOk()) {
          deferred += 1;
          continue;
        }
        if (job.value.requestId !== requestId) {
          alreadyCovered += 1;
          continue;
        }
        enqueued += 1;
        jobs.push({ id: job.value.id, requestId: job.value.requestId });
      }

      if (enqueued < maxEnqueues && excludedMore && page.length >= scanLimit) continue;
      // Targets past the tick cap: a known plan exclusion stays one, the rest wait.
      for (const target of page.slice(index)) {
        if (allowed.get(target.organizationId) === false) skippedByPlan += 1;
        else deferred += 1;
      }
      return { enqueued, alreadyCovered, deferred, skippedByPlan, jobs };
    }
  }

  private async allowsAutomaticSync(
    organizationId: string,
    allowed: Map<string, boolean>,
  ): Promise<boolean> {
    const known = allowed.get(organizationId);
    if (known !== undefined) return known;
    const granted = await this.deps.automaticSync.allowsAutomaticSync(organizationId);
    allowed.set(organizationId, granted);
    return granted;
  }
}
