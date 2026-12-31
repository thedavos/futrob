import type { ResolveOrganizationEntitlementsUseCase } from "@futrob/billing";
import {
  CloseActivityUseCase,
  DispatchEmailsUseCase,
  EnqueueEmailsUseCase,
  GetEmailPreferencesUseCase,
  ListActivitiesUseCase,
  RecordActivityUseCase,
  RecordEmailWebhookEventUseCase,
  SaveEmailPreferencesUseCase,
  UnsubscribeEmailUseCase,
  type ActivityEntryRepository,
  type CloseActivityInput,
  type CloseResourceActivityCommand,
  type EmailContactsPort,
  type EmailOutboxRepository,
  type EmailSenderPort,
  type EmailSuppressionRepository,
  type RecordedActivityReader,
} from "@futrob/notifications";
import type { MembershipRepository } from "@futrob/organizations";
import type { EncounterIdentityReaderPort } from "@futrob/results";
import type {
  CompetitionRosterMembershipRepository,
  PlayerProfileBatchReader,
} from "@futrob/teams";
import type {
  AuthorizationPort,
  ClockPort,
  IdGeneratorPort,
  TransactionPort,
} from "@futrob/shared-kernel";
import type { Pool } from "pg";
import { OrganizationAudienceAccessAdapter } from "@/adapters/authorization/organization-audience-access.ts";
import { InMemoryActivityEntryRepository } from "@/adapters/notifications/activity-entry.in-memory.repository.ts";
import { PostgresActivityEntryRepository } from "@/adapters/notifications/activity-entry.repository.ts";
import {
  ActivityAudienceEmailRecipients,
  BillingEmailChannelAccess,
  type OrganizationAudienceAccess,
} from "@/adapters/notifications/email-audience.bridges.ts";
import { InMemoryEmailOutboxRepository } from "@/adapters/notifications/email-outbox.in-memory.repository.ts";
import { PostgresEmailOutboxRepository } from "@/adapters/notifications/email-outbox.repository.ts";
import {
  InMemoryEmailPreferencesRepository,
  PostgresEmailPreferencesRepository,
} from "@/adapters/notifications/email-preferences.repository.ts";
import {
  InMemoryEmailSuppressionRepository,
  PostgresEmailSuppressionRepository,
} from "@/adapters/notifications/email-suppression.repository.ts";
import { InMemoryEmailSender } from "@/adapters/notifications/in-memory-email-sender.ts";
import {
  parseResendWebhookPayload,
  verifyResendWebhookSignature,
  type SvixHeaders,
} from "@/adapters/notifications/resend-webhook.ts";
import { activityEmail, type ActivityFact } from "@/application/notifications/activity-email.ts";
import {
  createActivityCommands,
  type ActivityCommands as BaseActivityCommands,
} from "@/application/notifications/activity-commands.ts";
import {
  CompetitionEntryActivity,
  createCompetitionEntryCommands,
  type CompetitionEntryCommands,
} from "@/application/notifications/competition-entry-activity.ts";
import {
  createScheduleChangeCommands,
  ScheduleChangeActivity,
  type ScheduleChangeCommands,
} from "@/application/notifications/schedule-change-activity.ts";
import { SelectionActivityProjector } from "@/application/notifications/selection-activity.ts";
import type { CompetitionsModule } from "./competitions.module.ts";
import type { OrganizationsModule } from "./organizations.module.ts";
import type { SchedulingModule } from "./scheduling.module.ts";
import type { TeamsModule } from "./teams.module.ts";

export interface NotificationsModule {
  readonly activities: ActivityEntryRepository & RecordedActivityReader;
  readonly recordActivity: RecordActivityUseCase;
  readonly listActivities: ListActivitiesUseCase;
  readonly email: EmailChannel;
  /**
   * Writers for compositions that run inside a command's transaction. An invalid
   * activity is a defect of the composition, so it throws and rolls the command back.
   */
  readonly writer: ActivityWriter;
}

export interface ActivityWriter {
  /**
   * Records the fact in the feed and queues its email in the same transaction. `false` when
   * the fact was already recorded: nothing changes and no email is queued again.
   */
  record(input: ActivityFact): Promise<boolean>;
  close(input: CloseActivityInput): Promise<void>;
  closeByResource(input: CloseResourceActivityCommand): Promise<void>;
}

export type ResendWebhookReceipt =
  | { readonly kind: "unconfigured" }
  | { readonly kind: "invalid_signature" }
  | { readonly kind: "invalid_payload" }
  | { readonly kind: "accepted"; readonly processed: boolean; readonly suppressedCount: number };

/** Email channel (ADR-0008, ADR-0031): queued by commands, sent by the dispatch runner. */
export interface EmailChannel {
  readonly outbox: EmailOutboxRepository;
  readonly suppressions: EmailSuppressionRepository;
  /** Resolved provider adapter (`null` when unconfigured in production). */
  readonly sender: EmailSenderPort | null;
  /** `null` without a provider: queued email stays pending until one is configured. */
  readonly dispatch: DispatchEmailsUseCase | null;
  readonly getPreferences: GetEmailPreferencesUseCase;
  readonly savePreferences: SaveEmailPreferencesUseCase;
  readonly unsubscribe: UnsubscribeEmailUseCase;
  readonly receiveResendWebhook: (input: {
    readonly rawBody: string;
    readonly headers: SvixHeaders;
  }) => Promise<ResendWebhookReceipt>;
}

/** Where email comes from and where its links lead. */
export interface EmailSettings {
  /**
   * Provider adapter. `"memory"` keeps every email in the process (local and tests);
   * `null` means no provider is configured, so nothing is sent or settled.
   */
  readonly sender: EmailSenderPort | "memory" | null;
  /** Web origin of calls to action and the unsubscribe page, such as `https://futrob.com`. */
  readonly webBaseUrl: string;
  /** Svix signing secret for Resend webhooks (`RESEND_WEBHOOK_SECRET`). */
  readonly webhookSecret?: string;
}

/** Local and test default: every email stays in memory, links point at the local web. */
export const LOCAL_EMAIL_SETTINGS: EmailSettings = {
  sender: "memory",
  webBaseUrl: "http://localhost:3000",
};

export interface EmailSources {
  readonly memberships: MembershipRepository;
  readonly rosters: CompetitionRosterMembershipRepository;
  readonly profiles: PlayerProfileBatchReader;
  readonly contacts: EmailContactsPort;
  readonly entitlements: ResolveOrganizationEntitlementsUseCase;
  /** Who of an organization's members reads its feed, decided in one batch (#403). */
  readonly audienceAccess: OrganizationAudienceAccess;
}

export function createNotificationsModule(input: {
  readonly pool: Pool | undefined;
  readonly clock: ClockPort;
  readonly ids: IdGeneratorPort;
  readonly email: EmailSettings;
  readonly sources: EmailSources;
}): NotificationsModule {
  const activities = input.pool
    ? new PostgresActivityEntryRepository(input.pool)
    : new InMemoryActivityEntryRepository();
  const outbox = input.pool
    ? new PostgresEmailOutboxRepository(input.pool)
    : new InMemoryEmailOutboxRepository();
  const preferences = input.pool
    ? new PostgresEmailPreferencesRepository(input.pool)
    : new InMemoryEmailPreferencesRepository();
  const suppressions = input.pool
    ? new PostgresEmailSuppressionRepository(input.pool)
    : new InMemoryEmailSuppressionRepository();
  const enqueueEmails = new EnqueueEmailsUseCase({
    outbox,
    recipients: new ActivityAudienceEmailRecipients(input.sources),
    clock: input.clock,
    ids: input.ids,
  });
  const webBaseUrl = input.email.webBaseUrl.replace(/\/+$/, "");
  const sender = input.email.sender === "memory" ? new InMemoryEmailSender() : input.email.sender;
  const preferenceDeps = { preferences, clock: input.clock, ids: input.ids };
  const recordWebhookEvent = new RecordEmailWebhookEventUseCase({
    suppressions,
    clock: input.clock,
  });
  const webhookSecret = input.email.webhookSecret;
  const email: EmailChannel = {
    outbox,
    suppressions,
    sender,
    dispatch:
      sender &&
      new DispatchEmailsUseCase({
        outbox,
        sender,
        contacts: input.sources.contacts,
        preferences,
        suppressions,
        channelAccess: new BillingEmailChannelAccess(input.sources.entitlements),
        links: {
          webBaseUrl,
          unsubscribeUrl: (token) =>
            `${webBaseUrl}/email/unsubscribe?token=${encodeURIComponent(token)}`,
          oneClickUnsubscribeUrl: (token) =>
            `${webBaseUrl}/api/v1/public/email/unsubscribe?token=${encodeURIComponent(token)}`,
        },
        clock: input.clock,
        ids: input.ids,
      }),
    getPreferences: new GetEmailPreferencesUseCase(preferenceDeps),
    savePreferences: new SaveEmailPreferencesUseCase(preferenceDeps),
    unsubscribe: new UnsubscribeEmailUseCase(preferenceDeps),
    async receiveResendWebhook({ rawBody, headers }) {
      if (!webhookSecret) return { kind: "unconfigured" };
      if (
        !headers.id ||
        !verifyResendWebhookSignature({
          rawBody,
          headers,
          secret: webhookSecret,
          now: input.clock.now(),
        })
      ) {
        return { kind: "invalid_signature" };
      }
      const event = parseResendWebhookPayload(rawBody, headers.id);
      if (!event) return { kind: "invalid_payload" };
      const outcome = await recordWebhookEvent.execute({
        eventId: event.eventId,
        provider: "resend",
        eventType: event.eventType,
        recipients: event.recipients,
        bounceType: event.bounceType,
        providerMessageId: event.providerMessageId,
      });
      return { kind: "accepted", ...outcome };
    },
  };
  const recordActivity = new RecordActivityUseCase({
    activities,
    clock: input.clock,
    ids: input.ids,
  });
  const closeActivity = new CloseActivityUseCase({ activities, clock: input.clock });
  return {
    activities,
    recordActivity,
    listActivities: new ListActivitiesUseCase({ activities, clock: input.clock }),
    email,
    writer: {
      async record(activity) {
        const recorded = await recordActivity.record(activity);
        if (!recorded.isOk()) throw recorded.error;
        // A fact recorded before queued its email in that same transaction.
        if (recorded.value.created === 0) return false;
        const queued = activityEmail(activity);
        if (queued) await enqueueEmails.execute(queued);
        return true;
      },
      async close(activity) {
        await closeActivity.execute(activity);
      },
      async closeByResource(command) {
        await activities.closeByResource(command);
      },
    },
  };
}

/** Every command of another context that writes activity in its own transaction. */
export type ActivityCommands = BaseActivityCommands &
  CompetitionEntryCommands &
  ScheduleChangeCommands;

export interface ActivityFeed {
  readonly notifications: NotificationsModule;
  readonly selection: SelectionActivityProjector;
  /** Entries recorded by the flows that create them outside a single command. */
  readonly entries: CompetitionEntryActivity;
  readonly commands: ActivityCommands;
}

export type ActivityEmailSources = Pick<
  EmailSources,
  "memberships" | "contacts" | "entitlements" | "audienceAccess"
>;

/** Picks the email sources the activity feed needs from the composed modules. */
export function activityEmailSources(modules: {
  readonly organizations: OrganizationsModule;
  readonly competitions: CompetitionsModule;
  readonly teams: TeamsModule;
  readonly identity: { readonly contacts: EmailContactsPort };
  readonly billing: {
    readonly useCases: {
      readonly resolveOrganizationEntitlements: ResolveOrganizationEntitlementsUseCase;
    };
  };
}): ActivityEmailSources {
  const repositories = modules.organizations.repositories;
  return {
    memberships: repositories.memberships,
    contacts: modules.identity.contacts,
    entitlements: modules.billing.useCases.resolveOrganizationEntitlements,
    audienceAccess: new OrganizationAudienceAccessAdapter({
      organizations: repositories.organizations,
      competitions: modules.competitions.repository,
      competitionMemberships: modules.competitions.membershipRepository,
      rosters: modules.teams.repositories.rosterActors,
      grants: repositories.grants,
      platformRoles: repositories.platformRoles,
    }),
  };
}

/**
 * The notifications module plus every composition that writes activity: the projector of
 * selection commands and the commands of other contexts wrapped with their activity.
 */
export function createActivityFeed(input: {
  readonly pool: Pool | undefined;
  readonly clock: ClockPort;
  readonly ids: IdGeneratorPort;
  readonly email?: EmailSettings;
  readonly sources: ActivityEmailSources;
  readonly transaction: TransactionPort;
  readonly authorization: AuthorizationPort;
  readonly encounterReader: EncounterIdentityReaderPort;
  readonly competitions: CompetitionsModule;
  readonly teams: TeamsModule;
  readonly scheduling: SchedulingModule;
}): ActivityFeed {
  const notifications = createNotificationsModule({
    ...input,
    email: input.email ?? LOCAL_EMAIL_SETTINGS,
    sources: {
      ...input.sources,
      rosters: input.teams.repositories.rosters,
      profiles: input.teams.repositories.profiles,
    },
  });
  const readers = {
    competitions: input.competitions.repository,
    teams: input.teams.repositories.teams,
  };
  const entries = new CompetitionEntryActivity({ writer: notifications.writer, readers });
  const scheduleChanges = new ScheduleChangeActivity({
    writer: notifications.writer,
    readers,
    encounters: input.scheduling.encounters,
    rules: input.scheduling.rescheduleRules,
  });
  const { competitions, scheduling } = input;
  return {
    notifications,
    entries,
    selection: new SelectionActivityProjector({
      writer: notifications.writer,
      encounterReader: input.encounterReader,
      readers,
    }),
    commands: {
      ...createCompetitionEntryCommands({
        transaction: input.transaction,
        activity: entries,
        authorization: input.authorization,
        entries: competitions.entryRepository,
        rosterMutations: input.teams.rosterMutations,
        register: competitions.registerTeamEntry,
        approve: competitions.approveTeamEntry,
        reject: competitions.rejectTeamEntry,
        remove: competitions.removeParticipant,
        rosters: input.teams.repositories.rosters,
        rosterStates: input.teams.repositories.rosterStates,
        rosterInvitations: input.teams.repositories.rosterInvitations,
        clock: { now: () => new Date() },
      }),
      ...createScheduleChangeCommands({
        transaction: input.transaction,
        activity: scheduleChanges,
        requests: scheduling.scheduleChangeRequests,
        create: scheduling.createScheduleChangeRequest,
        accept: scheduling.acceptScheduleChangeProposal,
        reject: scheduling.rejectScheduleChangeProposal,
        counter: scheduling.counterScheduleChangeProposal,
        resolve: scheduling.resolveScheduleChangeRequest,
        expire: scheduling.expireScheduleChangeProposal,
      }),
      ...createActivityCommands({
        writer: notifications.writer,
        transaction: input.transaction,
        readers,
        competitions: input.competitions,
        teams: input.teams,
        invitations: input.teams.repositories.rosterInvitations,
        invitationTokens: input.teams.repositories.rosterInvitationTokens,
      }),
    },
  };
}
