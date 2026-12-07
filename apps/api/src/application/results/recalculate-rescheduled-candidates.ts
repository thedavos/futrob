import {
  EncounterNotFound,
  type AssociateEncounterCandidatesError,
  type RecalculateEncounterCandidatesUseCase,
} from "@futrob/results";
import type { ScheduleChangeApplicationFeedPort } from "@futrob/scheduling";
import { err, ok, type ClockPort, type Result } from "@futrob/shared-kernel";
import type { CandidateNotices } from "@/application/notifications/ea-candidates-activity.ts";

export const CANDIDATE_RECALCULATION_CONSUMER = "results.candidate-recalculation";
const PAGE_SIZE = 50;

/**
 * Consumes the schedule change handoff, negotiated changes and direct fixture edits alike, and
 * recalculates the candidates of each rescheduled Encounter from its stored slot starts. It never applies a schedule, selects or approves.
 * An application is acknowledged only after its recalculation converged, and its new candidates
 * were told to both Teams, or its Encounter is gone; a transient failure or crash leaves it
 * unacknowledged for the next run.
 */
export class RecalculateRescheduledCandidates {
  constructor(
    private readonly deps: {
      readonly feed: ScheduleChangeApplicationFeedPort;
      readonly recalculate: Pick<RecalculateEncounterCandidatesUseCase, "execute">;
      readonly candidates?: CandidateNotices;
      readonly clock: ClockPort;
    },
  ) {}

  async execute(): Promise<
    Result<{ readonly recalculated: number }, AssociateEncounterCandidatesError>
  > {
    let recalculated = 0;
    for (;;) {
      const page = await this.deps.feed.listUnacknowledged({
        consumer: CANDIDATE_RECALCULATION_CONSUMER,
        limit: PAGE_SIZE,
      });
      for (const application of page) {
        const input = {
          organizationId: application.organizationId,
          encounterId: application.encounterId,
        };
        const result = await this.deps.recalculate.execute(input);
        if (result.isErr() && !EncounterNotFound.is(result.error)) return err(result.error);
        if (result.isOk()) await this.deps.candidates?.associated(input, result.value);
        await this.deps.feed.acknowledge({
          consumer: CANDIDATE_RECALCULATION_CONSUMER,
          source: application.source,
          applicationId: application.applicationId,
          acknowledgedAt: this.deps.clock.now(),
        });
        recalculated += 1;
      }
      if (page.length < PAGE_SIZE) return ok({ recalculated });
    }
  }
}
