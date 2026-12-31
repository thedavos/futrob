// @vitest-environment jsdom

import { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { ListCompetitionDisputesResponse } from "@futrob/api-contracts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  NO_DISPUTE_FILTERS,
  type CompetitionDisputesFilters,
} from "./competition-disputes-filters.ts";
import { CompetitionDisputesRoute } from "./competition-disputes-page.tsx";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    params,
    hash,
    children,
    ...props
  }: {
    to: string;
    params: Record<string, string>;
    hash?: string;
    children?: ReactNode;
  }) => (
    <a
      href={`${to.replaceAll(/\$(\w+)/g, (_, key: string) => encodeURIComponent(params[key] ?? ""))}${hash ? `#${hash}` : ""}`}
      {...props}
    >
      {children}
    </a>
  ),
}));

const LIST_PATH = "/api/v1/organizations/org-1/competitions/competition-1/disputes";

const queue: ListCompetitionDisputesResponse = {
  competition: { id: "competition-1", name: "Liga Verify", timeZone: "America/Lima" },
  disputes: [
    {
      encounterId: "competition-1:encounter:1",
      status: "disputed",
      home: { teamId: "team-pijadores", name: "Pijadores FC" },
      away: { teamId: "team-sobrenaturales", name: null },
      scheduledStartAt: "2026-10-19T16:00:00.000Z",
      since: "2026-10-20T15:30:00.000Z",
      dispute: {
        id: "dispute-1",
        status: "open",
        openedByTeamId: "team-sobrenaturales",
        openedAt: "2026-10-20T15:30:00.000Z",
        reviewStartedAt: null,
      },
    },
    {
      encounterId: "competition-1:encounter:2",
      status: "organizer_review",
      home: { teamId: "team-sobrenaturales", name: "Sobrenaturales" },
      away: { teamId: "team-pijadores", name: "Pijadores FC" },
      scheduledStartAt: "2026-10-26T23:30:00.000Z",
      since: "2026-10-27T02:00:00.000Z",
      dispute: null,
    },
  ],
};

function serve(...responses: Array<() => Response>) {
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input), "https://web.test");
    if (url.pathname !== LIST_PATH) return failure(404, "api.not_found");
    const next = responses.length > 1 ? responses.shift() : responses[0];
    return next ? next() : failure(500, "api.unexpected");
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

const failure = (status: number, code: string) =>
  Response.json({ code, messageKey: `errors.${code}` }, { status });

/** Holds the filters the way the route's search does, so changes re-render the queue. */
function FilteredRoute({ initial }: { readonly initial: CompetitionDisputesFilters }) {
  const [filters, setFilters] = useState(initial);
  return (
    <CompetitionDisputesRoute
      competitionId="competition-1"
      filters={filters}
      onFiltersChange={setFilters}
      organizationId="org-1"
    />
  );
}

function renderRoute(
  locale: "es" | "en" = "es",
  filters: CompetitionDisputesFilters = NO_DISPUTE_FILTERS,
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <I18nProvider initialLocale={locale}>
        <FilteredRoute initial={filters} />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return queryClient;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it.each([401, 403, 404])(
  "hides the loaded queue once a later read is refused (%i)",
  async (status) => {
    serve(
      () => Response.json(queue),
      () => failure(status, "authorization.forbidden"),
      () => failure(429, "api.rate_limited"),
      () => Response.json(queue),
    );
    const client = renderRoute();
    expect(await screen.findAllByText(/Pijadores FC/)).not.toHaveLength(0);

    await act(() => client.invalidateQueries());

    await waitFor(() => expect(screen.queryByText(/Pijadores FC/)).toBeNull());
    expect(screen.queryByText("Liga Verify", { exact: false })).toBeNull();

    // A failure that says nothing about access must not bring back what was refused.
    await act(() => client.invalidateQueries());
    expect(screen.queryByText(/Pijadores FC/)).toBeNull();

    await act(() => client.invalidateQueries());
    expect(await screen.findAllByText(/Pijadores FC/)).not.toHaveLength(0);
  },
);

describe("Competition disputes list", () => {
  it("focuses one case and opens only its Encounter review", async () => {
    serve(() => Response.json(queue));
    renderRoute();

    const first = await screen.findByRole("link", {
      name: "Abrir revisión de Pijadores FC vs Equipo sin nombre disponible",
    });
    expect(first.getAttribute("href")).toBe(
      "/orgs/org-1/competitions/competition-1/encounters/competition-1%3Aencounter%3A1#encounter-review",
    );
    const description = first.getAttribute("aria-describedby") ?? "";
    const described = description
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent)
      .join(" ");
    expect(described).toContain("En disputa");
    expect(described).toContain("En espera desde");
    expect(screen.getByText("Partido programado")).toBeTruthy();
    expect(screen.getByText("Hora de Lima")).toBeTruthy();

    const pending = within(screen.getByRole("region", { name: "Casos pendientes" }));
    expect(
      pending.getByRole("button", { name: /Pijadores FC.*Equipo sin nombre/, pressed: true }),
    ).toBeTruthy();
    expect(screen.getByText("Abierta por Equipo sin nombre disponible")).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Todas 2", checked: true })).toBeTruthy();

    const user = userEvent.setup();
    await user.click(pending.getByRole("button", { name: /Sobrenaturales.*Pijadores FC/ }));
    expect(screen.getByRole("link").getAttribute("href")).toContain(
      "encounter%3A2#encounter-review",
    );
    expect(screen.getByText("Sin disputa asociada")).toBeTruthy();
    expect(screen.queryByText("Disputa abierta")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Caso siguiente" }));
    expect(screen.getByText("Disputa abierta")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Caso anterior" }));
    expect(screen.getByText("Sin disputa asociada")).toBeTruthy();
  });

  it("falls back to the first visible case and reverses the order without refetching", async () => {
    const fetch = serve(() => Response.json(queue));
    renderRoute("es", { ...NO_DISPUTE_FILTERS, focus: "already-resolved" });
    const user = userEvent.setup();
    await screen.findByText("Disputa abierta");
    await user.click(screen.getByRole("button", { name: "Más antiguos primero" }));
    expect(screen.getByText("Sin disputa asociada")).toBeTruthy();
    const pending = within(screen.getByRole("region", { name: "Casos pendientes" }));
    expect(pending.getAllByRole("listitem")[0]?.textContent).toContain("Sobrenaturales");
    await user.click(screen.getByRole("button", { name: "Más recientes primero" }));
    expect(screen.getByText("Disputa abierta")).toBeTruthy();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("keeps a team dispute in organizer review once the organizer takes it", async () => {
    const opened = queue.disputes[0]!;
    const review = queue.disputes[1]!;
    serve(() =>
      Response.json({
        ...queue,
        disputes: [
          {
            ...opened,
            status: "organizer_review",
            dispute: {
              ...opened.dispute!,
              status: "under_review",
              openedByTeamId: opened.home.teamId,
              reviewStartedAt: review.since,
            },
          },
          review,
        ],
      }),
    );
    renderRoute();
    const timeline = within(
      await screen.findByRole("region", { name: "Disputas de la competición" }),
    );
    expect(timeline.getByText("Abierta por Pijadores FC")).toBeTruthy();
    expect(timeline.getAllByRole("listitem")).toHaveLength(3);
    expect(timeline.getByText(/21:00/).getAttribute("datetime")).toBe(review.since);
    expect(timeline.queryByText("Sin disputa asociada")).toBeNull();
    expect(screen.getByRole("radio", { name: "En revisión 2" })).toBeTruthy();
  });

  it("speaks English when the session locale is English", async () => {
    serve(() => Response.json(queue));
    renderRoute("en");

    const row = await screen.findByRole("link", {
      name: "Open review for Pijadores FC vs Team name unavailable",
    });
    expect(row.textContent).toContain("Open review");
    expect(screen.getByText("Dispute opened")).toBeTruthy();
    expect(screen.getByText(/Waiting since/)).toBeTruthy();
  });

  it("reserves the focus layout while the queue loads", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => {})),
    );
    renderRoute();

    expect(screen.getByRole("heading", { name: "Disputas" })).toBeTruthy();
    const status = screen.getByRole("status", { name: "Cargando disputas" });
    expect(status.closest("[aria-busy='true']")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });

  it("explains a clear queue instead of showing rows", async () => {
    serve(() => Response.json({ ...queue, disputes: [] }));
    renderRoute();

    expect(await screen.findByText("No hay disputas pendientes")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("reports a hidden competition as unavailable, not as an empty queue", async () => {
    serve(() => failure(404, "competitions.not_found"));
    renderRoute();

    expect(await screen.findByText("Competición no disponible")).toBeTruthy();
    expect(screen.queryByText("No hay disputas pendientes")).toBeNull();
  });

  it("offers a retry once the automatic retries fail and then shows the queue", async () => {
    const user = userEvent.setup();
    const unavailable = () => failure(503, "api.unavailable");
    serve(unavailable, unavailable, unavailable, () => Response.json(queue));
    renderRoute();

    expect(
      await screen.findByText("No pudimos cargar las disputas.", {}, { timeout: 6000 }),
    ).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(
      await screen.findByRole("link", {
        name: "Abrir revisión de Pijadores FC vs Equipo sin nombre disponible",
      }),
    ).toBeTruthy();
  });

  it("narrows the queue by status and Team, with a chip per applied filter", async () => {
    const user = userEvent.setup();
    serve(() => Response.json(queue));
    renderRoute();

    await screen.findByRole("button", { name: /Sobrenaturales.*Pijadores FC/ });
    await user.click(screen.getByRole("radio", { name: "En revisión 1" }));

    expect(screen.queryByRole("button", { name: "Caso siguiente" })).toBeNull();
    expect(screen.getByRole("link", { name: /Sobrenaturales vs Pijadores FC/ })).toBeTruthy();
    expect(screen.getByRole("radio", { name: /En revisión/, checked: true })).toBeTruthy();

    await user.click(screen.getByRole("combobox", { name: "Equipo" }));
    await user.click(await screen.findByRole("option", { name: "Pijadores FC" }));
    expect(screen.queryByRole("button", { name: "Caso siguiente" })).toBeNull();
    expect(screen.getByRole("link", { name: /Sobrenaturales vs Pijadores FC/ })).toBeTruthy();

    await user.click(screen.getByRole("radio", { name: /Todas/ }));
    expect(screen.getByRole("button", { name: "Caso siguiente" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Quitar filtro Equipo: Pijadores FC" })).toBeTruthy();
  });

  it("says when filters match no case and clears them from the empty state", async () => {
    const user = userEvent.setup();
    serve(() =>
      Response.json({ ...queue, disputes: queue.disputes.filter((d) => d.status === "disputed") }),
    );
    renderRoute("es", { status: "organizer_review", teamId: null });

    expect(await screen.findByText("Sin disputas con estos filtros")).toBeTruthy();
    expect(screen.queryByText("No hay disputas pendientes")).toBeNull();
    const clear = screen.getAllByRole("button", { name: "Limpiar filtros" });
    await user.click(clear.at(-1)!);

    expect(
      await screen.findByRole("link", { name: /Pijadores FC vs Equipo sin nombre disponible/ }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Limpiar filtros" })).toBeNull();
  });

  it("ignores a Team from a stale link that is no longer in the queue", async () => {
    serve(() => Response.json(queue));
    renderRoute("es", { status: null, teamId: "team-gone" });

    await screen.findByRole("button", { name: /Sobrenaturales.*Pijadores FC/ });
    expect(screen.getByRole("button", { name: "Caso siguiente" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Quitar filtro/ })).toBeNull();
  });
});
