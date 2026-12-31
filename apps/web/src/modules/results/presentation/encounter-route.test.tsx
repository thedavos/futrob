// @vitest-environment jsdom

import { matchCenterFixtures as fx } from "@futrob/sdk/testing";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  changeIdentity,
  useForgetIdentityFromOtherTabs,
} from "@/shared/presentation/query/identity-change.ts";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import {
  captainCreation,
  noCreation,
  openScheduleChange,
} from "@/modules/scheduling/presentation/schedule-changes.fixtures.ts";
import {
  responseAccess,
  encounterView,
  m1,
  m2,
  m3,
  readyCandidates as ready,
} from "./encounter-page.fixtures.ts";
import { administrativeApproval, disputeCase, noSelection } from "./official-selection.fixtures.ts";
import type { AdministrativeEntry } from "./administrative-entry.ts";
import { EncounterRoute } from "./encounter-route.tsx";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...props }: { to: string; children?: ReactNode }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

type Sent = { readonly method: string; readonly path: string };
let sent: Sent[];

const ACCESS_BATCH = "/api/v1/authorization/effective-access/batch";
const MATCH_CENTER_PATH = "/api/v1/organizations/org-1/encounters/encounter-1/match-center";
const VIEW_PATH = "/api/v1/organizations/org-1/encounters/encounter-1";
const SCHEDULE_CHANGES_PATH = "/api/v1/encounters/encounter-1/schedule-change-requests";
const CANDIDATES_PATH = "/api/v1/encounters/encounter-1/candidates";
const SYNC_PATH = "/api/v1/encounters/encounter-1/provider-sync";

function serve(
  routes: Record<string, (init?: RequestInit) => Response | Promise<Response>>,
  captain = false,
) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      sent.push({ method: init?.method ?? "GET", path });
      const url = new URL(path, "https://web.test");
      if (url.pathname === ACCESS_BATCH) return fx.accessBatch(init);
      if (url.pathname === "/api/v1/authorization/effective-access") return responseAccess(url);
      const route = routes[path];
      if (route) return route(init);
      if (path === MATCH_CENTER_PATH) {
        const viewRoute = routes[VIEW_PATH];
        if (!viewRoute) return Response.json({ code: "api.not_found" }, { status: 404 });
        const viewRes = await viewRoute(init);
        if (!viewRes.ok) return viewRes;
        const encounter = (await viewRes.json()) as Record<string, unknown>;
        const candidatesRes = routes[CANDIDATES_PATH] ? await routes[CANDIDATES_PATH](init) : null;
        const scheduleRes = routes[SCHEDULE_CHANGES_PATH]
          ? await routes[SCHEDULE_CHANGES_PATH](init)
          : null;
        const syncRes = routes[SYNC_PATH] ? await routes[SYNC_PATH]({ method: "GET" }) : null;
        return Response.json({
          encounter,
          candidates:
            candidatesRes && candidatesRes.ok
              ? { status: "ready", data: await candidatesRes.json() }
              : { status: "forbidden" },
          scheduleChanges:
            scheduleRes && scheduleRes.ok
              ? { status: "ready", data: await scheduleRes.json() }
              : { status: "forbidden" },
          providerSync: syncRes && syncRes.ok ? await syncRes.json() : null,
          access: {
            homeCanPropose: captain,
            awayCanPropose: false,
            canApproveResults: false,
          },
          teamSelections: {
            home: captain ? { status: "ready", data: noSelection() } : { status: "not_applicable" },
            away: { status: "not_applicable" },
          },
          operatorSelection: { status: "not_applicable" },
        });
      }
      return Response.json({ code: "api.not_found" }, { status: 404 });
    }),
  );
}

function ForgetFromOtherTabs({ queryClient }: { readonly queryClient: QueryClient }) {
  useForgetIdentityFromOtherTabs(queryClient);
  return null;
}

const newQueryClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

function renderEncounter(
  locale: Locale = "es",
  competitionId = "competition-1",
  queryClient = newQueryClient(),
  administrativeEntry?: AdministrativeEntry,
) {
  return render(
    <QueryClientProvider client={queryClient}>
      <ForgetFromOtherTabs queryClient={queryClient} />
      <I18nProvider initialLocale={locale}>
        <EncounterRoute
          administrativeEntry={administrativeEntry}
          competitionId={competitionId}
          encounterId="encounter-1"
          organizationId="org-1"
        />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

const slotRow = (name: string) => screen.getByRole("listitem", { name });
const candidateRow = (name: RegExp) =>
  within(screen.getByRole("list", { name: "Partidos EA candidatos" })).getByRole("listitem", {
    name,
  });

beforeEach(() => {
  sent = [];
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("Encounter page", () => {
  it("lands on the official overview from a sanction link to an approved fixture", async () => {
    serve({
      [MATCH_CENTER_PATH]: () =>
        Response.json({
          encounter: encounterView({
            approvedResultId: "result-1",
            score: [
              { homeGoals: 0, awayGoals: 3 },
              { homeGoals: 0, awayGoals: 3 },
            ],
          }),
          candidates: { status: "forbidden" },
          scheduleChanges: { status: "forbidden" },
          providerSync: null,
          access: { homeCanPropose: false, awayCanPropose: false, canApproveResults: true },
          teamSelections: {
            home: { status: "not_applicable" },
            away: { status: "not_applicable" },
          },
          operatorSelection: { status: "ready", data: administrativeApproval() },
        }),
    });
    renderEncounter("es", "competition-1", newQueryClient(), {
      kind: "administrative_defeat",
      winnerTeamId: null,
      loserTeamId: "team-home",
      origin: { type: "sanction", id: "sanction-1" },
    });
    expect(
      (await screen.findByRole("tab", { name: "Resumen" })).getAttribute("aria-selected"),
    ).toBe("true");
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.setup().click(screen.getByRole("tab", { name: /Expediente/ }));
    expect(screen.getByRole("button", { name: "Anular resultado" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(sent.map((request) => request.path)).toEqual([MATCH_CENTER_PATH, ACCESS_BATCH]);
  });

  it("does not reopen a dismissed administrative link when the tab changes", async () => {
    serve({
      [MATCH_CENTER_PATH]: () =>
        Response.json({
          encounter: encounterView(),
          candidates: { status: "forbidden" },
          scheduleChanges: { status: "forbidden" },
          providerSync: null,
          access: { homeCanPropose: false, awayCanPropose: false, canApproveResults: true },
          teamSelections: {
            home: { status: "not_applicable" },
            away: { status: "not_applicable" },
          },
          operatorSelection: {
            status: "ready",
            data: disputeCase(["review_dispute", "record_administrative_result"]),
          },
        }),
    });
    renderEncounter("es", "competition-1", newQueryClient(), {
      kind: "walkover",
      winnerTeamId: "team-home",
      loserTeamId: null,
      origin: null,
    });
    const user = userEvent.setup();
    await screen.findByRole("dialog");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await user.click(screen.getByRole("tab", { name: "Resumen" }));
    await user.click(screen.getByRole("tab", { name: /Expediente/ }));
    expect(screen.getByRole("region", { name: "Revisión de la organización" })).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("previews an aggregate 1–2 from slots 1–0 and 0–2 without sending a selection", async () => {
    const user = userEvent.setup();
    serve(
      {
        [VIEW_PATH]: () => Response.json(encounterView()),
        [CANDIDATES_PATH]: () => Response.json(ready([m1, m2])),
      },
      true,
    );
    renderEncounter();

    await user.click(
      within(
        await screen.findByRole("listitem", { name: /^Cuervos EA contra Maderas EA/ }),
      ).getByRole("button", { name: "Usar en partido 1" }),
    );
    await user.click(
      within(candidateRow(/^Maderas EA contra Cuervos EA/)).getByRole("button", {
        name: "Usar en partido 2",
      }),
    );

    expect(within(slotRow("Partido 1")).getByText("1–0")).toBeTruthy();
    expect(within(slotRow("Partido 2")).getByText("0–2")).toBeTruthy();
    const aggregate = screen.getByRole("group", { name: "Global" });
    expect(within(aggregate).getByText("1–2")).toBeTruthy();
    expect(within(aggregate).getByText("Gana Maderas FC")).toBeTruthy();
    // Composite read replaces the 7 separate initial Match Center requests (#406).
    expect(sent).toEqual([
      { method: "GET", path: MATCH_CENTER_PATH },
      { method: "POST", path: ACCESS_BATCH },
    ]);
  });

  it("names the Team without an EA club; a connected neighbor lists m-1 with time, score and duration", async () => {
    serve({
      [VIEW_PATH]: () => Response.json(encounterView()),
      [CANDIDATES_PATH]: () => Response.json({ status: "clubs_not_connected", sides: ["away"] }),
    });
    const disconnected = renderEncounter();

    expect(await screen.findByText("Maderas FC no tiene un club EA conectado.")).toBeTruthy();
    expect(screen.queryByText("Cuervos FC no tiene un club EA conectado.")).toBeNull();
    expect(screen.queryByRole("list", { name: "Partidos EA candidatos" })).toBeNull();
    disconnected.unmount();

    serve({
      [VIEW_PATH]: () => Response.json(encounterView()),
      [CANDIDATES_PATH]: () => Response.json(ready([m1])),
    });
    renderEncounter();

    const row = within(
      await screen.findByRole("listitem", { name: /^Cuervos EA contra Maderas EA/ }),
    );
    expect(row.getByText("1–0")).toBeTruthy();
    expect(row.getByText("12 min")).toBeTruthy();
    expect(row.getByText("lun, 14 sept, 20:05")).toBeTruthy();
  });

  it("lists candidates from both days and names each searched window, not the gap (#360)", async () => {
    serve({
      [VIEW_PATH]: () => Response.json(encounterView()),
      [CANDIDATES_PATH]: () => Response.json(ready([m1, m2])),
    });
    const spanish = renderEncounter();

    expect(
      await screen.findByRole("listitem", { name: /^Cuervos EA contra Maderas EA/ }),
    ).toBeTruthy();
    expect(candidateRow(/^Maderas EA contra Cuervos EA/)).toBeTruthy();
    expect(
      screen.getByText(
        "Buscados entre lun, 14 sept, 14:00 y mar, 15 sept, 02:00 y entre mié, 16 sept, 14:30 y jue, 17 sept, 02:30",
      ),
    ).toBeTruthy();
    spanish.unmount();

    renderEncounter("en");

    expect(
      await screen.findByText(
        /^Searched between Mon, Sep 14, 02:00\sPM and Tue, Sep 15, 02:00\sAM and between Wed, Sep 16, 02:30\sPM and Thu, Sep 17, 02:30\sAM$/,
      ),
    ).toBeTruthy();
  });

  it("swaps a slot's candidate locally and forgets it when the screen reopens", async () => {
    const user = userEvent.setup();
    serve(
      {
        [VIEW_PATH]: () =>
          Response.json(
            encounterView({
              officialMatchCount: 1,
              officialMatches: [{ officialSlot: 1, scheduledStartAt: "2026-09-15T01:00:00.000Z" }],
            }),
          ),
        [CANDIDATES_PATH]: () => Response.json(ready([m1, m3])),
      },
      true,
    );
    const first = renderEncounter("en");

    const useIn = async (row: RegExp) =>
      user.click(
        within(await screen.findByRole("listitem", { name: row })).getByRole("button", {
          name: "Use in match 1",
        }),
      );
    await useIn(/^Cuervos EA against Maderas EA, Mon, Sep 14, 08:05 PM/);
    expect(within(screen.getByRole("group", { name: "Result" })).getByText("1–0")).toBeTruthy();
    await useIn(/^Cuervos EA against Maderas EA, Mon, Sep 14, 08:50 PM/);
    const result = within(screen.getByRole("group", { name: "Result" }));
    expect(result.getByText("3–3")).toBeTruthy();
    expect(result.getByText("Draw")).toBeTruthy();
    first.unmount();

    renderEncounter("en");
    const reopened = within(await screen.findByRole("listitem", { name: "Match 1" }));
    expect(reopened.getByText("No EA match assigned")).toBeTruthy();
    expect(sent.every((request) => request.method === "GET" || request.path === ACCESS_BATCH)).toBe(
      true,
    );
  });

  it("treats an Encounter from another competition as not found; its own competition shows both Teams", async () => {
    serve({
      [VIEW_PATH]: () => Response.json(encounterView()),
      [CANDIDATES_PATH]: () => Response.json(ready([])),
    });
    const elsewhere = renderEncounter("es", "competition-other");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Enfrentamiento no disponible" }),
    ).toBeTruthy();
    expect(sent.map((request) => request.path)).toEqual([MATCH_CENTER_PATH]);
    elsewhere.unmount();

    renderEncounter();
    expect(
      await screen.findByRole("heading", { level: 1, name: "Cuervos FC vs Maderas FC" }),
    ).toBeTruthy();
    expect(await screen.findByText("Sin partidos EA todavía")).toBeTruthy();
  });

  it("separates a hidden Encounter from restricted candidates", async () => {
    serve({
      [CANDIDATES_PATH]: () => Response.json(ready([m1])),
    });
    const hidden = renderEncounter();
    expect(
      await screen.findByRole("heading", { level: 1, name: "Enfrentamiento no disponible" }),
    ).toBeTruthy();
    hidden.unmount();

    serve({
      [VIEW_PATH]: () => Response.json(encounterView()),
      [CANDIDATES_PATH]: () => Response.json({ code: "authorization.forbidden" }, { status: 403 }),
    });
    renderEncounter();
    expect(await screen.findByRole("heading", { name: "Estado del partido" })).toBeTruthy();
    expect(screen.queryByRole("tablist")).toBeNull();
    const ea = screen.getByRole("button", { name: /Partidos EA.*Acceso restringido/ });
    const user = userEvent.setup();
    await user.click(ea);
    expect(screen.getByText(/Solo los equipos del enfrentamiento/)).toBeTruthy();
    await user.click(ea);
    expect(screen.queryByText(/Solo los equipos del enfrentamiento/)).toBeNull();
    await user.click(screen.getByRole("button", { name: /Reprogramación.*Acceso restringido/ }));
    expect(screen.getByText("No tienes acceso al historial de reprogramaciones.")).toBeTruthy();
    expect(
      screen.getByRole("heading", { level: 1, name: "Cuervos FC vs Maderas FC" }),
    ).toBeTruthy();
  });

  it("distinguishes the active slot time from an unapproved proposal for a reader", async () => {
    const change = openScheduleChange({
      scope: { type: "official_match", officialSlot: 2 },
      allowedActions: [],
    });
    serve({
      [VIEW_PATH]: () => Response.json(encounterView()),
      [SCHEDULE_CHANGES_PATH]: () => Response.json({ requests: [change], creation: noCreation }),
    });
    renderEncounter();
    const trigger = await screen.findByRole("button", {
      name: /Reprogramación.*1 cambio pendiente/,
    });
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Horario actual")).toBeTruthy();
    expect(screen.getByText("Propuesta")).toBeTruthy();
    expect(screen.getByText(/El horario actual se mantiene/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Solicitar reprogramación" })).toBeNull();
    await userEvent.setup().click(trigger);
    expect(screen.queryByText("Propuesta")).toBeNull();
  });

  it.each(["aggregate_score", "independent_matches"] as const)(
    "shows the approved %s and keeps each slot visible",
    async (resolutionMode) => {
      serve({
        [VIEW_PATH]: () =>
          Response.json(
            encounterView({
              resolutionMode,
              approvedResultId: "result-1",
              score: [
                { homeGoals: 2, awayGoals: 0 },
                { homeGoals: 1, awayGoals: 1 },
              ],
            }),
          ),
      });
      renderEncounter();
      expect(await screen.findByText("Resultado aprobado")).toBeTruthy();
      expect(screen.getAllByText("2–0").length).toBeGreaterThan(0);
      expect(screen.getAllByText("1–1").length).toBeGreaterThan(0);
      expect(Boolean(screen.queryByText("3–1"))).toBe(resolutionMode === "aggregate_score");
      expect(screen.queryByText("Hora de inicio")).toBeNull();
    },
  );

  it("shows a retryable error instead of forbidden when candidates return unavailable (#406)", async () => {
    serve({
      [MATCH_CENTER_PATH]: () =>
        Response.json({
          encounter: encounterView(),
          candidates: { status: "unavailable" },
          scheduleChanges: {
            status: "ready",
            data: { requests: [], creation: { blockedReason: null, teams: [], scopes: [] } },
          },
          providerSync: null,
          access: { homeCanPropose: false, awayCanPropose: false, canApproveResults: false },
          teamSelections: {
            home: { status: "not_applicable" },
            away: { status: "not_applicable" },
          },
          operatorSelection: { status: "not_applicable" },
        }),
    });
    renderEncounter();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Cuervos FC vs Maderas FC" }),
    ).toBeTruthy();
    expect(screen.queryByText("Candidatos restringidos")).toBeNull();
    expect(await screen.findByRole("button", { name: "Reintentar" })).toBeTruthy();
  });

  it("drops cached candidates once a later read is refused", async () => {
    const user = userEvent.setup();
    const queryClient = newQueryClient();
    serve({
      [VIEW_PATH]: () => Response.json(encounterView()),
      [CANDIDATES_PATH]: () => Response.json(ready([m1])),
    });
    renderEncounter("es", "competition-1", queryClient);
    expect(
      await screen.findByRole("listitem", { name: /^Cuervos EA contra Maderas EA/ }),
    ).toBeTruthy();

    serve({
      [VIEW_PATH]: () => Response.json(encounterView()),
      [CANDIDATES_PATH]: () =>
        Response.json({ code: "results.encounter_not_found" }, { status: 404 }),
    });
    await user.click(screen.getByRole("button", { name: "Actualizar candidatos" }));

    expect(
      await screen.findByRole("button", { name: /Partidos EA.*Acceso restringido/ }),
    ).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Partidos EA candidatos" })).toBeNull();
    expect(screen.queryByText("Cuervos EA")).toBeNull();
  });

  it("withholds prior detail during a fresh visit and drops it on a refusal", async () => {
    const client = newQueryClient();
    serve(
      {
        [VIEW_PATH]: () => Response.json(encounterView()),
        [CANDIDATES_PATH]: () => Response.json(ready([m1])),
      },
      true,
    );
    const first = renderEncounter("es", "competition-1", client);
    await screen.findByRole("button", { name: "Proponer selección" });
    first.unmount();
    let answer!: (response: Response) => void;
    const request = new Promise<Response>((resolve) => {
      answer = resolve;
    });
    serve({ [MATCH_CENTER_PATH]: () => request });
    renderEncounter("es", "competition-1", client);
    expect(screen.queryByRole("list", { name: "Partidos EA candidatos" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Proponer selección" })).toBeNull();
    answer(Response.json({ code: "authorization.forbidden" }, { status: 403 }));
    expect(await screen.findByText("Sin acceso a este enfrentamiento")).toBeTruthy();
    expect(screen.queryByText(/Cuervos FC/)).toBeNull();
  });

  it("hides candidates as soon as another tab signs in, before any new read answers", async () => {
    serve({
      [VIEW_PATH]: () => Response.json(encounterView()),
      [CANDIDATES_PATH]: () => Response.json(ready([m1])),
    });
    renderEncounter();
    expect(
      await screen.findByRole("listitem", { name: /^Cuervos EA contra Maderas EA/ }),
    ).toBeTruthy();

    serve({
      [VIEW_PATH]: () => new Promise<Response>(() => undefined),
      [CANDIDATES_PATH]: () => new Promise<Response>(() => undefined),
    });
    const before = sent.length;
    await changeIdentity(newQueryClient(), async () => undefined);

    await waitFor(() =>
      expect(screen.queryByRole("list", { name: "Partidos EA candidatos" })).toBeNull(),
    );
    expect(screen.queryByText(/Partido EA m-1/)).toBeNull();
    expect(
      sent
        .slice(before)
        .map((request) => `${request.method} ${request.path}`)
        .sort(),
    ).toEqual([`GET ${MATCH_CENTER_PATH}`]);
  });

  it("syncs with EA on request and lists the new match once the sync finishes, without a reload", async () => {
    let requested = false;
    let finished = false;
    serve({
      [VIEW_PATH]: () => Response.json(encounterView()),
      [CANDIDATES_PATH]: () => Response.json(ready(finished ? [m1] : [])),
      [SYNC_PATH]: (init) => {
        const syncing = {
          state: "syncing",
          lastCompletedAt: null,
          nextRetryAt: null,
          lastErrorCode: null,
        };
        if (init?.method === "POST") {
          requested = true;
          return Response.json({
            sync: syncing,
            jobs: [{ id: "job-1", requestId: "r-1" }],
            quotaExhausted: null,
          });
        }
        if (finished) {
          return Response.json({
            state: "succeeded",
            lastCompletedAt: "2026-09-15T02:00:00.000Z",
            cooldownUntil: null,
          });
        }
        return Response.json(requested ? syncing : { state: "idle" });
      },
    });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderEncounter();

    await user.click(await screen.findByRole("button", { name: "Sincronizar con EA" }));
    expect(await screen.findByRole("button", { name: "Sincronizando con EA" })).toBeDisabled();
    expect(screen.getByText("Sin partidos EA todavía")).toBeTruthy();

    finished = true;
    await act(() => vi.advanceTimersByTimeAsync(3_000));

    expect(
      await screen.findByRole("listitem", { name: /^Cuervos EA contra Maderas EA/ }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sincronizar con EA" })).toBeEnabled();
    expect(
      sent.filter((request) => request.method === "POST" && request.path !== ACCESS_BATCH),
    ).toEqual([{ method: "POST", path: SYNC_PATH }]);
  });

  it("keeps following a sync accepted while an older status read was still on its way", async () => {
    let releaseStaleRead = () => {};
    const staleRead = new Promise<void>((resolve) => {
      releaseStaleRead = resolve;
    });
    let syncStarted = false;
    let reads = 0;
    let finished = false;
    const syncing = {
      state: "syncing",
      lastCompletedAt: null,
      nextRetryAt: null,
      lastErrorCode: null,
    };
    serve({
      [VIEW_PATH]: () => Response.json(encounterView()),
      [CANDIDATES_PATH]: () => Response.json(ready(finished ? [m1] : [])),
      [SYNC_PATH]: async (init) => {
        if (init?.method === "POST") {
          syncStarted = true;
          return Response.json({
            sync: syncing,
            jobs: [{ id: "job-1", requestId: "r-1" }],
            quotaExhausted: null,
          });
        }
        if (!syncStarted) {
          return Response.json({ state: "idle" });
        }
        reads += 1;
        if (reads === 1) {
          await staleRead;
          return Response.json({ state: "idle" });
        }
        return Response.json(
          finished
            ? {
                state: "succeeded",
                lastCompletedAt: "2026-09-15T02:00:00.000Z",
                cooldownUntil: null,
              }
            : syncing,
        );
      },
    });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderEncounter();

    await user.click(await screen.findByRole("button", { name: "Sincronizar con EA" }));
    expect(await screen.findByRole("button", { name: "Sincronizando con EA" })).toBeDisabled();
    releaseStaleRead();
    finished = true;
    await act(() => vi.advanceTimersByTimeAsync(3_000));

    expect(
      await screen.findByRole("listitem", { name: /^Cuervos EA contra Maderas EA/ }),
    ).toBeTruthy();
  });

  it("points to Plan y uso when the quota ran out partway, while following the jobs it did start", async () => {
    const user = userEvent.setup();
    serve({
      [VIEW_PATH]: () => Response.json(encounterView()),
      [CANDIDATES_PATH]: () => Response.json(ready([m1])),
      [SYNC_PATH]: (init) =>
        init?.method === "POST"
          ? Response.json({
              sync: {
                state: "syncing",
                lastCompletedAt: null,
                nextRetryAt: null,
                lastErrorCode: null,
              },
              jobs: [{ id: "job-1", requestId: "r-1" }],
              quotaExhausted: {
                code: "game_data.sync_quota_exhausted",
                planLimit: "provider_sync_jobs",
                max: 60,
                used: 60,
                resetsAt: "2026-10-01T00:00:00.000Z",
              },
            })
          : Response.json({ state: "idle" }),
    });
    renderEncounter();

    await user.click(await screen.findByRole("button", { name: "Sincronizar con EA" }));

    expect(await screen.findByRole("button", { name: "Sincronizando con EA" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "Ver plan y uso" })).toBeTruthy();
  });

  it("keeps the stored list available during cooldown and explains the two actions without requesting a sync", async () => {
    const user = userEvent.setup();
    serve({
      [VIEW_PATH]: () => Response.json(encounterView()),
      [CANDIDATES_PATH]: () => Response.json(ready([m1])),
      [SYNC_PATH]: () =>
        Response.json({
          state: "succeeded",
          lastCompletedAt: "2026-09-17T03:00:00.000Z",
          cooldownUntil: "2026-09-17T03:05:00.000Z",
        }),
    });
    renderEncounter();
    expect(
      await screen.findByRole("button", { name: "Sincronizar desde las 22:05" }),
    ).toBeDisabled();
    expect(screen.getByRole("button", { name: "Actualizar candidatos" })).toBeEnabled();
    expect(candidateRow(/^Cuervos EA contra Maderas EA/)).toBeTruthy();
    await user.click(screen.getByText("¿Qué actualiza cada acción?"));
    expect(screen.getByText(/sin gastar cupo/)).toBeVisible();
    expect(sent.some((request) => request.method === "POST" && request.path === SYNC_PATH)).toBe(
      false,
    );
  });

  it("points to Plan y uso when the quota is spent and keeps «Actualizar candidatos» a plain reread", async () => {
    const user = userEvent.setup();
    serve({
      [VIEW_PATH]: () => Response.json(encounterView()),
      [CANDIDATES_PATH]: () => Response.json(ready([m1])),
      [SYNC_PATH]: (init) =>
        init?.method === "POST"
          ? Response.json(
              {
                code: "game_data.sync_quota_exhausted",
                messageKey: "errors.game_data.sync_quota_exhausted",
                details: { planLimit: "provider_sync_jobs", max: 60, used: 60 },
              },
              { status: 402 },
            )
          : Response.json({ state: "idle" }),
    });
    renderEncounter();

    await user.click(await screen.findByRole("button", { name: "Sincronizar con EA" }));

    expect(await screen.findByRole("link", { name: "Ver plan y uso" })).toBeTruthy();
    expect(candidateRow(/^Cuervos EA contra Maderas EA/)).toBeTruthy();
    const postsBefore = sent.filter(
      (request) => request.method === "POST" && request.path !== ACCESS_BATCH,
    ).length;
    await user.click(screen.getByRole("button", { name: "Actualizar candidatos" }));
    await waitFor(() =>
      expect(sent.filter((request) => request.path === MATCH_CENTER_PATH)).toHaveLength(2),
    );
    expect(
      sent.filter((request) => request.method === "POST" && request.path !== ACCESS_BATCH),
    ).toHaveLength(postsBefore);
  });
  it("moves only slot 2 when the captain asks for Partido 2; slot 1 keeps its kickoff", async () => {
    const user = userEvent.setup();
    let view = encounterView();
    const created: unknown[] = [];
    const request = openScheduleChange({ scope: { type: "official_match", officialSlot: 2 } });
    let requests: (typeof request)[] = [];
    serve({
      [VIEW_PATH]: () => Response.json(view),
      [CANDIDATES_PATH]: () => Response.json(ready([])),
      [SCHEDULE_CHANGES_PATH]: (init) => {
        if (init?.method !== "POST") {
          return Response.json({ requests, creation: captainCreation() });
        }
        created.push(JSON.parse(String(init.body)));
        requests = [request];
        return Response.json(request, { status: 201 });
      },
    });
    renderEncounter();

    await user.click(await screen.findByRole("tab", { name: /^Reprogramación/ }));
    await user.click(await screen.findByRole("button", { name: "Solicitar reprogramación" }));
    await user.click(screen.getByRole("radio", { name: "Partido 2" }));
    await user.type(screen.getByLabelText("Nueva fecha y hora"), "2026-09-17T20:30");
    await user.type(screen.getByRole("textbox", { name: "Motivo para el rival" }), "Viaje");
    await user.click(screen.getByRole("button", { name: "Enviar solicitud" }));

    await screen.findByText("Solicitud enviada. El horario no cambia hasta que el rival acepte.");
    expect(created).toEqual([
      {
        requestingTeamId: "team-home",
        scope: { type: "official_match", officialSlot: 2 },
        proposedWallTime: { year: 2026, month: 9, day: 17, hour: 20, minute: 30, second: 0 },
        reason: "Viaje",
        timeZone: "America/Lima",
        idempotencyKey: expect.any(String),
      },
    ]);
    // Consent on another device updates the composite read, including the individual kickoffs.
    requests = [
      { ...request, status: "accepted", version: 2, allowedActions: [], respondAs: null },
    ];
    view = encounterView({
      officialMatches: [
        { officialSlot: 1, scheduledStartAt: "2026-09-15T01:00:00.000Z" },
        { officialSlot: 2, scheduledStartAt: "2026-09-18T01:30:00.000Z" },
      ],
    });
    await user.click(screen.getByRole("button", { name: "Actualizar reprogramaciones" }));
    await screen.findByText("Horario aplicado por consentimiento");
    expect(screen.queryByText(/Solicitud enviada/)).toBeNull();
    await user.click(screen.getByRole("tab", { name: /^Selección y candidatos EA/ }));
    const kickoff = (slot: string) => slotRow(slot).querySelector("time")?.getAttribute("datetime");
    await waitFor(() => expect(kickoff("Partido 2")).toBe("2026-09-18T01:30:00.000Z"));
    expect(kickoff("Partido 1")).toBe("2026-09-15T01:00:00.000Z");
  });

  it("keeps loading status outside aria-busy and avoids unconfirmed slot labels before data resolves", async () => {
    let resolveView: (response: Response) => void = () => undefined;
    serve({
      [VIEW_PATH]: () =>
        new Promise<Response>((resolve) => {
          resolveView = resolve;
        }),
      [CANDIDATES_PATH]: () => Response.json(ready([])),
    });
    renderEncounter();

    // The region mounts empty and receives the message afterwards, so it is announced.
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("");
    await waitFor(() => expect(status.textContent).toBe("Cargando enfrentamiento"));
    expect(status.closest('[aria-busy="true"]')).toBeNull();
    expect(screen.getByRole("heading", { name: "Partidos oficiales" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Vista previa" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Partido 2" })).toBeNull();
    expect(screen.queryByText("Sin partido EA asignado")).toBeNull();

    resolveView(
      Response.json(
        encounterView({
          officialMatchCount: 1,
          resolutionMode: "independent_matches",
          officialMatches: [{ officialSlot: 1, scheduledStartAt: "2026-09-15T01:00:00.000Z" }],
        }),
      ),
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "Cuervos FC vs Maderas FC" }),
    ).toBeTruthy();
    expect(status.textContent).toBe("");
    expect(screen.getByRole("heading", { name: "Partido 1" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Partido 2" })).toBeNull();
  });
});
