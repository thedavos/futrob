import type { InfiniteData, QueryKey } from "@tanstack/react-query";
import {
  getMyMatchesQuerySchema,
  getMyStatisticsQuerySchema,
  organizationEntitlementsSchema,
  organizationPlanKeySchema,
  playerMatchContributionSchema,
  playerPersonalStatsSchema,
  type GetMyMatchesResponse,
  type GetMyStatisticsResponse,
  type OrganizationPlan,
} from "@futrob/api-contracts";
import { z } from "zod";
import { queryKeys } from "../query-keys.ts";

/** Bump when the stored record envelope changes: records of any other format are dropped. */
export const PERSISTED_QUERY_FORMAT = 1;

/** No stored answer outlives this, whatever its policy says, and every one is revalidated. */
export const PERSISTED_QUERY_MAX_AGE_CAP_MS = 24 * 60 * 60_000;

/**
 * Key segments of reads that never reach IndexedDB: permissions, disputes, proposals, audit,
 * sessions and credentials. A key holding any of them is refused before any policy runs.
 */
export const NEVER_PERSISTED_KEY_SEGMENTS: ReadonlySet<string> = new Set([
  "authorization",
  "effective-access",
  "member-grants",
  "disputes",
  "official-selection",
  "operator-selection",
  "provider-sync",
  "schedule-change-requests",
  "audit",
  "identity",
  "sessions",
  "account-deletion",
  "payments",
  "plan-requests",
  "entry-invitations",
  "entry-invitation",
  "public-entry-invitation-link",
  "my-entry-invitations",
]);

/** The first page of the player's official matches, as the infinite query holds it. */
export type FirstMatchesPage = InfiniteData<GetMyMatchesResponse, string | undefined>;

/** Everything a policy may store, and so everything a restore may put back in the cache. */
export type PersistedAnswer =
  | readonly OrganizationPlan[]
  | GetMyStatisticsResponse
  | FirstMatchesPage;

/** The key belongs to the policy; `actorId` is the actor it names, `null` when it names none. */
export type PersistedKeyMatch = { readonly actorId: string | null };

/**
 * One query allowed to persist. `answer` both projects a cached answer onto the listed fields
 * before it is stored and checks a stored one before it is restored; it fails for answers that
 * must not persist (a refusal, an empty read, a later page).
 */
export type PersistedQueryPolicy = {
  /** Stable id, stored with each record together with `version`. */
  readonly id: string;
  /** Bump when `answer` changes, so older records are dropped instead of restored. */
  readonly version: number;
  /** Finite: a stored answer is dropped this long after the server sent it. */
  readonly maxAgeMs: number;
  readonly matches: (queryKey: QueryKey) => PersistedKeyMatch | null;
  readonly answer: z.ZodType<PersistedAnswer>;
};

export function isNeverPersistedKey(queryKey: QueryKey): boolean {
  return queryKey.some((segment) => NEVER_PERSISTED_KEY_SEGMENTS.has(String(segment)));
}

export function policyVersionTag(policy: PersistedQueryPolicy): string {
  return `${policy.id}@${policy.version}`;
}

const statisticsKey = <Segment extends "summary" | "matches">(segment: Segment) =>
  z.tuple([
    z.literal("statistics"),
    z.literal("me"),
    z.literal(segment),
    segment === "summary" ? getMyStatisticsQuerySchema : getMyMatchesQuerySchema,
    z.string().min(1),
  ]);
const statisticsSummaryKey = statisticsKey("summary");
const statisticsMatchesKey = statisticsKey("matches");

// Field allowlists: each schema lists the fields that may be stored, and anything else the
// server adds is stripped. `satisfies` fails the build when the contract adds a required
// field, so a new field is a decision, never a silent addition to IndexedDB.

const storedPlan = z.object({
  key: organizationPlanKeySchema,
  version: z.number().int().positive(),
  entitlements: organizationEntitlementsSchema,
}) satisfies z.ZodType<OrganizationPlan>;

const storedStatistics = z.object({
  statistics: playerPersonalStatsSchema
    .pick({
      playerProfileId: true,
      matchesPlayed: true,
      minutes: true,
      totals: true,
      averages: true,
      per90: true,
      partial: true,
      sourceRevisionMax: true,
      updatedAt: true,
    })
    .nullable(),
}) satisfies z.ZodType<GetMyStatisticsResponse>;

const storedMatchesPage = z.object({
  matches: z.array(
    playerMatchContributionSchema.pick({
      id: true,
      officialResultId: true,
      revision: true,
      encounterId: true,
      competitionId: true,
      organizationId: true,
      officialSlot: true,
      teamId: true,
      correlationStatus: true,
      externalPlayerId: true,
      displayName: true,
      externalClubId: true,
      platform: true,
      gameEdition: true,
      position: true,
      minutesPlayed: true,
      goals: true,
      assists: true,
      shots: true,
      passAttempts: true,
      passesMade: true,
      tackleAttempts: true,
      tacklesMade: true,
      saves: true,
      yellowCards: true,
      redCards: true,
      isMvp: true,
      rating: true,
    }),
  ),
  nextCursor: z.string().nullable(),
}) satisfies z.ZodType<GetMyMatchesResponse>;

/**
 * Only the first page persists; a later one depends on a cursor the server may have retired.
 * The cache's infinite data (any number of pages) narrows to that page; so does a stored one.
 */
const storedFirstMatchesPage = z
  .object({
    pages: z.tuple([storedMatchesPage], z.unknown()),
    pageParams: z.tuple([z.undefined()], z.unknown()),
  })
  .transform(({ pages: [first] }): FirstMatchesPage => ({
    pages: [first],
    pageParams: [undefined],
  }))
  .refine((first) => first.pages[0].matches.length > 0);

const HOUR_MS = 60 * 60_000;

/**
 * Pilot allowlist (#411): a public, versioned catalog and the signed-in player's official
 * statistics. Official numbers can still change (a result is voided or corrected), so each
 * restored answer is marked invalid and read again from the server once a screen mounts it.
 * Closed tournaments and shell metadata wait until their scope (organization, competition,
 * revocation) is validated.
 */
export const PERSISTED_QUERY_POLICIES: readonly PersistedQueryPolicy[] = [
  {
    id: "billing.public-plans",
    version: 1,
    maxAgeMs: 24 * HOUR_MS,
    matches: (queryKey) => {
      const expected = queryKeys.billing.publicPlans();
      return queryKey.length === expected.length &&
        expected.every((segment, index) => queryKey[index] === segment)
        ? { actorId: null }
        : null;
    },
    answer: z.array(storedPlan).min(1),
  },
  {
    id: "statistics.me.summary",
    version: 1,
    maxAgeMs: 6 * HOUR_MS,
    matches: (queryKey) => {
      const key = statisticsSummaryKey.safeParse(queryKey);
      return key.success ? { actorId: key.data[4] } : null;
    },
    // A player without official statistics yet has nothing worth restoring.
    answer: storedStatistics.refine((summary) => summary.statistics !== null),
  },
  {
    id: "statistics.me.matches.first-page",
    version: 1,
    maxAgeMs: 6 * HOUR_MS,
    matches: (queryKey) => {
      const key = statisticsMatchesKey.safeParse(queryKey);
      return key.success ? { actorId: key.data[4] } : null;
    },
    answer: storedFirstMatchesPage,
  },
];

/** The policy that owns `queryKey`, never one for a key holding a forbidden segment. */
export function persistedQueryPolicyFor(
  queryKey: QueryKey,
  policies: readonly PersistedQueryPolicy[] = PERSISTED_QUERY_POLICIES,
): { readonly policy: PersistedQueryPolicy; readonly match: PersistedKeyMatch } | null {
  if (isNeverPersistedKey(queryKey)) return null;
  for (const policy of policies) {
    const match = policy.matches(queryKey);
    if (match) return { policy, match };
  }
  return null;
}
