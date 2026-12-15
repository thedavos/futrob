// @vitest-environment jsdom

import { useState, type ReactNode } from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type {
  CompetitionDto,
  CompetitionStatusDto,
  ListOrganizationCompetitionsResponse,
} from "@futrob/api-contracts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { QueryTestProvider } from "@/shared/presentation/query/query-test-utils.tsx";
import { CompetitionsClientError } from "./competitions-browser-client.ts";
import { OrganizationCompetitionsPage } from "./organization-competitions-page.tsx";
import type { OrganizationCompetitionsSearch } from "./organization-competitions-search.ts";

const listOrganizationCompetitions = vi.fn<() => Promise<ListOrganizationCompetitionsResponse>>();
const useCanMock = vi.fn<() => { allowed: boolean; loading: boolean }>(() => ({
  allowed: true,
  loading: false,
}));

vi.mock("./competitions-browser-client.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./competitions-browser-client.ts")>()),
  listOrganizationCompetitions: () => listOrganizationCompetitions(),
}));

vi.mock("@/shared/presentation/permissions/index.ts", () => ({
  useCan: () => useCanMock(),
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    params,
    children,
    ...props
  }: {
    to: string;
    params?: Record<string, string>;
    children?: ReactNode;
  }) => (
    <a href={to.replaceAll(/\$(\w+)/g, (_, key: string) => params?.[key] ?? "")} {...props}>
      {children}
    </a>
  ),
}));

function renderPage(locale: "es" | "en" = "es") {
  return render(
    <I18nProvider initialLocale={locale} persistLocale={async () => undefined}>
      <QueryTestProvider>
        <OrganizationCompetitionsPage organizationId="org-1" />
      </QueryTestProvider>
    </I18nProvider>,
  );
}

function competition(
  id: string,
  name: string,
  status: CompetitionStatusDto,
  overrides: Partial<CompetitionDto> = {},
): CompetitionDto {
  return {
    id,
    organizationId: "org-1",
    name,
    status,
    modality: "fc-clubs",
    exploreListing: "listed",
    gameEdition: "FC 26",
    platform: "playstation",
    region: "south-america",
    timeZone: "America/Lima",
    format: "league",
    teams: { min: 2, max: 16 },
    schedule: { startsOn: "2026-10-15", endsOn: null },
    cover: { kind: "preset", preset: "league" },
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-10-05T12:00:00.000Z",
    approvedTeamsCount: 12,
    ...overrides,
  };
}

/** Stands in for the route: search params live in state the way they live in the URL. */
function FilteredPage({ initial = {} }: { readonly initial?: OrganizationCompetitionsSearch }) {
  const [search, setSearch] = useState<OrganizationCompetitionsSearch>(initial);
  return (
    <OrganizationCompetitionsPage
      onSearchChange={setSearch}
      organizationId="org-1"
      search={search}
    />
  );
}

function renderFilteredPage(initial: OrganizationCompetitionsSearch = {}) {
  return render(
    <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
      <QueryTestProvider>
        <FilteredPage initial={initial} />
      </QueryTestProvider>
    </I18nProvider>,
  );
}

describe("OrganizationCompetitionsPage", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    useCanMock.mockReturnValue({ allowed: true, loading: false });
  });

  it("mirrors the competition collection with a busy skeleton while loading", async () => {
    listOrganizationCompetitions.mockImplementation(() => new Promise(() => undefined));

    const { container } = renderPage();

    await expect(screen.findByRole("heading", { name: "Competiciones" })).resolves.toBeTruthy();
    const status = screen.getByRole("status");
    await waitFor(() => expect(status.textContent).toBe("Cargando competiciones…"));
    expect(status.closest("[aria-busy='true']")).toBeNull();
    const busyRegion = container.querySelector("[aria-busy='true']");
    expect(busyRegion).not.toBeNull();
    expect(busyRegion?.contains(status)).toBe(false);
    expect(busyRegion?.querySelectorAll("[data-slot='skeleton']").length).toBeGreaterThan(0);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("renders RetryAlert without EmptyState on initial load failure and recovers on retry", async () => {
    listOrganizationCompetitions
      .mockRejectedValueOnce(new Error("unavailable"))
      .mockResolvedValueOnce({
        competitions: [competition("league", "Liga Metropolitana", "published")],
      });
    const user = userEvent.setup();

    renderPage();

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("No se pudieron cargar las competiciones.");
    expect(screen.queryByRole("heading", { name: "Sin competiciones todavía" })).toBeNull();
    expect(screen.queryByRole("form", { name: "Filtrar competiciones" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Reintentar" }));

    const table = await screen.findByRole("table", { name: "Lista de competiciones" });
    expect(within(table).getByRole("link", { name: "Liga Metropolitana" })).toBeTruthy();
  });

  it("renders AccessDeniedState when the API rejects with 403", async () => {
    listOrganizationCompetitions.mockRejectedValue(
      new CompetitionsClientError(403, "authorization.forbidden"),
    );

    renderPage();

    expect(
      await screen.findByRole("heading", { name: "No puedes ver las competiciones" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Volver a la organización" }).getAttribute("href"),
    ).toBe("/orgs/org-1");
    expect(screen.queryByRole("heading", { name: "Sin competiciones todavía" })).toBeNull();
  });

  it("shows Crear competición in PageHeaderActions when tournaments exist and hides it without permission", async () => {
    listOrganizationCompetitions.mockResolvedValue({
      competitions: [competition("league", "Liga Metropolitana", "published")],
    });

    renderPage();

    const headerCta = await screen.findByRole("button", { name: "Crear competición" });
    expect(headerCta.getAttribute("href")).toBe("/orgs/org-1/competitions/new");

    cleanup();
    useCanMock.mockReturnValue({ allowed: false, loading: false });
    renderPage();

    await screen.findByRole("table", { name: "Lista de competiciones" });
    expect(screen.queryByRole("button", { name: "Crear competición" })).toBeNull();
  });

  it("displays N / M capacity, open counts, and «Sin datos» when approvedTeamsCount is missing", async () => {
    listOrganizationCompetitions.mockResolvedValue({
      competitions: [
        competition("capped", "Liga con cupo", "published", {
          approvedTeamsCount: 10,
          teams: { min: 2, max: 16 },
        }),
        competition("open", "Copa abierta", "registration", {
          approvedTeamsCount: 6,
          teams: { min: 2, max: null },
        }),
        competition("unknown", "Torneo restringido", "draft", {
          approvedTeamsCount: undefined,
          teams: { min: 2, max: 12 },
        }),
      ],
    });

    renderPage();

    const table = await screen.findByRole("table", { name: "Lista de competiciones" });
    expect(within(table).getByText("10 / 16")).toBeTruthy();
    expect(within(table).getByText("6")).toBeTruthy();
    expect(within(table).getByText("Sin datos")).toBeTruthy();
    expect(
      within(table).getByText("Publicada").closest("[data-variant]")?.getAttribute("data-variant"),
    ).toBe("primary");
    expect(
      within(table)
        .getByText("Inscripciones abiertas")
        .closest("[data-variant]")
        ?.getAttribute("data-variant"),
    ).toBe("info");
    expect(
      within(table).getByText("Borrador").closest("[data-variant]")?.getAttribute("data-variant"),
    ).toBe("outline");
  });

  it("filters by status tabs and search query, keeping Crear competición visible on filtered-empty", async () => {
    listOrganizationCompetitions.mockResolvedValue({
      competitions: [
        competition("league", "Liga Metropolitana", "published"),
        competition("cup", "Copa Invierno", "draft"),
        competition("old", "Torneo 2025", "finished"),
      ],
    });
    const user = userEvent.setup();

    renderFilteredPage();

    const table = await screen.findByRole("table", { name: "Lista de competiciones" });
    expect(within(table).getByRole("link", { name: "Liga Metropolitana" })).toBeTruthy();
    expect(within(table).getByRole("link", { name: "Copa Invierno" })).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: "Borradores" }));
    expect(
      within(screen.getByRole("table", { name: "Lista de competiciones" })).queryByRole("link", {
        name: "Liga Metropolitana",
      }),
    ).toBeNull();
    expect(
      within(screen.getByRole("table", { name: "Lista de competiciones" })).getByRole("link", {
        name: "Copa Invierno",
      }),
    ).toBeTruthy();

    const searchInput = screen.getByRole("searchbox", { name: "Buscar competición" });
    await user.type(searchInput, "NoExiste");

    expect(
      await screen.findByRole("heading", { name: "Sin competiciones que coincidan" }),
    ).toBeTruthy();
    // Header CTA stays visible even when filter leaves 0 results.
    expect(screen.getByRole("button", { name: "Crear competición" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Sin competiciones todavía" })).toBeNull();

    const clearButtons = screen.getAllByRole("button", { name: "Limpiar filtros" });
    await user.click(clearButtons.at(-1)!);

    const restored = await screen.findByRole("table", { name: "Lista de competiciones" });
    expect(within(restored).getByRole("link", { name: "Liga Metropolitana" })).toBeTruthy();
  });

  it("keeps the first-visit empty state with Nueva competición CTA and no filter bar", async () => {
    listOrganizationCompetitions.mockResolvedValue({ competitions: [] });

    renderFilteredPage({ status: "draft" });

    await screen.findByRole("heading", { name: "Sin competiciones todavía" });
    expect(screen.getByRole("button", { name: "Nueva competición" }).getAttribute("href")).toBe(
      "/orgs/org-1/competitions/new",
    );
    expect(screen.queryByRole("button", { name: "Crear competición" })).toBeNull();
    expect(screen.queryByRole("form", { name: "Filtrar competiciones" })).toBeNull();
  });
});
