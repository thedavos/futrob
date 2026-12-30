import { createApp } from "@/app.ts";
import type { CorrelationLogEntry } from "@/context/request-correlation.ts";
import type { AppModules } from "@/di/app-modules.ts";
import { createModules, type CreateModulesInput } from "@/di/create-modules.ts";

export const INTERNAL_JOB_SECRET = "test-internal-secret";

function resolveFetchUrl(input: string | URL | Request): string {
  if (input instanceof URL) return input.href;
  if (input instanceof Request) return input.url;
  return input;
}

export function createFetch(
  handler: (url: string, init?: RequestInit) => Response | Promise<Response>,
): typeof fetch {
  const fetchImpl = async (input: string | URL | Request, init?: RequestInit) =>
    handler(resolveFetchUrl(input), init);
  return fetchImpl satisfies typeof fetch;
}

export function buildApp(fetcher: typeof fetch, correlationLogEntries: CorrelationLogEntry[] = []) {
  return buildAppWithModules(fetcher, correlationLogEntries).app;
}

/** Exposes the modules for fixtures that need a seam HTTP does not offer, such as a plan. */
export function buildAppWithModules(
  fetcher: typeof fetch,
  correlationLogEntries: CorrelationLogEntry[] = [],
  moduleOverrides: Partial<CreateModulesInput> = {},
  /** Replaces wired modules, for failures the composition cannot produce (a store error). */
  wiredModuleOverrides: Partial<AppModules> = {},
) {
  const modules: AppModules = {
    ...createModules({
      fetcher,
      eaClubsBaseUrl: "https://proclubs.ea.com/api/fc",
      pool: undefined,
      ...moduleOverrides,
    }),
    ...wiredModuleOverrides,
  };
  const app = createApp({
    modules,
    checkDbHealth: () => Promise.resolve("skipped"),
    internalJobSecret: INTERNAL_JOB_SECRET,
    correlationLogger: {
      info: (entry) => correlationLogEntries.push(entry),
      error: (entry) => correlationLogEntries.push(entry),
    },
  });
  return { app, modules };
}

export function serviceHeaders(actorId = "actor-test-1") {
  return {
    Authorization: `Bearer ${INTERNAL_JOB_SECRET}`,
    "X-Futrob-Actor-Id": actorId,
    "Content-Type": "application/json",
  } satisfies Record<string, string>;
}

export const stubFetch = createFetch(() => Response.json([]));

export const onboardingCompetition = {
  name: "Copa Inicial",
  gameEdition: "FC 26",
  platform: "playstation",
  region: "south-america",
  timeZone: "America/Lima",
  format: "league",
};

/** Match rules of a plain league, valid for any format with a single stage. */
export const LEAGUE_RULES = {
  regularStage: {
    officialMatchesPerEncounter: 1,
    resolutionMode: "independent_matches",
    winPoints: 3,
    drawPoints: 1,
    lossPoints: 0,
    allowRescheduling: true,
    maxReschedulesPerTeam: 2,
    minimumRescheduleNoticeHours: 12,
    rescheduleProposalExpiryHours: 12,
    rescheduleRequiresOpponentApproval: true,
    rescheduleRequiresOrganizerApproval: false,
  },
  knockoutStage: null,
  maxRosterSize: 16,
};
