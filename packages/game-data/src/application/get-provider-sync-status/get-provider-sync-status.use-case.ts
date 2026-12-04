import type { ClockPort } from "@futrob/shared-kernel";
import { providerSyncDedupeKey } from "../../domain/entities/provider-sync-job.ts";
import type { ProviderSyncJobRepository } from "../../domain/ports/provider-sync-job.repository.ts";
import {
  PROVIDER_SYNC_MANUAL_COOLDOWN_MS,
  summarizeProviderSync,
  type ProviderSyncSummary,
} from "../../domain/policies/provider-sync-summary.ts";
import type { ProviderSyncTarget } from "../request-provider-sync/request-provider-sync.use-case.ts";

/** The state a person sees of the targets a `RequestProviderSyncUseCase` would sync. */
export class GetProviderSyncStatusUseCase {
  constructor(
    private readonly deps: {
      readonly jobs: Pick<ProviderSyncJobRepository, "findLatest">;
      readonly clock: ClockPort;
      readonly cooldownMs?: number;
    },
  ) {}

  async execute(input: {
    readonly organizationId: string;
    readonly targets: readonly ProviderSyncTarget[];
  }): Promise<ProviderSyncSummary> {
    const latest = await Promise.all(
      input.targets.map((target) =>
        this.deps.jobs.findLatest({
          organizationId: input.organizationId,
          dedupeKey: providerSyncDedupeKey(target),
        }),
      ),
    );
    return summarizeProviderSync(
      latest,
      this.deps.clock.now(),
      this.deps.cooldownMs ?? PROVIDER_SYNC_MANUAL_COOLDOWN_MS,
    );
  }
}
