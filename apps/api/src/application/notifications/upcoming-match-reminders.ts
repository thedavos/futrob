import { isPlayStoppedStatus, type CompetitionRepository } from "@futrob/competitions";
import type { RecordedActivityReader } from "@futrob/notifications";
import {
  officialMatchSchedules,
  type EncounterScheduleSnapshot,
  type EncounterWindowReaderPort,
  type OfficialMatchRepository,
} from "@futrob/scheduling";
import {
  err,
  ok,
  TaggedError,
  type ActorId,
  type ClockPort,
  type Result,
  type TransactionPort,
} from "@futrob/shared-kernel";
import type { ActivityWriter } from "@/di/notifications.module.ts";
import { encounterSubject, type ActivitySubjectReaders } from "./activity-subjects.ts";

export class UpcomingMatchActorUnavailable extends TaggedError("UpcomingMatchActorUnavailable")<{
  code: "notifications.upcoming_match_actor_unavailable";
  message: string;
}> {}

/** FTR-NTF-001 default: participants hear of a match 2 h before it starts. */
export const DEFAULT_UPCOMING_MATCH_WINDOW_MINUTES = 120;
const PAGE_SIZE = 200;

/**
 * Reminds both Teams of each OfficialMatch slot starting within the window. The reminder is
 * keyed by Encounter, slot and current start: every run inside the window finds it recorded
 * and skips it before any write, so it is told once; a slot moved to another start is told
 * again with its new start. A slot that already started is never reminded, and neither is one of
 * a competition whose play is stopped or over (ADR-0025). Runs every minute
 * from the web Worker Cron.
 */
export class RunUpcomingMatchReminders {
  constructor(
    private readonly deps: {
      readonly encounters: Pick<EncounterWindowReaderPort, "listStartingBetween">;
      readonly officialMatches: Pick<OfficialMatchRepository, "listByEncounter">;
      readonly competitions: Pick<CompetitionRepository, "findById">;
      readonly recorded: RecordedActivityReader;
      readonly writer: ActivityWriter;
      readonly readers: ActivitySubjectReaders;
      readonly transaction: TransactionPort;
      readonly clock: ClockPort;
      readonly windowMinutes: number;
      readonly resolveSystemActor: () => Promise<ActorId | null>;
    },
  ) {}

  async execute(): Promise<Result<{ readonly reminded: number }, UpcomingMatchActorUnavailable>> {
    const actorId = await this.deps.resolveSystemActor();
    if (!actorId) {
      return err(
        new UpcomingMatchActorUnavailable({
          code: "notifications.upcoming_match_actor_unavailable",
          message: "SCHEDULING_SYSTEM_ACTOR_ID must reference an actor provisioned by identity",
        }),
      );
    }
    const now = this.deps.clock.now();
    const until = new Date(now.getTime() + this.deps.windowMinutes * 60_000);
    const isPlaying = this.playingCompetitions();
    let reminded = 0;
    for await (const encounter of this.encountersStartingBetween(now, until)) {
      if (!(await isPlaying(encounter))) continue;
      const slots = officialMatchSchedules(
        encounter,
        await this.deps.officialMatches.listByEncounter(encounter.encounterId),
      ).filter(
        (slot) =>
          slot.scheduledStartAt.getTime() > now.getTime() &&
          slot.scheduledStartAt.getTime() <= until.getTime(),
      );
      if (slots.length === 0) continue;
      const teams = [encounter.homeTeamId, encounter.awayTeamId].map((teamId) => ({
        audience: "team" as const,
        audienceId: teamId,
      }));
      const reminders = slots.map((slot) => ({
        startsAt: slot.scheduledStartAt,
        sourceId: `${encounter.encounterId}:${slot.slot}:${slot.scheduledStartAt.toISOString()}`,
      }));
      const recordedIds = await this.deps.recorded.findRecordedSourceIds({
        organizationId: encounter.organizationId,
        sourceName: "upcoming_match",
        sourceIds: reminders.map((reminder) => reminder.sourceId),
        audiences: teams,
      });
      const pending = reminders.filter((reminder) => !recordedIds.has(reminder.sourceId));
      if (pending.length === 0) continue;
      const subject = await encounterSubject(this.deps.readers, encounter);
      for (const { startsAt, sourceId } of pending) {
        const recorded = await this.deps.transaction.runInTransaction(() =>
          this.deps.writer.record({
            organizationId: encounter.organizationId,
            competitionId: encounter.competitionId,
            kind: "upcoming_match",
            source: { name: "upcoming_match", id: sourceId },
            resource: { type: "encounter", id: encounter.encounterId },
            subject,
            actorId,
            occurredAt: now,
            bornClosed: true,
            recipients: teams.map((team) => ({ ...team, requiresAction: false })),
            emailDetails: { startsAt },
          }),
        );
        if (recorded) reminded += 1;
      }
    }
    return ok({ reminded });
  }

  /** Reads each competition's status once per run, however many Encounters it has in the window. */
  private playingCompetitions() {
    const known = new Map<string, Promise<boolean>>();
    return ({ organizationId, competitionId }: EncounterScheduleSnapshot): Promise<boolean> => {
      const playing =
        known.get(competitionId) ??
        this.deps.competitions
          .findById(organizationId, competitionId)
          .then((draft) => !(draft && isPlayStoppedStatus(draft.competition.status)));
      known.set(competitionId, playing);
      return playing;
    };
  }

  /** Every page of the window: a crowded kickoff must not hide the Encounters past the first. */
  private async *encountersStartingBetween(from: Date, to: Date) {
    let after: Pick<EncounterScheduleSnapshot, "scheduledStartAt" | "encounterId"> | undefined;
    for (;;) {
      const page = await this.deps.encounters.listStartingBetween({
        from,
        to,
        limit: PAGE_SIZE,
        after,
      });
      yield* page;
      const last = page.at(-1);
      if (page.length < PAGE_SIZE || !last) return;
      after = last;
    }
  }
}
