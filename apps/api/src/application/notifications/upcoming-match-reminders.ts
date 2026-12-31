import {
  isPlayStoppedStatus,
  type CompetitionDraft,
  type CompetitionRepository,
} from "@futrob/competitions";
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
  type CompetitionId,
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
      readonly recorded: RecordedActivityReader;
      readonly writer: ActivityWriter;
      readonly readers: {
        readonly competitions: Pick<CompetitionRepository, "findByIds">;
        readonly teams: ActivitySubjectReaders["teams"];
      };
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
    const competitions = new Map<CompetitionId, CompetitionDraft | null>();
    const readers: ActivitySubjectReaders = {
      competitions: { findById: async (_organizationId, id) => competitions.get(id) ?? null },
      teams: this.deps.readers.teams,
    };
    let reminded = 0;
    for await (const encounter of this.encountersStartingBetween(now, until, competitions)) {
      const competition = competitions.get(encounter.competitionId)?.competition;
      if (competition && isPlayStoppedStatus(competition.status)) continue;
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
      const subject = await encounterSubject(readers, encounter);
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

  /** Adds the competitions a page is the first to name: one read, however many Encounters. */
  private async loadCompetitions(
    known: Map<CompetitionId, CompetitionDraft | null>,
    page: readonly EncounterScheduleSnapshot[],
  ): Promise<void> {
    const missing = new Map(
      page.filter((row) => !known.has(row.competitionId)).map((row) => [row.competitionId, row]),
    );
    if (missing.size === 0) return;
    const found = await this.deps.readers.competitions.findByIds([...missing.values()]);
    for (const id of missing.keys()) known.set(id, found.get(id) ?? null);
  }

  /** Every page of the window: a crowded kickoff must not hide the Encounters past the first. */
  private async *encountersStartingBetween(
    from: Date,
    to: Date,
    competitions: Map<CompetitionId, CompetitionDraft | null>,
  ) {
    let after: Pick<EncounterScheduleSnapshot, "scheduledStartAt" | "encounterId"> | undefined;
    for (;;) {
      const page = await this.deps.encounters.listStartingBetween({
        from,
        to,
        limit: PAGE_SIZE,
        after,
      });
      await this.loadCompetitions(competitions, page);
      yield* page;
      const last = page.at(-1);
      if (page.length < PAGE_SIZE || !last) return;
      after = last;
    }
  }
}
