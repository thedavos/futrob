import type { ActivityEntryDto } from "@futrob/api-contracts";

export const ACTIVITY_STORY_NOW = new Date("2026-10-07T12:00:00.000Z");

function activity(overrides: Partial<ActivityEntryDto> & Pick<ActivityEntryDto, "id">) {
  return {
    organizationId: "org-1",
    competitionId: "cmp-1",
    audience: "organization",
    kind: "match_dispute",
    status: "open",
    requiresAction: true,
    resourceType: "encounter",
    resourceId: "enc-1",
    subject: {
      competitionName: "Liga Nocturna",
      encounterLabel: "Nova FC vs Atlas",
      teamName: null,
      outcome: null,
    },
    openedAt: "2026-10-07T10:00:00.000Z",
    closedAt: null,
    expiresAt: null,
    lastEventAt: "2026-10-07T10:00:00.000Z",
    ...overrides,
  } satisfies ActivityEntryDto;
}

/** One row of every kind the organization sees, newest first. */
export const organizationActivityFixture: readonly ActivityEntryDto[] = [
  activity({
    id: "published",
    competitionId: "cmp-2",
    kind: "competition_published",
    status: "closed",
    requiresAction: false,
    resourceType: "competition",
    resourceId: "cmp-2",
    subject: {
      competitionName: "Copa Primavera",
      encounterLabel: null,
      teamName: null,
      outcome: null,
    },
    openedAt: "2026-10-07T11:40:00.000Z",
    closedAt: "2026-10-07T11:40:00.000Z",
    lastEventAt: "2026-10-07T11:40:00.000Z",
  }),
  activity({
    id: "decision",
    kind: "organizer_decision",
    status: "closed",
    requiresAction: false,
    resourceType: "competition",
    resourceId: "cmp-1",
    subject: {
      competitionName: "Liga Nocturna",
      encounterLabel: null,
      teamName: "Atlas",
      outcome: "entry_approved",
    },
    openedAt: "2026-10-07T11:10:00.000Z",
    closedAt: "2026-10-07T11:10:00.000Z",
    lastEventAt: "2026-10-07T11:10:00.000Z",
  }),
  activity({
    id: "entry",
    kind: "competition_entry",
    resourceType: "competition",
    resourceId: "cmp-1",
    subject: {
      competitionName: "Liga Nocturna",
      encounterLabel: null,
      teamName: "Atlas",
      outcome: null,
    },
    openedAt: "2026-10-07T10:50:00.000Z",
    lastEventAt: "2026-10-07T10:50:00.000Z",
  }),
  activity({
    id: "reschedule",
    kind: "schedule_change",
    openedAt: "2026-10-07T10:20:00.000Z",
    lastEventAt: "2026-10-07T10:20:00.000Z",
  }),
  activity({ id: "dispute" }),
  activity({
    id: "selection",
    kind: "selection_confirmation",
    requiresAction: false,
    subject: {
      competitionName: "Liga Nocturna",
      encounterLabel: "Titans vs Orion",
      teamName: "Orion",
      outcome: null,
    },
    expiresAt: "2026-10-08T09:00:00.000Z",
    openedAt: "2026-10-07T09:00:00.000Z",
    lastEventAt: "2026-10-07T09:00:00.000Z",
  }),
  activity({
    id: "invitation",
    kind: "roster_invitation",
    requiresAction: false,
    resourceType: "roster_invitation",
    resourceId: "inv-1",
    subject: {
      competitionName: "Liga Nocturna",
      encounterLabel: null,
      teamName: "Nova FC",
      outcome: null,
    },
    expiresAt: "2026-10-10T09:00:00.000Z",
    openedAt: "2026-10-06T18:00:00.000Z",
    lastEventAt: "2026-10-06T18:00:00.000Z",
  }),
  activity({
    id: "resolved",
    status: "closed",
    subject: {
      competitionName: "Liga Nocturna",
      encounterLabel: "Halcones vs Cuervos",
      teamName: null,
      outcome: null,
    },
    openedAt: "2026-10-05T18:00:00.000Z",
    closedAt: "2026-10-06T08:00:00.000Z",
    lastEventAt: "2026-10-06T08:00:00.000Z",
  }),
];

/** Pending work of a captain and invitee in the personal space. */
export const personalPendingFixture: readonly ActivityEntryDto[] = [
  activity({
    id: "confirm",
    audience: "team",
    kind: "selection_confirmation",
    subject: {
      competitionName: "Liga Nocturna",
      encounterLabel: "Nova FC vs Atlas",
      teamName: "Atlas",
      outcome: null,
    },
    expiresAt: "2026-10-08T09:00:00.000Z",
  }),
  activity({
    id: "reschedule-answer",
    audience: "team",
    kind: "schedule_change",
    subject: {
      competitionName: "Liga Nocturna",
      encounterLabel: "Nova FC vs Atlas",
      teamName: "Atlas",
      outcome: null,
    },
    expiresAt: "2026-10-08T09:00:00.000Z",
  }),
  activity({
    id: "invite",
    audience: "actor",
    kind: "roster_invitation",
    resourceType: "roster_invitation",
    resourceId: "inv-2",
    subject: {
      competitionName: "Copa Primavera",
      encounterLabel: null,
      teamName: "Titans",
      outcome: null,
    },
    openedAt: "2026-10-04T12:00:00.000Z",
    lastEventAt: "2026-10-04T12:00:00.000Z",
  }),
];

export const personalTimelineFixture: readonly ActivityEntryDto[] = [
  ...personalPendingFixture.slice(0, 2),
  activity({
    id: "official",
    audience: "team",
    kind: "official_result",
    requiresAction: false,
    status: "closed",
    closedAt: "2026-10-06T16:00:00.000Z",
    lastEventAt: "2026-10-06T16:00:00.000Z",
    openedAt: "2026-10-06T16:00:00.000Z",
  }),
  ...personalPendingFixture.slice(2),
];

export function manyActivities(count: number): readonly ActivityEntryDto[] {
  return Array.from({ length: count }, (_, index) =>
    activity({
      id: `row-${index}`,
      subject: {
        competitionName: "Liga Nocturna",
        encounterLabel: `Encuentro ${index + 1}`,
        teamName: null,
        outcome: null,
      },
    }),
  );
}
