// @vitest-environment jsdom

import { buildEaClubCrestUrl } from "@futrob/ea-clubs";
import { STANDINGS_GRAPHIC_PAGE_SIZE } from "@futrob/api-contracts";
import { unzipSync } from "fflate";
import type { ReactNode } from "react";
import { futrobApiError } from "@futrob/sdk/testing";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createAppQueryClient } from "@/shared/presentation/query/create-query-client.ts";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import { MatchShareButton, type ResultSharing } from "./result-share-dialog.tsx";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useLocation,
} from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { loadCatalog } from "@/shared/presentation/i18n/catalogs.ts";
import { createTranslator } from "@/shared/presentation/i18n/translate.ts";
import { standingsCaption } from "./result-summary.ts";
import { StubRouterProvider } from "@/shared/presentation/stub-router.tsx";
import * as timeZones from "@/shared/presentation/time-zone-options.ts";
import { PresentationTestProvider } from "@/shared/presentation/presentation-test-provider.tsx";
import {
  portalRefFixture,
  publicBracketFixture,
  publicCalendarFixture,
  publicGroupStandingsFixture,
  publicCompetitionFixture,
  publicCoverStandingsFixture,
  publicOrganizationFixture,
  publicResultFixture,
  publicRankingFixture,
  publicRulesFixture,
  publicStandingsFixture,
  publicTeamFixture,
} from "./public-portal.fixtures.ts";
import {
  PortalOrganizationNotFound,
  PortalOrganizationView,
} from "./public-portal-organization.tsx";
import { PortalTeamNotFound, PortalTeamView } from "./public-portal-team.tsx";
import { PortalResultView, PortalResultUnavailable } from "./public-portal-result.tsx";
import * as portalReads from "../server/public-portal.functions.ts";
import * as standingsPoster from "./standings-poster.ts";
import type { ReadStandings } from "./standings-poster-panel.tsx";
import * as roundPoster from "./round-poster.ts";
import { shareableRound, type RoundSharing } from "./round-share-button.tsx";
import { PortalCalendarView, type PortalCalendar } from "./public-portal-calendar.tsx";
import { coverLeadersFromRankings, PortalCoverView } from "./public-portal-cover.tsx";
import { PublicPortalLayout } from "./public-portal-layout.tsx";
import { portalCalendarProgress, portalRankingSearchSchema } from "./public-portal-model.ts";
import { PortalFrameLoading, PortalSectionLoading } from "./public-portal-skeleton.tsx";
import { PortalNotFound } from "./public-portal-states.tsx";
import { PortalBracketView, PortalRulesView, PortalTeamsView } from "./public-portal-structure.tsx";
import { PortalRankingView, PortalStandingsView } from "./public-portal-tables.tsx";

beforeEach(() => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
});

async function renderEs(node: ReactNode, initialEntry = "/liga-norte/cmp_apertura/standings") {
  return renderIn("es", node, initialEntry);
}

async function renderIn(
  locale: "es" | "en",
  node: ReactNode,
  initialEntry = "/liga-norte/cmp_apertura/standings",
) {
  const rootRoute = createRootRoute({ component: Outlet });
  const home = createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    component: () => <p>Futrob</p>,
  });
  const portal = createRoute({
    getParentRoute: () => rootRoute,
    path: "/$organizationSlug/$competitionKey/$",
    component: () => node,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([home, portal]),
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
  });
  await router.load();
  return render(
    <PresentationTestProvider initialLocale={locale}>
      <RouterProvider router={router} />
    </PresentationTestProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("PublicPortalLayout", () => {
  it.each(["calendar", "standings", "teams", "rankings", "rules", "team profile"] as const)(
    "associates the %s disclosure with the tournament details before hydration",
    (page) => {
      const section = page === "team profile" ? null : page;
      const path = section ?? `teams/${publicTeamFixture.ref}`;
      const container = document.createElement("div");
      container.innerHTML = renderToStaticMarkup(
        <PresentationTestProvider initialLocale="es">
          <StubRouterProvider initialPath={`/liga-norte/cmp_apertura/${path}`}>
            <PublicPortalLayout
              competition={publicCompetitionFixture}
              portalRef={portalRefFixture}
              progress={portalCalendarProgress(publicCalendarFixture, "published")}
              section={section}
            >
              <p>Contenido</p>
            </PublicPortalLayout>
          </StubRouterProvider>
        </PresentationTestProvider>,
      );
      const banner = within(within(container).getByRole("banner"));
      const toggle = banner.getByLabelText("Detalles de la competición");
      const panel = container.querySelector(`[id="${toggle.getAttribute("aria-controls")}"]`);
      expect(panel?.textContent).toContain("4 equipos");
      expect(panel?.textContent).toContain("1 de 4 oficiales");
      expect(banner.getByRole("heading", { level: 1, name: "Liga Norte Apertura" })).toBeTruthy();
    },
  );

  it("offers the selected public view for manual copying before JavaScript loads", () => {
    const container = document.createElement("div");
    const path = "/liga-norte/cmp_apertura/bracket?team=Real+Sur&view=list";
    container.innerHTML = renderToStaticMarkup(
      <PresentationTestProvider initialLocale="es">
        <StubRouterProvider initialPath={path + "&extra=discard#fragment"}>
          <PublicPortalLayout
            competition={publicCompetitionFixture}
            origin="https://futrob.app"
            portalRef={portalRefFixture}
            section="bracket"
            sharePath={path}
          >
            <p>Cuadro</p>
          </PublicPortalLayout>
        </StubRouterProvider>
      </PresentationTestProvider>,
    );
    const banner = within(within(container).getByRole("banner"));
    fireEvent.click(banner.getByText("Compartir"));
    const link = banner.getByRole("textbox", { name: "Enlace público" });
    expect(link).toHaveProperty("readOnly", true);
    expect(link).toHaveProperty("value", "https://futrob.app" + path);
  });

  it("offers the current section and applicable links before JavaScript loads", () => {
    const container = document.createElement("div");
    container.innerHTML = renderToStaticMarkup(
      <PresentationTestProvider initialLocale="es">
        <StubRouterProvider initialPath="/liga-norte/cmp_apertura/rules">
          <PublicPortalLayout
            competition={{ ...publicCompetitionFixture, format: "league" }}
            portalRef={portalRefFixture}
            progress={portalCalendarProgress(publicCalendarFixture, "published")}
            section="rules"
          >
            <p>Reglas</p>
          </PublicPortalLayout>
        </StubRouterProvider>
      </PresentationTestProvider>,
    );
    const initial = within(container);
    expect(initial.getByRole("progressbar", { name: /Partidos publicados/ })).toBeTruthy();
    const menu = within(within(initial.getByRole("navigation")).getByRole("group"));
    fireEvent.click(menu.getByText("Secciones"));
    expect(menu.getByRole("link", { name: "Reglamento", current: "page" })).toBeTruthy();
    expect(menu.getByRole("link", { name: "Rankings" }).getAttribute("href")).toBe(
      "/liga-norte/cmp_apertura/rankings",
    );
    expect(menu.queryByRole("link", { name: "Bracket" })).toBeNull();
  });

  it("shows the editorial competition hero, progress, and one tab per applicable section", async () => {
    await renderEs(
      <PublicPortalLayout
        championName="Atlético Norte"
        competition={{ ...publicCompetitionFixture, format: "league", status: "finished" }}
        portalRef={portalRefFixture}
        progress={portalCalendarProgress(publicCalendarFixture, "finished")}
        section="standings"
      >
        <p>contenido</p>
      </PublicPortalLayout>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Liga Norte Apertura" })).toBeTruthy();
    expect(screen.getByText("Campeón: Atlético Norte")).toBeTruthy();
    expect(screen.getByText("25%")).toBeTruthy();
    const nav = within(screen.getByRole("navigation", { name: "Secciones de la competición" }));
    expect(nav.queryByRole("link", { name: "Bracket" })).toBeNull();
    expect(nav.getByRole("link", { name: "Tabla" }).getAttribute("aria-current")).toBe("page");
    expect(nav.getByRole("link", { name: "Tabla" }).getAttribute("href")).toBe(
      "/liga-norte/cmp_apertura/standings",
    );
    expect(nav.getByRole("list").getAttribute("tabindex")).toBeNull();
    expect(screen.getByText("Finalizada")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Compartir" })).toBeTruthy();
    const trigger = nav.getByRole("button", { name: "Más secciones" });
    fireEvent.click(trigger);
    const picker = within(
      await screen.findByRole("dialog", { name: "Secciones de la competición" }),
    );
    expect(picker.queryByRole("link", { name: "Bracket" })).toBeNull();
    expect(picker.getByRole("link", { name: "Tabla", current: "page" })).toBeTruthy();
    expect(picker.getByRole("link", { name: "Reglamento" }).getAttribute("href")).toBe(
      "/liga-norte/cmp_apertura/rules",
    );
    fireEvent.click(picker.getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("marks Teams as the current location in the section picker on a team deep link", async () => {
    await renderIn(
      "en",
      <PublicPortalLayout
        competition={publicCompetitionFixture}
        portalRef={portalRefFixture}
        section={null}
      >
        <p>Team profile</p>
      </PublicPortalLayout>,
      "/liga-norte/cmp_apertura/teams/Zk3pQ9wX1aB2",
    );
    fireEvent.click(screen.getByRole("button", { name: "More sections" }));
    const picker = within(await screen.findByRole("dialog", { name: "Competition sections" }));
    expect(
      picker.getByRole("link", { name: "Teams", current: "location" }).getAttribute("href"),
    ).toBe("/liga-norte/cmp_apertura/teams");
    const bracket = picker.getByRole("link", { name: "Bracket" });
    expect(bracket.getAttribute("href")).toBe("/liga-norte/cmp_apertura/bracket");
    fireEvent.click(bracket);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shares only the current public section, without the incoming query or fragment", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { share });
    await renderEs(
      <PublicPortalLayout
        competition={publicCompetitionFixture}
        portalRef={portalRefFixture}
        section="rules"
      >
        <p>contenido</p>
      </PublicPortalLayout>,
      "/liga-norte/cmp_apertura/rules?unrelated=discard#fragment",
    );
    fireEvent.click(screen.getByRole("button", { name: "Compartir" }));
    expect(share).toHaveBeenCalledWith({
      title: publicCompetitionFixture.name,
      url: `${window.location.origin}/liga-norte/cmp_apertura/rules`,
    });
  });

  it("leaves the clipboard alone on cancellation and copies a public team link if native sharing fails", async () => {
    const share = vi
      .fn()
      .mockRejectedValueOnce(new DOMException("Cancelled", "AbortError"))
      .mockRejectedValueOnce(new DOMException("Unavailable", "NotAllowedError"));
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { share, clipboard: { writeText } });
    const path = "/liga-norte/cmp_apertura/teams/Zk3pQ9wX1aB2";
    await renderIn(
      "en",
      <PublicPortalLayout
        competition={publicCompetitionFixture}
        portalRef={portalRefFixture}
        section={null}
        sharePath={path}
      >
        <p>Team</p>
      </PublicPortalLayout>,
      path,
    );
    expect(screen.getByRole("link", { name: "Teams" }).getAttribute("aria-current")).toBe(
      "location",
    );
    const button = screen.getByRole("button", { name: "Share" });
    fireEvent.click(button);
    await expect(share.mock.results[0]?.value).rejects.toMatchObject({ name: "AbortError" });
    expect(writeText).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(await screen.findByText("Link copied")).toBeTruthy();
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith(window.location.origin + path);
  });

  it("offers a selectable public link when the clipboard is unavailable", async () => {
    vi.stubGlobal("navigator", {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error("Denied")) },
    });
    await renderEs(
      <PublicPortalLayout
        competition={publicCompetitionFixture}
        portalRef={portalRefFixture}
        section="calendar"
        sharePath="/liga-norte/cmp_apertura/calendar?team=Real+Sur"
      >
        <p>Calendario</p>
      </PublicPortalLayout>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Compartir" }));
    const field = await screen.findByRole("textbox", { name: "Enlace público" });
    expect(field.getAttribute("value")).toBe(
      window.location.origin + "/liga-norte/cmp_apertura/calendar?team=Real+Sur",
    );
    expect(screen.queryByText("Enlace copiado")).toBeNull();
  });

  it.each([
    ["es", "2026-11-02", "2026-12-20", /2 nov.*20 dic 2026/],
    ["es", "2026-11-02", null, /Inicio: 2 nov 2026/],
    ["en", null, "2026-12-20", /End: 20 Dec 2026/],
    ["en", null, null, null],
  ] as const)(
    "labels region and available tournament dates on a pending cover in %s from %s to %s",
    async (locale, startsOn, endsOn, dates) => {
      const competition = { ...publicCompetitionFixture, startsOn, endsOn };
      await renderIn(
        locale,
        <PublicPortalLayout
          competition={competition}
          portalRef={portalRefFixture}
          section="cover"
          coverWithoutFixtures
        >
          <PortalCoverView
            competition={competition}
            portalRef={portalRefFixture}
            calendar={{ timeZone: competition.timeZone, entries: [] }}
          />
        </PublicPortalLayout>,
        "/liga-norte/cmp_apertura",
      );
      const main = within(screen.getByRole("main"));
      expect(main.getByText(locale === "es" ? "Región" : "Region")).toBeTruthy();
      expect(main.getByText(locale === "es" ? "Sudamérica" : "South America")).toBeTruthy();
      expect(main.getAllByText(/(Liga|League) \+ playoffs/)).toHaveLength(1);
      expect(main.queryByText(/4 (equipos|teams)/)).toBeNull();
      const label = main.queryByText(locale === "es" ? "Fechas del torneo" : "Tournament dates");
      if (dates) {
        expect(label).toBeTruthy();
        expect(main.getByText(dates)).toBeTruthy();
      } else {
        expect(label).toBeNull();
      }
    },
  );

  it("retains the full cover summary when progress is unavailable and the calendar is unknown", async () => {
    await renderEs(
      <PublicPortalLayout
        competition={publicCompetitionFixture}
        portalRef={portalRefFixture}
        section="cover"
      >
        <p>contenido</p>
      </PublicPortalLayout>,
    );
    expect(screen.getByText(/Liga \+ playoffs · Sudamérica · 4 equipos/)).toBeTruthy();
    expect(screen.queryByText("Fechas del torneo")).toBeNull();
  });

  it("shows the uploaded cover in the hero, and the preset illustration without one", async () => {
    const uploaded =
      "https://futrob.app/media/public/organizations/liga-norte/competitions/cmp_apertura/cover?v=2";
    await renderEs(
      <PublicPortalLayout
        competition={{ ...publicCompetitionFixture, coverImageUrl: uploaded }}
        portalRef={portalRefFixture}
        section="cover"
      >
        <p>contenido</p>
      </PublicPortalLayout>,
    );
    const heroImages = () =>
      [...document.querySelectorAll("header img")].map((img) => img.getAttribute("src"));
    expect(heroImages()).toContain(uploaded);
    const uploadedImage = document.querySelector(`header img[src="${uploaded}"]`);
    if (!uploadedImage) throw new Error("missing uploaded artwork");
    fireEvent.error(uploadedImage);
    expect(heroImages().some((src) => src?.includes("trophy-league"))).toBe(true);
    cleanup();

    await renderEs(
      <PublicPortalLayout
        competition={{ ...publicCompetitionFixture, coverImageUrl: null }}
        portalRef={portalRefFixture}
        section="cover"
      >
        <p>contenido</p>
      </PublicPortalLayout>,
    );
    expect(heroImages()).not.toContain(uploaded);
    expect(heroImages().some((src) => src?.includes("trophy-league"))).toBe(true);
  });

  it("links the organization in the header to its public page", async () => {
    await renderEs(
      <PublicPortalLayout
        competition={publicCompetitionFixture}
        portalRef={portalRefFixture}
        section="cover"
      >
        <p>contenido</p>
      </PublicPortalLayout>,
    );
    expect(
      screen
        .getByRole("link", { name: "Ver las competiciones de Liga Norte" })
        .getAttribute("href"),
    ).toBe("/liga-norte");
  });

  it("links an organization whose stored slug is now a site page to its page under /o", async () => {
    await renderEs(
      <PublicPortalLayout
        competition={publicCompetitionFixture}
        portalRef={{ ...portalRefFixture, organizationSlug: "terms" }}
        section="cover"
      >
        <p>contenido</p>
      </PublicPortalLayout>,
    );
    expect(
      screen.getByRole("link", { name: "Ver las competiciones de Terms" }).getAttribute("href"),
    ).toBe("/o/terms");
  });

  it("keeps the chrome layout while the competition identity is still loading", async () => {
    await renderEs(
      <PublicPortalLayout busyLabel="Cargando la competición" section="standings">
        <p>contenido</p>
      </PublicPortalLayout>,
    );
    expect(screen.queryByRole("heading", { level: 1, name: "Liga Norte Apertura" })).toBeNull();
    expect(screen.getByRole("link", { name: "Futrob" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Tabla" })).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("Tabla")).toBeTruthy();
    const tabList = screen.getByRole("list", { name: "Secciones de la competición" });
    expect(tabList.getAttribute("tabindex")).toBe("0");
    const status = screen.getByRole("status", { name: "Cargando la competición" });
    const busy = document.querySelector("[aria-busy='true']");
    expect(busy?.getAttribute("aria-label")).toBe("Cargando la competición");
    expect(busy?.contains(status)).toBe(false);
  });
});

describe("loading skeletons", () => {
  it("mirrors the standings table and leaves sequential focus", async () => {
    await renderEs(<PortalSectionLoading section="standings" />);
    expect(
      screen.getByText("Tabla oficial, calculada solo con resultados oficializados."),
    ).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Equipo" })).toBeTruthy();
    expect(document.querySelector("[data-slot='table-container']")?.getAttribute("tabindex")).toBe(
      "-1",
    );
    expect(screen.queryByRole("cell", { name: "Atlético Norte" })).toBeNull();
    const status = screen.getByRole("status", { name: "Cargando la sección" });
    const busy = document.querySelector("[aria-busy='true']");
    expect(busy?.getAttribute("aria-label")).toBe("Cargando la sección");
    expect(busy?.contains(status)).toBe(false);
  });

  it("keeps cover headings in place while encounters load", async () => {
    await renderEs(<PortalSectionLoading portalRef={portalRefFixture} section="cover" />);
    expect(screen.getByRole("heading", { name: "Últimos resultados" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Próximos enfrentamientos" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ver calendario completo" }).getAttribute("href")).toBe(
      "/liga-norte/cmp_apertura/calendar",
    );
  });

  it("keeps the assister ranking criterion while competition identity is pending", async () => {
    let resolveIdentity!: () => void;
    const identityPending = new Promise<void>((resolve) => {
      resolveIdentity = resolve;
    });

    const rootRoute = createRootRoute({ component: Outlet });
    const competitionRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/$organizationSlug/$competitionKey",
      loader: () => identityPending,
      pendingMs: 0,
      pendingMinMs: 0,
      pendingComponent: PortalFrameLoading,
      component: () => (
        <PublicPortalLayout
          competition={publicCompetitionFixture}
          portalRef={portalRefFixture}
          section="rankings"
        >
          <Outlet />
        </PublicPortalLayout>
      ),
    });
    const rankingsRoute = createRoute({
      getParentRoute: () => competitionRoute,
      path: "/rankings",
      validateSearch: portalRankingSearchSchema,
      component: () => (
        <PortalRankingView
          portalRef={portalRefFixture}
          ranking={{ ...publicRankingFixture, kind: "assister" }}
        />
      ),
    });
    const router = createRouter({
      routeTree: rootRoute.addChildren([competitionRoute.addChildren([rankingsRoute])]),
      history: createMemoryHistory({
        initialEntries: ["/liga-norte/cmp_apertura/rankings?kind=assister"],
      }),
    });

    render(
      <PresentationTestProvider initialLocale="es">
        <RouterProvider router={router} />
      </PresentationTestProvider>,
    );

    try {
      expect(
        await screen.findByText("Más asistencias en partidos oficiales aprobados."),
      ).toBeTruthy();
      expect(screen.getByRole("columnheader", { name: "Asistencias" })).toBeTruthy();
      expect(screen.queryByText("Más goles en partidos oficiales aprobados.")).toBeNull();
      const status = screen.getByRole("status", { name: "Cargando la competición" });
      const busy = document.querySelector("[aria-busy='true']");
      expect(busy?.contains(status)).toBe(false);
    } finally {
      resolveIdentity();
    }

    expect(
      await screen.findByRole("heading", { level: 1, name: "Liga Norte Apertura" }),
    ).toBeTruthy();
  });

  it("falls back to scorer in the pending frame when the ranking kind is invalid", async () => {
    let resolveIdentity!: () => void;
    const identityPending = new Promise<void>((resolve) => {
      resolveIdentity = resolve;
    });

    const rootRoute = createRootRoute({ component: Outlet });
    const competitionRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/$organizationSlug/$competitionKey",
      loader: () => identityPending,
      pendingMs: 0,
      pendingMinMs: 0,
      pendingComponent: PortalFrameLoading,
      component: () => (
        <PublicPortalLayout
          competition={publicCompetitionFixture}
          portalRef={portalRefFixture}
          section="rankings"
        >
          <Outlet />
        </PublicPortalLayout>
      ),
    });
    const rankingsRoute = createRoute({
      getParentRoute: () => competitionRoute,
      path: "/rankings",
      validateSearch: portalRankingSearchSchema,
      component: () => (
        <PortalRankingView portalRef={portalRefFixture} ranking={publicRankingFixture} />
      ),
    });
    const router = createRouter({
      routeTree: rootRoute.addChildren([competitionRoute.addChildren([rankingsRoute])]),
      history: createMemoryHistory({
        initialEntries: ["/liga-norte/cmp_apertura/rankings?kind=invalid"],
      }),
    });

    render(
      <PresentationTestProvider initialLocale="es">
        <RouterProvider router={router} />
      </PresentationTestProvider>,
    );

    try {
      expect(await screen.findByText("Más goles en partidos oficiales aprobados.")).toBeTruthy();
      expect(screen.getByRole("columnheader", { name: "Goles" })).toBeTruthy();
    } finally {
      resolveIdentity();
    }

    expect(
      await screen.findByRole("heading", { level: 1, name: "Liga Norte Apertura" }),
    ).toBeTruthy();
  });
});

function stubImageUrls() {
  const revoke = vi.fn();
  vi.stubGlobal(
    "URL",
    class extends URL {
      static override createObjectURL = () => "blob:preview";
      static override revokeObjectURL = revoke;
    },
  );
  return revoke;
}

describe("sharing public portal graphics", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  async function open(readResult: ResultSharing["readResult"]) {
    await renderEs(
      <QueryClientProvider client={new QueryClient()}>
        <MatchShareButton
          portalRef={portalRefFixture}
          readResult={readResult}
          resultRef={publicResultFixture.ref}
          matchup="Atlético Norte contra Real Sur"
        />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Compartir resultado/ }));
    return within(await screen.findByRole("dialog"));
  }

  it("rechecks a shared result on demand and uses the corrected score and version", async () => {
    vi.stubEnv("SSR", false);
    stubImageUrls();
    const corrected = {
      ...publicResultFixture,
      version: "b".repeat(64),
      score: [{ homeGoals: 4, awayGoals: 2 }],
    };
    const readResult = vi.fn<ResultSharing["readResult"]>().mockResolvedValue({
      status: "ready",
      data: { result: corrected, socialPreview: true },
    });
    const png = vi
      .spyOn(browserSdkClient().publicPortal, "getResultGraphic")
      .mockResolvedValue(new Uint8Array([1, 2, 3]));
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    await renderIn(
      "en",
      <QueryClientProvider client={new QueryClient()}>
        <PortalResultView
          portalRef={portalRefFixture}
          result={publicResultFixture}
          readResult={readResult}
        />
      </QueryClientProvider>,
      new URL(publicResultFixture.url).pathname,
    );
    expect(readResult).not.toHaveBeenCalled();
    expect(png).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole("button", { name: /Share result · Atlético Norte against Real Sur/ }),
    );
    const dialog = within(await screen.findByRole("dialog"));
    expect(await dialog.findByRole("img", { name: /Atlético Norte 4–2 Real Sur/ })).toBeTruthy();
    expect(readResult).toHaveBeenCalledWith(corrected.ref, expect.any(AbortSignal));
    expect(png).toHaveBeenCalledWith(
      portalRefFixture,
      corrected.ref,
      { locale: "en", format: "feed", v: corrected.version },
      expect.anything(),
    );
    expect(writeText).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByRole("button", { name: "Copy link" }));
    expect(await screen.findByText("Link copied")).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith(corrected.url);
    fireEvent.click(dialog.getByRole("button", { name: "Copy caption" }));
    expect(await screen.findByText("Caption copied.")).toBeTruthy();
    const caption = writeText.mock.lastCall?.[0];
    expect(caption).toContain("Liga Norte Apertura · Playoffs · Round 2");
    expect(caption).toContain("Atlético Norte 4–2 Real Sur");
    expect(caption).not.toContain("2–1");
    expect(caption.endsWith("\n\n" + corrected.url)).toBe(true);
    expect(png).toHaveBeenCalledTimes(1);
  });

  it("withholds sharing when graphics were disabled after loading the result", async () => {
    const png = vi.spyOn(browserSdkClient().publicPortal, "getResultGraphic");
    const dialog = await open(async () => ({
      status: "ready",
      data: { result: publicResultFixture },
    }));
    expect(await dialog.findByText("Esta imagen ya no está disponible.")).toBeTruthy();
    expect(
      dialog.queryByRole("button", {
        name: /Ampliar imagen|Compartir imagen|Descargar PNG|Copiar imagen|Copiar enlace|Copiar texto/,
      }),
    ).toBeNull();
    expect(png).not.toHaveBeenCalled();
  });

  it("enlarges the selected story locally and returns to the same sharing controls", async () => {
    vi.stubEnv("SSR", false);
    const revoked = stubImageUrls();
    const png = vi
      .spyOn(browserSdkClient().publicPortal, "getResultGraphic")
      .mockResolvedValue(new Uint8Array([1, 2, 3]));
    const dialog = await open(async () => ({
      status: "ready",
      data: { result: publicResultFixture, socialPreview: true },
    }));
    await dialog.findByRole("img");
    fireEvent.click(dialog.getByRole("tab", { name: /Historia/ }));
    const thumbnail = await dialog.findByRole("img");
    const expand = dialog.getByRole("button", { name: "Ampliar imagen" });
    fireEvent.click(expand);
    const viewer = within(await screen.findByRole("dialog", { name: "Vista ampliada" }));
    expect(viewer.queryByRole("button", { name: "Página siguiente" })).toBeNull();
    const image = viewer.getByRole("img", { name: /Partido 1.*2–1.*Partido 2.*0–3/ });
    expect(image.getAttribute("src")).toBe(thumbnail.getAttribute("src"));
    fireEvent.click(viewer.getByRole("button", { name: "Tamaño real" }));
    expect(viewer.getByRole("button", { name: "Ajustar al ancho" })).toBeTruthy();
    fireEvent.click(viewer.getByRole("button", { name: "Cerrar" }));
    expect(await dialog.findByRole("tab", { name: /Historia/, selected: true })).toBeTruthy();
    expect(png).toHaveBeenCalledTimes(2);
    expect(revoked).toHaveBeenCalledTimes(1);
    fireEvent.click(expand);
    const reopened = within(await screen.findByRole("dialog", { name: "Vista ampliada" }));
    expect(reopened.getByRole("button", { name: "Tamaño real" })).toBeTruthy();
  });

  function stubPngClipboard(supported = true) {
    const write = vi.fn().mockResolvedValue(undefined);
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { write, writeText } });
    vi.stubGlobal(
      "ClipboardItem",
      class {
        static supports(type: string) {
          return supported && type === "image/png";
        }
        constructor(readonly data: Record<string, Blob>) {}
      },
    );
    return { write, writeText };
  }

  it("copies only the selected preview PNG on request and keeps download available after denial", async () => {
    vi.stubEnv("SSR", false);
    stubImageUrls();
    const { write, writeText } = stubPngClipboard();
    const png = vi
      .spyOn(browserSdkClient().publicPortal, "getResultGraphic")
      .mockResolvedValueOnce(new Uint8Array([1, 2]))
      .mockResolvedValueOnce(new Uint8Array([3, 4, 5]));
    const dialog = await open(async () => ({
      status: "ready",
      data: { result: publicResultFixture, socialPreview: true },
    }));
    await dialog.findByRole("img");
    fireEvent.click(dialog.getByRole("tab", { name: /Historia/ }));
    const copy = await dialog.findByRole("button", { name: "Copiar imagen" });
    expect(write).not.toHaveBeenCalled();
    write.mockRejectedValueOnce(new DOMException("Denied", "NotAllowedError"));
    fireEvent.click(copy);
    await dialog.findByText("No pudimos copiar la imagen. Descarga el PNG o vuelve a intentarlo.");
    expect(dialog.getByRole("button", { name: "Descargar PNG" })).toBeTruthy();
    expect(dialog.getByRole("tab", { name: /Historia/, selected: true })).toBeTruthy();
    let finishWrite!: () => void;
    write.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishWrite = resolve;
      }),
    );
    fireEvent.click(copy);
    fireEvent.click(copy);
    expect(screen.queryByText("Imagen copiada.")).toBeNull();
    await act(async () => finishWrite());
    await screen.findByText("Imagen copiada.");
    expect(write).toHaveBeenCalledTimes(2);
    expect(write.mock.lastCall?.[0]).toEqual([
      expect.objectContaining({
        data: { "image/png": expect.objectContaining({ type: "image/png", size: 3 }) },
      }),
    ]);
    expect(writeText).not.toHaveBeenCalled();
    expect(png).toHaveBeenCalledTimes(2);
  });

  it("keeps the download fallback when the clipboard cannot write PNG", async () => {
    vi.stubEnv("SSR", false);
    stubImageUrls();
    stubPngClipboard(false);
    vi.spyOn(browserSdkClient().publicPortal, "getResultGraphic").mockResolvedValue(
      new Uint8Array([1]),
    );
    const dialog = await open(async () => ({
      status: "ready",
      data: { result: publicResultFixture, socialPreview: true },
    }));
    await dialog.findByRole("button", { name: "Descargar PNG" });
    expect(dialog.queryByRole("button", { name: "Copiar imagen" })).toBeNull();
  });

  it("uses the configured portal language for a two-leg story, file and caption", async () => {
    vi.stubEnv("SSR", false);
    const revoked = stubImageUrls();
    const png = vi
      .spyOn(browserSdkClient().publicPortal, "getResultGraphic")
      .mockResolvedValue(new Uint8Array([1, 2]));
    const share = vi.fn().mockResolvedValue(undefined);
    const { write, writeText } = stubPngClipboard();
    vi.stubGlobal("navigator", {
      ...navigator,
      canShare: () => true,
      share,
      clipboard: { write, writeText },
    });
    const dialog = await open(async () => ({
      status: "ready",
      data: { result: publicResultFixture, socialPreview: true },
    }));
    await dialog.findByRole("img", { name: /Partido 1/ });
    expect(dialog.queryByRole("button", { name: "Copiar imagen" })).toBeNull();
    expect(dialog.queryAllByRole("button", { name: /Inglés|Español/ })).toHaveLength(0);
    let resolveStory!: (bytes: Uint8Array<ArrayBuffer>) => void;
    png.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveStory = resolve;
      }),
    );
    fireEvent.click(dialog.getByRole("tab", { name: /Historia/ }));
    await dialog.findByRole("status");
    expect(dialog.queryByRole("img")).toBeNull();
    expect(
      dialog.queryByRole("button", {
        name: /Ampliar imagen|Compartir imagen|Copiar imagen|Copiar texto|Descargar PNG/,
      }),
    ).toBeNull();
    expect(revoked).toHaveBeenCalledTimes(1);
    resolveStory(new Uint8Array([3, 4]));
    expect(
      await dialog.findByRole("img", { name: /Partido 1.*2–1.*Partido 2.*0–3/ }),
    ).toHaveProperty("lang", "es");
    expect(png).toHaveBeenLastCalledWith(
      portalRefFixture,
      publicResultFixture.ref,
      { locale: "es", format: "story", v: publicResultFixture.version },
      expect.anything(),
    );
    expect(share).not.toHaveBeenCalled();
    expect(writeText).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByRole("button", { name: "Compartir imagen" }));
    expect(share).toHaveBeenCalledWith(
      expect.objectContaining({
        url: publicResultFixture.url,
        text: expect.stringMatching(/Partido 1.*Partido 2/),
        files: [expect.objectContaining({ name: expect.stringMatching(/-es-story\.png$/) })],
      }),
    );
    fireEvent.click(dialog.getByRole("button", { name: "Copiar texto" }));
    await screen.findByText("Texto copiado.");
    expect(writeText.mock.lastCall?.[0]).toContain("Partido 2 · Atlético Norte 0–3 Real Sur");
    fireEvent.click(dialog.getByRole("button", { name: "Copiar enlace" }));
    await screen.findByText("Enlace copiado");
    let finishCopy!: () => void;
    writeText.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishCopy = resolve;
      }),
    );
    fireEvent.click(dialog.getByRole("button", { name: "Copiar texto" }));
    fireEvent.click(dialog.getByRole("tab", { name: /Publicación/ }));
    await dialog.findByRole("img", { name: /Partido 1/ });
    await act(async () => finishCopy());
    expect(screen.queryByText("Texto copiado.")).toBeNull();
  });

  it("waits for an explicit champion action and shares the title from the cover, not a standings guess", async () => {
    vi.stubEnv("SSR", false);
    stubImageUrls();
    const graphic = {
      competitionName: "Liga Norte",
      ref: "public-ref",
      version: "a".repeat(64),
      url: "https://futrob.app/liga/copa",
      champion: { name: "Real Sur", crestUrl: null },
    };
    const png = vi
      .spyOn(browserSdkClient().publicPortal, "getChampionGraphic")
      .mockResolvedValue(new Uint8Array([1, 2, 3]));
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    await renderEs(
      <QueryClientProvider client={new QueryClient()}>
        <PortalCoverView
          portalRef={portalRefFixture}
          competition={{
            ...publicCompetitionFixture,
            status: "finished",
            championName: "Real Sur",
          }}
          championGraphic={graphic}
          standings={publicStandingsFixture}
          calendar={{ timeZone: "America/Lima", entries: publicCalendarFixture }}
        />
      </QueryClientProvider>,
    );
    expect(png).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Compartir campeón.*Real Sur/ }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(await dialog.findByRole("img", { name: /Campeón.*Real Sur.*Liga Norte/ })).toBeTruthy();
    expect(png).toHaveBeenCalledWith(
      portalRefFixture,
      graphic.ref,
      { locale: "es", format: "feed", v: graphic.version },
      expect.anything(),
    );
    fireEvent.click(dialog.getByRole("button", { name: "Copiar enlace" }));
    expect(await screen.findByText("Enlace copiado")).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith(graphic.url);
    fireEvent.click(dialog.getByRole("button", { name: "Copiar texto" }));
    expect(await screen.findByText("Texto copiado.")).toBeTruthy();
    expect(writeText).toHaveBeenLastCalledWith("Campeón: Real Sur · Liga Norte\n\n" + graphic.url);
    expect(png).toHaveBeenCalledTimes(1);
  });

  async function openStandings({
    singlePage = false,
    thirdPage = false,
    teamRefs = false,
    sharing,
  }: {
    singlePage?: boolean;
    thirdPage?: boolean;
    teamRefs?: boolean;
    sharing?: Pick<Navigator, "share" | "canShare">;
  } = {}) {
    vi.stubEnv("SSR", false);
    stubImageUrls();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, ...sharing, clipboard: { writeText } });
    const png = vi
      .spyOn(browserSdkClient().publicPortal, "getStandingsGraphic")
      .mockResolvedValue(new Uint8Array([1, 2, 3]));
    const ref = "a".repeat(22),
      v = "b".repeat(64);
    const graphic = {
      ref,
      competitionName: "Liga Norte",
      versions: singlePage ? [v] : [v, "c".repeat(64), ...(thirdPage ? ["d".repeat(64)] : [])],
      url: "https://futrob.app/liga/copa/standings#table-" + ref,
    };
    const group = {
      stageKind: "groups" as const,
      groupLabel: "A",
      qualifyingSpots: 1,
      rows: [
        publicStandingsFixture.rows[0]!,
        { ...publicStandingsFixture.rows[1]!, points: -3, pointsDeducted: 3 },
        ...(singlePage ? [3, 4, 5] : thirdPage ? [3, 4, 5, 6, 7, 8, 9, 10, 11] : [3, 4, 5, 6]).map(
          (position) => ({
            ...publicStandingsFixture.rows[0]!,
            position,
            teamName: "Club " + position,
          }),
        ),
      ],
    };
    const standings = {
      ...publicStandingsFixture,
      tables: [
        {
          ...group,
          graphic,
          rows: teamRefs
            ? group.rows.map((row, i) => ({
                ...row,
                teamName: i === 5 ? group.rows[0]!.teamName : row.teamName,
                teamRef: "club-" + i,
              }))
            : group.rows,
        },
        { ...group, groupLabel: "B", rows: [] },
      ],
    };
    const readStandings = vi
      .fn<ReadStandings>()
      .mockResolvedValue({ status: "ready", data: { standings } });
    await renderEs(
      <QueryClientProvider client={createAppQueryClient()}>
        <PortalStandingsView
          portalRef={portalRefFixture}
          standings={standings}
          readStandings={readStandings}
        />
      </QueryClientProvider>,
    );
    expect(screen.queryByRole("button", { name: /Compartir tabla.*B/ })).toBeNull();
    expect(png).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Compartir tabla.*Grupo A/ }));
    const dialog = within(await screen.findByRole("dialog"));
    // Let the dialog finish its initial focus before switching auto-activating tabs.
    const feed = dialog.getByRole("tab", { name: /Publicación/ });
    await waitFor(() => expect(document.activeElement).toBe(feed));
    return { dialog, png, ref, v, writeText, graphic, readStandings, standings };
  }

  it("keeps a direct link to the second group without any graphics", async () => {
    const tables = ["A", "B"].map((label) => ({
      stageKind: "groups" as const,
      groupLabel: label,
      qualifyingSpots: null,
      rows: publicStandingsFixture.rows,
      tableRef: label.repeat(22),
    }));
    await renderEs(<PortalStandingsView standings={{ ...publicStandingsFixture, tables }} />);
    expect(document.getElementById("table-" + "B".repeat(22))?.textContent).toContain("Grupo B");
    expect(screen.queryByRole("button", { name: /Compartir tabla/ })).toBeNull();
  });

  it("shares one eligible group with the published order, net points and deduction in its description", async () => {
    const { dialog, png, ref, v, writeText, graphic } = await openStandings();
    expect(
      await dialog.findByRole("img", {
        name: /Liga Norte.*Grupo A.*Atlético Norte.*Real Sur.*-3.*3 puntos descontados/,
      }),
    ).toBeTruthy();
    expect(png).toHaveBeenCalledWith(
      portalRefFixture,
      ref,
      { locale: "es", format: "feed", v },
      expect.anything(),
    );
    fireEvent.click(dialog.getByRole("button", { name: "Copiar texto" }));
    expect(await screen.findByText("Texto copiado.")).toBeTruthy();
    const caption = writeText.mock.lastCall?.[0];
    expect(caption).toContain("Grupo A");
    expect(caption).toContain("Pts -3 · 3 puntos descontados");
    expect(caption).toContain(" · PJ ");
    expect(caption).toContain("\n5. Club 5");
    expect(caption).not.toContain("Club 6");
    expect(caption.endsWith(graphic.url)).toBe(true);
    expect(dialog.getByRole("combobox", { name: "Posiciones" })).toBeTruthy();
    expect(png).toHaveBeenCalledTimes(1);
  });

  it("keeps withdrawn Swiss teams and a zero Buchholz score in English standings text", async () => {
    await loadCatalog("en");
    const caption = standingsCaption(
      {
        competitionName: "Liga Norte",
        updatedAt: "2026-11-03T03:00:00.000Z",
        stageKind: "swiss",
        groupLabel: null,
        rows: [{ ...publicStandingsFixture.rows[0]!, buchholz: 0, withdrawn: true }],
        url: "https://futrob.app/liga/copa/standings",
      },
      createTranslator("en"),
    );
    expect(caption).toContain("Swiss stage");
    expect(caption).toContain("1. Atlético Norte · Withdrawn · P 1 · Buchholz 0 · Pts 3");
    expect(caption).not.toContain(" · GD ");
  });

  it("copies the whole group in order with one link and offers the same text when clipboard access fails", async () => {
    const { dialog, png, graphic, writeText } = await openStandings({ thirdPage: true });
    fireEvent.click(
      await dialog.findByRole("button", { name: "Preparar todas las páginas en ZIP" }),
    );
    const archive = within(await screen.findByRole("dialog", { name: "Tabla completa · Grupo A" }));
    const copy = await archive.findByRole("button", { name: "Copiar tabla" });
    expect(writeText).not.toHaveBeenCalled();
    writeText.mockRejectedValueOnce(new Error("Blocked"));
    fireEvent.click(copy);
    const field = await archive.findByRole<HTMLTextAreaElement>("textbox", {
      name: /Selecciona y copia el texto/,
    });
    const caption = writeText.mock.lastCall?.[0];
    expect(caption).toMatch(/Liga Norte.*\nGrupo A\nActualizada/);
    expect(caption).toContain("Pts -3 · 3 puntos descontados");
    expect(
      caption
        .split("\n")
        .filter((line: string) => /^\d+\. /.test(line))
        .map((line: string) => parseInt(line, 10)),
    ).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(caption.split(graphic.url)).toHaveLength(2);
    expect(caption.endsWith("\n\n" + graphic.url)).toBe(true);
    expect(field.value).toBe(caption);
    expect(field.readOnly).toBe(true);
    expect(field.lang).toBe("es");
    expect(document.activeElement).toBe(field);
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, caption.length]);
    fireEvent.click(copy);
    await screen.findByText("Tabla copiada.");
    expect(archive.queryByRole("textbox")).toBeNull();
    expect(writeText).toHaveBeenLastCalledWith(caption);
    expect(png).toHaveBeenCalledTimes(3);
    fireEvent.click(archive.getByRole("button", { name: "Cerrar" }));
    fireEvent.click(await dialog.findByRole("button", { name: "Copiar texto" }));
    await screen.findByText("Texto copiado.");
    expect(writeText.mock.lastCall?.[0]).not.toContain("Club 6");
  });

  it("prepares one group ZIP on demand, reuses the preview and resumes the missing page", async () => {
    const { dialog, png, ref, graphic } = await openStandings({ thirdPage: true });
    await dialog.findByRole("img");
    fireEvent.click(dialog.getByRole("tab", { name: /Historia/ }));
    const prepare = await dialog.findByRole("button", {
      name: "Preparar todas las páginas en ZIP",
    });
    expect(png).toHaveBeenCalledTimes(2);
    png
      .mockResolvedValueOnce(new Uint8Array([4, 5]))
      .mockRejectedValueOnce(futrobApiError(429, "api.rate_limited", { retryAfterSeconds: 37 }));
    const objects = vi.spyOn(URL, "createObjectURL");
    fireEvent.click(prepare);
    const archive = within(await screen.findByRole("dialog", { name: "Tabla completa · Grupo A" }));
    const resume = await archive.findByRole("button", { name: "Reanudar" });
    expect(archive.queryByRole("button", { name: /Descargar ZIP|Copiar tabla/ })).toBeNull();
    expect(png).toHaveBeenCalledTimes(4);
    expect(archive.getByRole("alert").textContent).toContain("37 s");
    fireEvent.click(resume);
    const download = await archive.findByRole("button", { name: "Descargar ZIP" });
    expect(download.getAttribute("download")).toBe("futrob-" + ref + "-es-story.zip");
    const file = objects.mock.lastCall?.[0] as File;
    expect(file.type).toBe("application/zip");
    const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(file);
    });
    expect(unzipSync(new Uint8Array(buffer))).toEqual({
      [`futrob-${ref}-es-story-01.png`]: new Uint8Array([1, 2, 3]),
      [`futrob-${ref}-es-story-02.png`]: new Uint8Array([4, 5]),
      [`futrob-${ref}-es-story-03.png`]: new Uint8Array([1, 2, 3]),
    });
    expect(png.mock.calls.slice(2).map(([portal, group, query]) => [portal, group, query])).toEqual(
      [1, 2, 2].map((i) => [
        portalRefFixture,
        ref,
        { locale: "es", format: "story", v: graphic.versions[i] },
      ]),
    );
    fireEvent.click(archive.getByRole("button", { name: "Cerrar" }));
    expect(await dialog.findByRole("tab", { name: /Historia/, selected: true })).toBeTruthy();
  });

  it("offers the ordered PNGs with the group's link only on request and keeps the ZIP after dismissal or failure", async () => {
    const share = vi
      .fn<Navigator["share"]>()
      .mockRejectedValueOnce(new DOMException("Dismissed", "AbortError"))
      .mockRejectedValueOnce(new Error("Unavailable"))
      .mockResolvedValue(undefined);
    const canShare = vi.fn<Navigator["canShare"]>(() => true);
    const { dialog, png, ref, graphic } = await openStandings({ sharing: { share, canShare } });
    fireEvent.click(await dialog.findByRole("button", { name: "Todas las páginas" }));
    const archive = within(await screen.findByRole("dialog", { name: "Tabla completa · Grupo A" }));
    const send = await archive.findByRole("button", { name: "Compartir imágenes" });
    const download = archive.getByRole("button", { name: "Descargar ZIP" });
    expect(share).not.toHaveBeenCalled();
    fireEvent.click(send);
    expect(share).toHaveBeenCalledTimes(1);
    const payload = share.mock.calls[0]![0]!;
    expect(canShare).toHaveBeenCalledWith(payload);
    expect(payload).toMatchObject({
      title: graphic.competitionName,
      url: graphic.url,
      text: expect.stringMatching(/Liga Norte.*Grupo A.*Actualizada/),
    });
    expect(payload.files?.map((f) => [f.name, f.type])).toEqual(
      ["01", "02"].map((n) => [`futrob-${ref}-es-feed-${n}.png`, "image/png"]),
    );
    await archive.findByText("Se canceló el envío.");
    fireEvent.click(send);
    await archive.findByText(/No pudimos compartir las imágenes/);
    expect(archive.getByRole("button", { name: "Descargar ZIP" })).toBe(download);
    await act(async () => {
      fireEvent.click(send);
    });
    expect(share).toHaveBeenCalledTimes(3);
    expect(archive.queryByText(/No pudimos compartir/)).toBeNull();
    expect(png).toHaveBeenCalledTimes(2);
  });

  it("keeps one public link in the message when a device cannot attach a URL to files", async () => {
    const canShare = vi.fn<Navigator["canShare"]>(
      (data) => !!data?.files && !data.url && !data.title,
    );
    const share = vi.fn<Navigator["share"]>().mockResolvedValue(undefined);
    const { dialog, graphic, png } = await openStandings({ sharing: { share, canShare } });
    const send = await dialog.findByRole("button", { name: "Compartir imagen" });
    expect(share).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(send);
    });
    const payload = share.mock.calls[0]![0]!;
    expect(canShare).toHaveBeenCalledWith(payload);
    expect(canShare(payload)).toBe(true);
    expect(payload.text).toContain("Atlético Norte");
    expect(payload.text?.split(graphic.url)).toHaveLength(2);
    expect(payload.text?.endsWith(graphic.url)).toBe(true);
    expect(payload.files).toHaveLength(1);
    expect(png).toHaveBeenCalledTimes(1);
  });

  it("sends only the selected PNG when metadata is refused and leaves copying to the user", async () => {
    const share = vi
      .fn<Navigator["share"]>()
      .mockRejectedValue(new DOMException("Dismissed", "AbortError"));
    const canShare = (data?: ShareData) => !!data?.files && Object.keys(data).length === 1;
    const { dialog, writeText, graphic } = await openStandings({ sharing: { share, canShare } });
    const send = await dialog.findByRole("button", { name: "Compartir imagen" });
    expect(dialog.getByText(/Solo se enviará la imagen/)).toBeTruthy();
    fireEvent.click(send);
    await dialog.findByText("Se canceló el envío.");
    expect(share).toHaveBeenCalledTimes(1);
    expect(share).toHaveBeenCalledWith({ files: [expect.objectContaining({ type: "image/png" })] });
    expect(writeText).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByRole("button", { name: "Copiar enlace" }));
    await screen.findByText("Enlace copiado");
    expect(writeText).toHaveBeenCalledWith(graphic.url);
  });

  it("keeps all ordered attachments and the ZIP when the device shares files alone", async () => {
    const share = vi.fn<Navigator["share"]>().mockResolvedValue(undefined);
    const canShare = (data?: ShareData) => !!data?.files && !data.text && !data.url && !data.title;
    const { dialog, ref } = await openStandings({ sharing: { share, canShare } });
    fireEvent.click(await dialog.findByRole("button", { name: "Todas las páginas" }));
    const archive = within(await screen.findByRole("dialog", { name: "Tabla completa · Grupo A" }));
    await archive.findByRole("button", { name: "Descargar ZIP" });
    expect(share).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(archive.getByRole("button", { name: "Compartir imágenes" }));
    });
    const data = share.mock.calls[0]![0]!;
    expect(Object.keys(data)).toEqual(["files"]);
    expect(data.files?.map((file) => file.name)).toEqual(
      ["01", "02"].map((n) => `futrob-${ref}-es-feed-${n}.png`),
    );
    expect(archive.getByRole("button", { name: "Descargar ZIP" })).toBeTruthy();
  });

  it("rechecks the page on return before allowing another share and discards withdrawn images", async () => {
    const share = vi
      .fn<Navigator["share"]>()
      .mockRejectedValue(new DOMException("Dismissed", "AbortError"));
    const { dialog, png } = await openStandings({ sharing: { share, canShare: () => true } });
    fireEvent.click(await dialog.findByRole("button", { name: "Todas las páginas" }));
    const name = "Tabla completa · Grupo A";
    const archive = within(await screen.findByRole("dialog", { name }));
    fireEvent.click(await archive.findByRole("button", { name: "Compartir imágenes" }));
    await archive.findByText("Se canceló el envío.");
    let finish!: (value: Uint8Array<ArrayBuffer>) => void;
    png.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    fireEvent(window, new Event("visibilitychange"));
    await archive.findByText("Comprobando la tabla…");
    expect(
      archive.queryByRole("button", { name: /Compartir imágenes|Descargar ZIP|Copiar tabla/ }),
    ).toBeNull();
    finish(new Uint8Array([1, 2, 3]));
    await archive.findByRole("button", { name: "Compartir imágenes" });
    expect(archive.getByText("Se canceló el envío.")).toBeTruthy();
    expect(png).toHaveBeenCalledTimes(3);
    png.mockRejectedValueOnce(futrobApiError(404, "public_portal.competition_not_found"));
    fireEvent(window, new Event("visibilitychange"));
    await dialog.findByText("La tabla cambió o dejó de estar disponible. Actualiza la página.");
    expect(screen.queryByRole("dialog", { name })).toBeNull();
    expect(share).toHaveBeenCalledTimes(1);
  });

  it("keeps the ZIP when the browser only accepts one file", async () => {
    const share = vi.fn<Navigator["share"]>();
    const canShare = (data?: ShareData) => data?.files?.length === 1;
    const { dialog } = await openStandings({ sharing: { share, canShare } });
    fireEvent.click(await dialog.findByRole("button", { name: "Todas las páginas" }));
    const archive = within(await screen.findByRole("dialog", { name: "Tabla completa · Grupo A" }));
    await archive.findByRole("button", { name: "Descargar ZIP" });
    expect(archive.queryByRole("button", { name: "Compartir imágenes" })).toBeNull();
    expect(share).not.toHaveBeenCalled();
  });

  it("aborts the outstanding ZIP page on cancel and withdraws all exports on a stale version", async () => {
    const { dialog, png } = await openStandings();
    const button = await dialog.findByRole("button", { name: "Preparar todas las páginas en ZIP" });
    let started!: (signal: AbortSignal) => void;
    const pending = new Promise<AbortSignal>((resolve) => {
      started = resolve;
    });
    png.mockImplementationOnce(
      (_portal, _ref, _query, options) =>
        new Promise((_resolve, reject) => {
          const signal = options!.signal!;
          signal.addEventListener("abort", () => reject(signal.reason), { once: true });
          started(signal);
        }),
    );
    fireEvent.click(button);
    const archive = within(await screen.findByRole("dialog", { name: "Tabla completa · Grupo A" }));
    const signal = await pending;
    fireEvent.click(archive.getByRole("button", { name: "Cancelar" }));
    await dialog.findByRole("img");
    expect(signal.aborted).toBe(true);
    png.mockRejectedValueOnce(futrobApiError(404, "public_portal.competition_not_found"));
    fireEvent.click(button);
    await dialog.findByText("La tabla cambió o dejó de estar disponible. Actualiza la página.");
    expect(screen.queryByRole("dialog", { name: "Tabla completa · Grupo A" })).toBeNull();
    expect(dialog.queryByRole("img")).toBeNull();
    expect(
      dialog.queryByRole("button", { name: /ZIP|Descargar PNG|Copiar texto|Copiar tabla/ }),
    ).toBeNull();
  });

  it("rechecks only on demand and exports all rows of the selected group, retaining the page on return", async () => {
    const render = vi
      .spyOn(standingsPoster, "renderStandingsPoster")
      .mockResolvedValue(new Uint8Array([1]));
    const { dialog, png, writeText, readStandings, standings, graphic } = await openStandings({
      thirdPage: true,
    });
    await dialog.findByRole("img");
    fireEvent.click(dialog.getByRole("tab", { name: /Historia/ }));
    const single = await dialog.findByRole("button", { name: "Imagen única" });
    expect(readStandings).not.toHaveBeenCalled();
    fireEvent.click(single);
    const full = within(await screen.findByRole("dialog", { name: "Tabla completa" }));
    await full.findByRole("img", {
      name: /Grupo A.*Atlético Norte.*-3.*3 puntos descontados.*Club 11/,
    });
    expect(render.mock.calls[0]![0]).toMatchObject({ format: "story", table: standings.tables[0] });
    fireEvent.click(full.getByRole("button", { name: "Copiar texto" }));
    await screen.findByText("Texto copiado.");
    const caption = writeText.mock.lastCall?.[0];
    expect(caption).toContain("11. Club 11");
    expect(caption).not.toContain("Grupo B");
    expect(caption.split(graphic.url)).toHaveLength(2);
    fireEvent.click(full.getByRole("tab", { name: /Publicación/ }));
    await full.findByRole("button", { name: "Descargar PNG" });
    expect(render.mock.calls.map(([input]) => input.format)).toEqual(["story", "feed"]);
    expect(png).toHaveBeenCalledTimes(2);
    fireEvent.click(full.getByRole("button", { name: "Cerrar" }));
    await dialog.findByRole("tab", { name: /Historia/, selected: true });
    expect(dialog.getByRole("combobox").textContent).toContain("1–5");
  });

  it("loads verified standings crests by reference once per dialog, including namesakes on different pages", async () => {
    const render = vi
      .spyOn(standingsPoster, "renderStandingsPoster")
      .mockResolvedValue(new Uint8Array([1]));
    const load = vi.spyOn(portalReads, "getPublicStandingsCrests");
    const { dialog, graphic, standings } = await openStandings({ teamRefs: true });
    const badge = buildEaClubCrestUrl("fc26", "123")!;
    vi.stubGlobal(
      "Image",
      class {
        naturalWidth = 256;
        naturalHeight = 256;
        onload?: () => void;
        set src(value: string) {
          if (value === badge + "?origin=" + encodeURIComponent(window.location.origin))
            this.onload?.();
        }
      },
    );
    load.mockResolvedValue({
      status: "ready",
      data: graphic.versions.map((version, page) => ({
        version,
        badges: standings.tables[0]!.rows.slice(
          page * STANDINGS_GRAPHIC_PAGE_SIZE,
          (page + 1) * STANDINGS_GRAPHIC_PAGE_SIZE,
        ).map((row) => ({
          ref: row.teamRef!,
          crestUrl: row.teamRef === "club-5" ? badge : null,
        })),
      })),
    });
    const single = await dialog.findByRole("button", { name: "Imagen única" });
    expect(load).not.toHaveBeenCalled();
    fireEvent.click(single);
    const full = within(await screen.findByRole("dialog", { name: "Tabla completa" }));
    await full.findByRole("button", { name: "Descargar PNG" });
    expect(load.mock.calls.map(([call]) => call.data)).toEqual([
      { ...portalRefFixture, tableRef: graphic.ref },
    ]);
    const { crests } = render.mock.calls[0]![0];
    expect(crests[0]).toBeNull();
    expect(crests[5]).toBeInstanceOf(Image);
    fireEvent.click(full.getByRole("tab", { name: /Historia/ }));
    await waitFor(() => expect(render).toHaveBeenCalledTimes(2));
    expect(load).toHaveBeenCalledTimes(1);
    expect(render.mock.calls[1]![0].crests[5]).toBe(crests[5]);
    load.mockResolvedValue({ status: "not_found" });
    fireEvent(window, new Event("visibilitychange"));
    await screen.findByText("La tabla cambió o dejó de estar disponible. Actualiza la página.");
    expect(screen.queryByRole("button", { name: "Descargar PNG" })).toBeNull();
  });

  it.each(["team", "version", "length"])(
    "rejects a mismatched %s on the last page of a crest batch after retry",
    async (mismatch) => {
      const render = vi.spyOn(standingsPoster, "renderStandingsPoster");
      const { dialog, graphic } = await openStandings({ teamRefs: true });
      vi.spyOn(portalReads, "getPublicStandingsCrests")
        .mockResolvedValueOnce({ status: "error" })
        .mockResolvedValue({
          status: "ready",
          data: [
            {
              version: graphic.versions[0]!,
              badges: [0, 1, 2, 3, 4].map((i) => ({ ref: "club-" + i, crestUrl: null })),
            },
            {
              version: mismatch === "version" ? "f".repeat(64) : graphic.versions[1]!,
              badges:
                mismatch === "length"
                  ? []
                  : [{ ref: mismatch === "team" ? "club-0" : "club-5", crestUrl: null }],
            },
          ],
        });
      fireEvent.click(await dialog.findByRole("button", { name: "Imagen única" }));
      fireEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
      await screen.findByText("La tabla cambió o dejó de estar disponible. Actualiza la página.");
      expect(render).not.toHaveBeenCalled();
    },
  );

  it("retries a failed standings read and removes the full image if another page changes", async () => {
    const render = vi
      .spyOn(standingsPoster, "renderStandingsPoster")
      .mockResolvedValue(new Uint8Array([1]));
    const { dialog, readStandings, standings, graphic } = await openStandings();
    readStandings.mockResolvedValueOnce({ status: "error" });
    fireEvent.click(await dialog.findByRole("button", { name: "Imagen única" }));
    const full = within(await screen.findByRole("dialog", { name: "Tabla completa" }));
    fireEvent.click(await full.findByRole("button", { name: "Reintentar" }));
    await full.findByRole("button", { name: "Descargar PNG" });
    const changed = {
      ...standings.tables[0]!,
      graphic: { ...graphic, versions: [graphic.versions[0]!, "f".repeat(64)] },
    };
    readStandings.mockResolvedValue({
      status: "ready",
      data: { standings: { ...standings, tables: [changed] } },
    });
    fireEvent(window, new Event("visibilitychange"));
    await screen.findByText("La tabla cambió o dejó de estar disponible. Actualiza la página.");
    expect(
      screen.queryByRole("button", { name: /Descargar PNG|Copiar texto|Imagen única/ }),
    ).toBeNull();
    expect(render).toHaveBeenCalledTimes(1);
  });

  it("omits both page controls for a single standings image", async () => {
    const { dialog, png } = await openStandings({ singlePage: true });
    await dialog.findByRole("img");
    expect(dialog.queryByRole("button", { name: /ZIP|Copiar tabla|Imagen única/ })).toBeNull();
    fireEvent.click(await dialog.findByRole("button", { name: "Ampliar imagen" }));
    const viewer = within(await screen.findByRole("dialog", { name: "Vista ampliada" }));
    expect(viewer.queryByRole("button", { name: /Página anterior|Página siguiente/ })).toBeNull();
    fireEvent.click(viewer.getByRole("button", { name: "Cerrar" }));
    await dialog.findByRole("button", { name: "Ampliar imagen" });
    expect(dialog.queryByRole("combobox")).toBeNull();
    expect(png).toHaveBeenCalledTimes(1);
  });

  it("turns pages in the enlarged standings and returns to the matching story and caption", async () => {
    const { dialog, png, ref, graphic, writeText } = await openStandings();
    await dialog.findByRole("img");
    fireEvent.click(dialog.getByRole("tab", { name: /Historia/ }));
    fireEvent.click(await dialog.findByRole("button", { name: "Ampliar imagen" }));
    const viewer = within(await screen.findByRole("dialog", { name: "Vista ampliada" }));
    expect(viewer.getByText("Página 1 de 2")).toBeTruthy();
    fireEvent.click(viewer.getByRole("button", { name: "Página anterior" }));
    expect(png).toHaveBeenCalledTimes(2);
    fireEvent.click(viewer.getByRole("button", { name: "Tamaño real" }));
    let resolvePage!: (bytes: Uint8Array<ArrayBuffer>) => void;
    png.mockReturnValueOnce(
      new Promise((resolve) => {
        resolvePage = resolve;
      }),
    );
    fireEvent.click(viewer.getByRole("button", { name: "Página siguiente" }));
    await viewer.findByText("Preparando la vista previa…");
    expect(viewer.queryByRole("img")).toBeNull();
    expect(png).toHaveBeenLastCalledWith(
      portalRefFixture,
      ref,
      { locale: "es", format: "story", v: graphic.versions[1] },
      expect.anything(),
    );
    resolvePage(new Uint8Array([4, 5, 6]));
    const page = await viewer.findByRole("img", { name: /Grupo A.*Club 6/ });
    expect(page.getAttribute("src")).toBe("blob:preview");
    expect(viewer.getByText("Página 2 de 2")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Descargar PNG" })).toBeNull();
    expect(viewer.getByRole("button", { name: "Tamaño real" })).toBeTruthy();
    fireEvent.click(viewer.getByRole("button", { name: "Página siguiente" }));
    fireEvent.click(viewer.getByRole("button", { name: "Cerrar" }));
    expect(await dialog.findByRole("tab", { name: /Historia/, selected: true })).toBeTruthy();
    expect(dialog.getByRole("combobox").textContent).toContain("Posiciones 6");
    fireEvent.click(dialog.getByRole("button", { name: "Copiar texto" }));
    await screen.findByText("Texto copiado.");
    expect(writeText.mock.lastCall?.[0]).toContain("Club 6");
    expect(writeText.mock.lastCall?.[0]).not.toContain("Club 5");
    expect(png).toHaveBeenCalledTimes(3);
  });

  it("offers retry in the viewer and withdraws it if the table version is denied", async () => {
    const { dialog, png } = await openStandings();
    fireEvent.click(await dialog.findByRole("button", { name: "Ampliar imagen" }));
    const viewer = within(await screen.findByRole("dialog", { name: "Vista ampliada" }));
    png
      .mockRejectedValueOnce(new Error("offline"))
      .mockRejectedValueOnce(futrobApiError(404, "public_portal.competition_not_found"));
    fireEvent.click(viewer.getByRole("button", { name: "Página siguiente" }));
    fireEvent.click(await viewer.findByRole("button", { name: "Reintentar" }));
    await dialog.findByText("La tabla cambió o dejó de estar disponible. Actualiza la página.");
    expect(screen.queryByRole("dialog", { name: "Vista ampliada" })).toBeNull();
    expect(
      dialog.queryByRole("button", { name: /Descargar PNG|Copiar texto|Ampliar imagen/ }),
    ).toBeNull();
    expect(png).toHaveBeenCalledTimes(3);
  });

  it("offers a localized kickoff in both views without presenting it as a score", async () => {
    vi.stubEnv("SSR", false);
    stubImageUrls();
    const fixture = {
      ref: "f".repeat(22),
      version: "1".repeat(64),
      competitionName: "Liga Norte",
      stageKind: "league",
      roundNumber: 2,
      scheduledStartAt: "2099-08-02T03:30:00Z",
      timeZone: "America/Lima",
      url: "https://futrob.app/liga/copa/calendar",
      home: publicResultFixture.home,
      away: publicResultFixture.away,
    } as const;
    const entries = [
      {
        roundNumber: 2,
        scheduledStartAt: fixture.scheduledStartAt,
        status: "scheduled" as const,
        homeTeamName: fixture.home.name,
        awayTeamName: fixture.away.name,
        score: null,
        fixtureRef: fixture.ref,
      },
    ];
    const readFixture = vi.fn(async () => ({ status: "ready", data: { fixture } }) as const);
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    const png = vi
      .spyOn(browserSdkClient().publicPortal, "getFixtureGraphic")
      .mockResolvedValue(new Uint8Array([1, 2, 3]));
    await renderIn(
      "en",
      <QueryClientProvider client={new QueryClient()}>
        <PortalCalendarView
          calendar={{ timeZone: fixture.timeZone, entries }}
          sharing={{
            portalRef: portalRefFixture,
            readResult: async () => ({ status: "not_found" }),
            readFixture,
          }}
        />
      </QueryClientProvider>,
    );
    const trigger = () => screen.getByRole("button", { name: /Share fixture/ });
    expect(trigger()).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Share result/ })).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Agenda" }));
    expect(readFixture).not.toHaveBeenCalled();
    expect(png).not.toHaveBeenCalled();
    fireEvent.click(trigger());
    const dialog = within(await screen.findByRole("dialog"));
    const image = await dialog.findByRole("img", {
      name: /Atlético Norte.*Real Sur.*August 1, 2099.*22:30.*America\/Lima/,
    });
    expect(image.getAttribute("alt")).not.toContain("Official");
    expect(png).toHaveBeenCalledWith(
      portalRefFixture,
      fixture.ref,
      { locale: "en", format: "feed", v: fixture.version },
      expect.anything(),
    );
    fireEvent.click(dialog.getByRole("button", { name: "Copy link" }));
    expect(await screen.findByText("Link copied")).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith(fixture.url);
    fireEvent.click(dialog.getByRole("button", { name: "Copy caption" }));
    expect(await screen.findByText("Caption copied.")).toBeTruthy();
    const caption = writeText.mock.lastCall?.[0];
    expect(caption).toContain("Atlético Norte against Real Sur");
    expect(caption).toMatch(/August 1, 2099.*22:30.*GMT-05:00/);
    expect(caption).toContain("America/Lima");
    expect(caption).not.toContain("Official");
    expect(caption.endsWith(fixture.url)).toBe(true);
    expect(readFixture).toHaveBeenCalledTimes(1);
    expect(image.getAttribute("lang")).toBe("en");
    expect(dialog.queryAllByRole("button", { name: /Spanish|English/ })).toHaveLength(0);
    expect(png).toHaveBeenCalledTimes(1);
  });

  it("does not offer a link or request bytes for a withdrawn result", async () => {
    const png = vi.spyOn(browserSdkClient().publicPortal, "getResultGraphic");
    const dialog = await open(async () => ({ status: "not_found" }));
    expect(await dialog.findByText("Este resultado ya no está disponible.")).toBeTruthy();
    expect(dialog.queryByRole("button", { name: /Copiar enlace|Copiar texto/ })).toBeNull();
    expect(png).not.toHaveBeenCalled();
  });

  it("shows the PNG retry delay and keeps the public link available without resending", async () => {
    vi.stubEnv("SSR", false);
    stubImageUrls();
    const { writeText } = stubPngClipboard();
    const png = vi
      .spyOn(browserSdkClient().publicPortal, "getResultGraphic")
      .mockRejectedValueOnce(futrobApiError(429, "api.rate_limited", { retryAfterSeconds: 37 }))
      .mockRejectedValueOnce(futrobApiError(429, "api.rate_limited"))
      .mockResolvedValue(new Uint8Array([1, 2, 3]));
    const dialog = await open(async () => ({
      status: "ready",
      data: { result: publicResultFixture, socialPreview: true },
    }));
    await dialog.findByText("Espera 37 s antes de volver a preparar la imagen.");
    expect(dialog.queryByRole("button", { name: /Compartir imagen|Descargar PNG/ })).toBeNull();
    fireEvent.click(dialog.getByRole("button", { name: "Copiar enlace" }));
    await screen.findByText("Enlace copiado");
    expect(writeText).toHaveBeenCalledWith(publicResultFixture.url);
    expect(png).toHaveBeenCalledTimes(1);
    fireEvent.click(dialog.getByRole("button", { name: "Reintentar" }));
    await dialog.findByText("Espera un momento antes de volver a preparar la imagen.");
    fireEvent.click(dialog.getByRole("button", { name: "Reintentar" }));
    await dialog.findByRole("button", { name: "Descargar PNG" });
    expect(png).toHaveBeenCalledTimes(3);
  });

  it.each([
    [403, "authorization.forbidden"],
    [404, "public_portal.competition_not_found"],
  ] as const)(
    "removes retry and export actions after a %s graphic response",
    async (status, code) => {
      stubPngClipboard();
      vi.stubEnv("SSR", false);
      vi.spyOn(browserSdkClient().publicPortal, "getResultGraphic").mockRejectedValue(
        futrobApiError(status, code),
      );
      const dialog = await open(async () => ({
        status: "ready",
        data: { result: publicResultFixture, socialPreview: true },
      }));
      expect(await dialog.findByText("Esta imagen ya no está disponible.")).toBeTruthy();
      expect(
        dialog.queryByRole("button", {
          name: /Reintentar|Ampliar imagen|Compartir imagen|Descargar PNG|Copiar imagen|Copiar enlace|Copiar texto/,
        }),
      ).toBeNull();
      expect(dialog.queryByRole("img")).toBeNull();
    },
  );

  it("prepares the selected file, includes both official scores and keeps cancellation local", async () => {
    vi.stubEnv("SSR", false);
    let cancelShare!: () => void;
    const share = vi.fn().mockImplementation(
      () =>
        new Promise<void>((_, reject) => {
          cancelShare = () => reject(new DOMException("Cancelled", "AbortError"));
        }),
    );
    const writeText = vi.fn().mockRejectedValue(new DOMException("Denied", "NotAllowedError"));
    vi.stubGlobal("navigator", {
      ...navigator,
      share,
      canShare: () => true,
      clipboard: { writeText },
    });
    const revoke = stubImageUrls();
    const png = vi
      .spyOn(browserSdkClient().publicPortal, "getResultGraphic")
      .mockResolvedValue(new Uint8Array([1, 2, 3]));
    const dialog = await open(async () => ({
      status: "ready",
      data: { result: publicResultFixture, socialPreview: true },
    }));
    await dialog.findByRole("button", { name: "Compartir imagen" });
    expect(share).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByRole("tab", { name: /Historia/ }));
    const send = await dialog.findByRole("button", { name: "Compartir imagen" });
    send.focus();
    fireEvent.click(send);
    fireEvent.click(send);
    expect(share).toHaveBeenCalledTimes(1);
    await act(async () => cancelShare());
    expect(await dialog.findByText("Se canceló el envío.")).toBeTruthy();
    expect(document.activeElement).toBe(send);
    expect(png).toHaveBeenLastCalledWith(
      portalRefFixture,
      publicResultFixture.ref,
      { locale: "es", format: "story", v: publicResultFixture.version },
      expect.anything(),
    );
    expect(revoke).toHaveBeenCalledWith("blob:preview");
    expect(share).toHaveBeenCalledWith(
      expect.objectContaining({
        url: publicResultFixture.url,
        text: expect.stringMatching(/2–1.*0–3/),
        files: [
          expect.objectContaining({
            type: "image/png",
            name: expect.stringMatching(/es-story\.png$/),
          }),
        ],
      }),
    );
    expect(writeText).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByRole("button", { name: "Copiar enlace" }));
    const link = await dialog.findByDisplayValue(publicResultFixture.url);
    expect(link).toHaveProperty("readOnly", true);
    expect(document.activeElement).toBe(link);
    expect(link).toHaveProperty("selectionStart", 0);
    expect(link).toHaveProperty("selectionEnd", publicResultFixture.url.length);
    const copyLink = dialog.getByRole("button", { name: "Copiar enlace" });
    copyLink.focus();
    fireEvent.click(copyLink);
    await waitFor(() => expect(document.activeElement).toBe(link));
    fireEvent.click(dialog.getByRole("button", { name: "Copiar texto" }));
    const manual = await dialog.findByRole("textbox", { name: /Selecciona y copia el texto/ });
    const caption = writeText.mock.lastCall?.[0];
    expect(caption).toContain(
      "Partido 1 · Atlético Norte 2–1 Real Sur\nPartido 2 · Atlético Norte 0–3 Real Sur",
    );
    expect(caption.split(publicResultFixture.url)).toHaveLength(2);
    expect(caption).not.toContain(publicResultFixture.version);
    expect(manual).toHaveProperty("value", caption);
    expect(manual).toHaveProperty("readOnly", true);
    expect(document.activeElement).toBe(manual);
    expect(manual).toHaveProperty("selectionStart", 0);
    expect(manual).toHaveProperty("selectionEnd", caption.length);
    fireEvent.click(dialog.getByRole("tab", { name: /Publicación/ }));
    expect(dialog.queryByRole("textbox")).toBeNull();
  });
});

describe("calendar and cover", () => {
  beforeEach(() => {
    // TanStack Router scrolls to the destination after a hash navigation. jsdom has no layout.
    if ("scrollIntoView" in Element.prototype) return;
    Object.defineProperty(Element.prototype, "scrollIntoView", {
      configurable: true,
      writable: true,
      value: vi.fn(),
    });
    return () => {
      Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    };
  });

  const firstRound = [
    { ...publicCalendarFixture[0]!, resultRef: "a".repeat(22), resultOrigin: null },
    {
      ...publicCalendarFixture[1]!,
      resultRef: "b".repeat(22),
      status: "official" as const,
      score: [{ homeGoals: 3, awayGoals: 0 }],
      resultOrigin: "walkover" as const,
    },
  ];
  const calendarUrl = "https://futrob.test/liga-norte/cmp_apertura/calendar";
  const roundCalendar = { timeZone: "America/Lima", entries: firstRound };
  const scheduled = [
    { ...publicCalendarFixture[2]!, fixtureRef: "c".repeat(22) },
    { ...publicCalendarFixture[3]!, fixtureRef: "d".repeat(22) },
  ];

  function roundResults(
    entries = firstRound,
    badges: readonly (string | null)[] = [],
    version = "1".repeat(64),
  ) {
    return vi.fn<ResultSharing["readResult"]>().mockImplementation(async (ref) => {
      const index = entries.findIndex((item) => item.resultRef === ref);
      const entry = entries[index]!;
      return {
        status: "ready",
        data: {
          socialPreview: true,
          result: {
            ...publicResultFixture,
            ref,
            version,
            competitionName: "Liga Norte",
            roundNumber: 1,
            home: { name: entry.homeTeamName, crestUrl: badges[2 * index] ?? null },
            away: { name: entry.awayTeamName, crestUrl: badges[2 * index + 1] ?? null },
            score: entry.score!,
            resultOrigin: entry.resultOrigin,
          },
        },
      };
    });
  }

  async function showRound(
    readCalendar: RoundSharing["readCalendar"],
    initialTeam: string | null = null,
    calendar: PortalCalendar = roundCalendar,
    readResult: ResultSharing["readResult"] = async () => ({ status: "not_found" }),
  ) {
    await renderEs(
      <QueryClientProvider client={new QueryClient()}>
        <PortalCalendarView
          calendar={calendar}
          team={initialTeam}
          sharing={{
            portalRef: portalRefFixture,
            readResult,
            round: { competitionName: "Liga Norte", calendarUrl, readCalendar },
          }}
        />
      </QueryClientProvider>,
    );
  }

  it.each([false, true])(
    "shares only the selected stage when semifinal results are official=%s",
    async (official) => {
      const league = "l".repeat(22);
      const playoffs = "p".repeat(22);
      const entries = [
        ...firstRound.map((entry) => ({
          ...entry,
          roundRef: league,
          stageKind: "league" as const,
        })),
        ...scheduled.map((entry, i) => ({
          ...(official ? firstRound[i]! : entry),
          roundNumber: 1,
          roundRef: playoffs,
          stageKind: "playoffs" as const,
          ...(official ? { resultRef: entry.fixtureRef } : {}),
          homeTeamName: i === 0 ? "Atlético Norte" : "Real Sur",
          awayTeamName: i === 0 ? "Deportivo Este" : "Unión Oeste",
        })),
      ];
      const calendar = { ...roundCalendar, entries };
      await showRound(async () => ({ status: "ready", data: { calendar } }), null, calendar);
      const user = userEvent.setup();
      await user.click(screen.getByRole("button", { name: "Liga · Jornada 1" }));
      const picker = within(await screen.findByRole("dialog", { name: "Ir a otra jornada" }));
      const first = picker.getByRole("link", { name: "Liga · Jornada 1" });
      const second = picker.getByRole("link", { name: "Playoffs · Jornada 1" });
      expect(first.textContent).toContain("Liga");
      expect(second.textContent).toContain("Playoffs");
      expect(first.getAttribute("href")).not.toBe(second.getAttribute("href"));
      await user.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      for (const [label, ref, match, other] of [
        ["Liga", league, "Atlético Norte", "Playoffs"],
        ["Playoffs", playoffs, "Real Sur", "Liga · Jornada"],
      ] as const) {
        const trigger = screen.getByRole("button", {
          name: new RegExp("Compartir jornada.*" + label),
        });
        expect(document.getElementById("round-" + ref)?.contains(trigger)).toBe(true);
        fireEvent.click(trigger);
        const dialog = within(await screen.findByRole("dialog"));
        const caption = await dialog.findByRole<HTMLTextAreaElement>("textbox");
        expect(caption.value).toContain(match);
        expect(caption.value).not.toContain(other);
        expect(caption.value).toContain(calendarUrl + "#round-" + ref);
        expect(caption.value).not.toContain(
          ref === league ? "Atlético Norte contra Deportivo Este" : "Atlético Norte 1–0 Real Sur",
        );
        fireEvent.click(dialog.getByRole("button", { name: "Cerrar" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      }
    },
  );

  it("does not offer a round recap for a single score, missing or duplicate references, or an unfinished round", () => {
    const first = firstRound[0]!,
      second = firstRound[1]!;
    for (const entries of [
      [first],
      [first, { ...second, resultRef: undefined }],
      [first, { ...second, resultRef: first.resultRef }],
      [first, { ...second, score: null }],
      [first, publicCalendarFixture[1]!],
    ])
      expect(shareableRound({ roundNumber: 1, entries })).toBe(false);
  });

  it("makes a single round PNG on request with the rechecked legs, then withdraws it on access loss", async () => {
    const revoked = stubImageUrls();
    try {
      const render = vi
        .spyOn(roundPoster, "renderRoundPoster")
        .mockResolvedValue(new Uint8Array([1]));
      const score = [
        { homeGoals: 1, awayGoals: 0 },
        { homeGoals: 0, awayGoals: 2 },
      ];
      const entries = [{ ...firstRound[0]!, score }, firstRound[1]!];
      const read = vi
        .fn<RoundSharing["readCalendar"]>()
        .mockResolvedValueOnce({ status: "ready", data: { calendar: roundCalendar } })
        .mockResolvedValueOnce({
          status: "ready",
          data: { calendar: { ...roundCalendar, entries } },
        })
        .mockResolvedValue({ status: "not_found" });
      const readResult = roundResults(entries);
      await showRound(read, null, roundCalendar, readResult);
      fireEvent.click(screen.getByRole("button", { name: /Compartir jornada/ }));
      const single = await screen.findByRole("button", { name: "Imagen única" });
      expect(render).not.toHaveBeenCalled();
      expect(readResult).not.toHaveBeenCalled();
      fireEvent.click(single);
      const dialog = within(await screen.findByRole("dialog", { name: "Imagen de la jornada" }));
      await dialog.findByRole("button", { name: "Descargar PNG" });
      expect(render.mock.calls.map(([input]) => input.round.entries)).toEqual([entries]);
      expect(render.mock.calls[0]![0]).toMatchObject({
        competitionName: "Liga Norte",
        format: "feed",
        url: calendarUrl + "#round-1",
      });
      fireEvent.click(dialog.getByRole("tab", { name: /Historia/ }));
      await waitFor(() => expect(render.mock.calls.at(-1)?.[0].format).toBe("story"));
      await dialog.findByRole("button", { name: "Descargar PNG" });
      expect(readResult).toHaveBeenCalledTimes(2);
      revoked.mockClear();
      fireEvent(window, new Event("visibilitychange"));
      await screen.findByText("La jornada cambió o dejó de estar disponible. Actualiza la página.");
      expect(screen.queryByRole("button", { name: "Descargar PNG" })).toBeNull();
      expect(revoked).toHaveBeenCalledWith("blob:preview");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("scopes public crest requests to the browser origin, preserves sides and replaces only unavailable images", async () => {
    stubImageUrls();
    const badge = buildEaClubCrestUrl("fc26", "123")!;
    const blocked = buildEaClubCrestUrl("fc26", "456")!;
    const requested: string[] = [];
    const scoped = (url: string) => url + "?origin=" + encodeURIComponent(window.location.origin);
    vi.stubGlobal(
      "Image",
      class {
        naturalWidth = 256;
        naturalHeight = 256;
        onload?: () => void;
        onerror?: () => void;
        removeAttribute = vi.fn();
        set src(value: string) {
          requested.push(value);
          if (value === scoped(badge)) this.onload?.();
          else this.onerror?.();
        }
      },
    );
    try {
      const render = vi
        .spyOn(roundPoster, "renderRoundPoster")
        .mockResolvedValue(new Uint8Array([1]));
      const read = roundResults(firstRound, [
        badge,
        blocked,
        "https://example.org/untrusted.png",
        badge,
      ]);
      await showRound(
        async () => ({ status: "ready", data: { calendar: roundCalendar } }),
        null,
        roundCalendar,
        read,
      );
      fireEvent.click(screen.getByRole("button", { name: /Compartir jornada/ }));
      fireEvent.click(await screen.findByRole("button", { name: "Imagen única" }));
      await screen.findByRole("button", { name: "Descargar PNG" });
      expect(requested).toEqual([badge, blocked].map(scoped));
      const [first, second] = render.mock.calls[0]![0].crests;
      expect(first?.home).toMatchObject({
        crossOrigin: "anonymous",
        referrerPolicy: "no-referrer",
      });
      expect(second?.away).toBe(first?.home);
      expect(first?.away).toBeNull();
      expect(second?.home).toBeNull();
      read.mockImplementation(roundResults());
      fireEvent(window, new Event("visibilitychange"));
      await waitFor(() => expect(render).toHaveBeenCalledTimes(2));
      expect(render.mock.calls[1]![0].crests).toEqual([
        { home: null, away: null },
        { home: null, away: null },
      ]);
      read.mockResolvedValue({ status: "not_found" });
      fireEvent(window, new Event("visibilitychange"));
      await screen.findByText("La jornada cambió o dejó de estar disponible. Actualiza la página.");
      expect(screen.queryByRole("button", { name: "Descargar PNG" })).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("retries a failed detail read and withdraws the poster if the score no longer matches", async () => {
    const render = vi.spyOn(roundPoster, "renderRoundPoster");
    const read = roundResults([
      { ...firstRound[0]!, score: [{ homeGoals: 9, awayGoals: 0 }] },
      firstRound[1]!,
    ]);
    read.mockResolvedValueOnce({ status: "error" });
    await showRound(
      async () => ({ status: "ready", data: { calendar: roundCalendar } }),
      null,
      roundCalendar,
      read,
    );
    fireEvent.click(screen.getByRole("button", { name: /Compartir jornada/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Imagen única" }));
    fireEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
    await screen.findByText("La jornada cambió o dejó de estar disponible. Actualiza la página.");
    expect(render).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Descargar PNG" })).toBeNull();
  });

  it("can retry a failed local fixture image without requesting individual graphics", async () => {
    stubImageUrls();
    try {
      const render = vi
        .spyOn(roundPoster, "renderRoundPoster")
        .mockRejectedValueOnce(new Error("Canvas unavailable"))
        .mockResolvedValue(new Uint8Array([1]));
      const calendar = { ...roundCalendar, entries: scheduled };
      await showRound(async () => ({ status: "ready", data: { calendar } }), null, calendar);
      fireEvent.click(screen.getByRole("button", { name: /Compartir jornada/ }));
      fireEvent.click(await screen.findByRole("button", { name: "Imagen única" }));
      const dialog = within(await screen.findByRole("dialog", { name: "Imagen de la jornada" }));
      fireEvent.click(await dialog.findByRole("button", { name: "Reintentar" }));
      await dialog.findByRole("button", { name: "Descargar PNG" });
      expect(render).toHaveBeenCalledTimes(2);
      expect(render.mock.calls[1]![0]).toMatchObject({
        timeZone: calendar.timeZone,
        round: { entries: scheduled },
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  async function openRoundZip(entries = firstRound) {
    const calendar = { ...roundCalendar, entries };
    const readCalendar = vi
      .fn<RoundSharing["readCalendar"]>()
      .mockResolvedValue({ status: "ready", data: { calendar } });
    const version = "1".repeat(64);
    const readResult = roundResults(entries);
    const png = vi
      .spyOn(browserSdkClient().publicPortal, "getResultGraphic")
      .mockResolvedValue(new Uint8Array([1, 2, 3]));
    await showRound(readCalendar, null, calendar, readResult);
    fireEvent.click(screen.getByRole("button", { name: /Compartir jornada/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Imágenes de la jornada" }));
    const archive = within(await screen.findByRole("dialog", { name: "Imágenes de la jornada" }));
    expect(png).not.toHaveBeenCalled();
    expect(readResult).not.toHaveBeenCalled();
    return { archive, png, readResult, readCalendar, version };
  }

  it.each([false, true])(
    "honors Retry-After after 20 of 32 round PNGs (cancel=%s)",
    async (cancel) => {
      stubImageUrls();
      const entries = Array.from({ length: 32 }, (_, i) => ({
        ...firstRound[0]!,
        homeTeamName: "Home " + i,
        awayTeamName: "Away " + i,
        resultRef: String(i).padStart(22, "0"),
      }));
      const { archive, png } = await openRoundZip(entries);
      let reachedLimit!: () => void;
      const reached = new Promise<void>((resolve) => {
        reachedLimit = resolve;
      });
      let finishNext!: () => void;
      const nextPending = new Promise<void>((resolve) => {
        finishNext = resolve;
      });
      png.mockImplementation(async (_, ref) => {
        if (png.mock.calls.length === 21) {
          reachedLimit();
          throw futrobApiError(429, "api.rate_limited", { retryAfterSeconds: 60 });
        }
        if (ref === entries[21]!.resultRef) await nextPending;
        return new Uint8Array([1]);
      });
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      try {
        await act(async () => {
          fireEvent.click(archive.getByRole("button", { name: /Historia/ }));
          await reached;
        });
        await act(async () => {
          await vi.advanceTimersByTimeAsync(59000);
        });
        expect(png).toHaveBeenCalledTimes(21);
        expect(archive.getByText(/se reanudará en 60 s/)).toBeTruthy();
        expect(archive.queryByRole("button", { name: "Descargar ZIP" })).toBeNull();
        if (cancel) fireEvent.click(archive.getByRole("button", { name: "Cancelar" }));
        await act(async () => {
          await vi.advanceTimersByTimeAsync(1001);
        });
        if (!cancel) {
          expect(archive.getByText("21 / 32")).toBeTruthy();
          expect(archive.queryByText(/se reanudará/)).toBeNull();
          expect(archive.getByText("Preparando imágenes")).toBeTruthy();
          expect(archive.queryByRole("button", { name: "Descargar ZIP" })).toBeNull();
          await act(async () => {
            finishNext();
            await vi.advanceTimersByTimeAsync(1);
          });
        }
        const refs = entries.map((e) => e.resultRef);
        expect(png.mock.calls.map((call) => call[1])).toEqual(
          cancel ? refs.slice(0, 21) : [...refs.slice(0, 21), ...refs.slice(20)],
        );
        if (!cancel) expect(archive.getByRole("button", { name: "Descargar ZIP" })).toBeTruthy();
      } finally {
        vi.useRealTimers();
        vi.unstubAllGlobals();
      }
    },
  );

  it("resumes the missing PNG and checks every version before exposing the round ZIP", async () => {
    const revoked = stubImageUrls();
    try {
      const { archive, png, readResult, readCalendar, version } = await openRoundZip();
      png
        .mockResolvedValueOnce(new Uint8Array([4, 5]))
        .mockRejectedValueOnce(futrobApiError(429, "api.rate_limited"));
      fireEvent.click(archive.getByRole("button", { name: /Historia/ }));
      expect((await archive.findByRole("alert")).textContent).toContain("Espera un momento");
      expect(archive.queryByRole("button", { name: "Descargar ZIP" })).toBeNull();
      fireEvent.click(archive.getByRole("button", { name: "Reanudar" }));
      const download = await archive.findByRole("button", { name: "Descargar ZIP" });
      expect(download.getAttribute("download")).toBe("futrob-round-1-es-story.zip");
      const [a, b] = firstRound.map((entry) => entry.resultRef);
      expect(png.mock.calls.map((call) => call[1])).toEqual([a, b, b]);
      expect(png).toHaveBeenCalledWith(
        portalRefFixture,
        a,
        { format: "story", locale: "es", v: version },
        expect.anything(),
      );
      expect(readResult.mock.calls.map((call) => call[0])).toEqual([a, b, b, a, b]);
      expect(readCalendar).toHaveBeenCalledTimes(2);
      fireEvent.click(archive.getByRole("button", { name: "Cerrar" }));
      await waitFor(() => expect(revoked).toHaveBeenCalledWith("blob:preview"));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each(["corrected", "removed"])(
    "checks a 32-match ZIP in a single round read and withdraws it when the last match is %s",
    async (change) => {
      stubImageUrls();
      try {
        const roundRef = "r".repeat(22);
        const entries = Array.from({ length: 32 }, (_, i) => ({
          ...firstRound[0]!,
          roundRef,
          homeTeamName: "Home " + i,
          awayTeamName: "Away " + i,
          resultRef: String(i).padStart(22, "0"),
        }));
        const { archive, readResult, readCalendar, version } = await openRoundZip(entries);
        const graphicVersions = Object.fromEntries(
          entries.map((entry) => [entry.resultRef, version]),
        );
        const calendar = { ...roundCalendar, entries };
        readCalendar.mockResolvedValue({ status: "ready", data: { calendar, graphicVersions } });
        fireEvent.click(archive.getByRole("button", { name: /Publicación/ }));
        await archive.findByRole("button", { name: "Descargar ZIP" });
        expect(readResult).toHaveBeenCalledTimes(32);
        expect(readCalendar).toHaveBeenLastCalledWith(expect.anything(), roundRef);
        readResult.mockClear();
        readCalendar.mockClear();
        const changed = { ...graphicVersions };
        if (change === "removed") delete changed[entries[31]!.resultRef];
        else changed[entries[31]!.resultRef] = "2".repeat(64);
        readCalendar.mockResolvedValueOnce({
          status: "ready",
          data: { calendar, graphicVersions: changed },
        });
        fireEvent(window, new Event("visibilitychange"));
        await screen.findByText(
          "La jornada cambió o dejó de estar disponible. Actualiza la página.",
        );
        expect(readCalendar).toHaveBeenCalledTimes(1);
        expect(readResult).not.toHaveBeenCalled();
        expect(screen.queryByRole("button", { name: "Descargar ZIP" })).toBeNull();
      } finally {
        vi.unstubAllGlobals();
      }
    },
  );

  it("rechecks up to four images at once and stops after a stale batch", async () => {
    stubImageUrls();
    try {
      const entries = Array.from({ length: 6 }, (_, i) => ({
        ...firstRound[0]!,
        homeTeamName: "Home " + i,
        awayTeamName: "Away " + i,
        resultRef: String(i).padStart(22, "0"),
      }));
      const { archive, readResult } = await openRoundZip(entries);
      const original = readResult.getMockImplementation()!;
      let active = 0;
      let peak = 0;
      readResult.mockImplementation(async (ref, signal) => {
        active++;
        peak = Math.max(peak, active);
        try {
          return await original(ref, signal);
        } finally {
          active--;
        }
      });
      fireEvent.click(archive.getByRole("button", { name: /Publicación/ }));
      await archive.findByRole("button", { name: "Descargar ZIP" });
      const refs = entries.map((entry) => entry.resultRef);
      expect(readResult.mock.calls.map((call) => call[0])).toEqual([...refs, ...refs]);
      expect(peak).toBe(4);

      // A corrected image invalidates the archive even if a later detail fails.
      readResult.mockClear();
      readResult.mockImplementationOnce(roundResults(entries, [], "2".repeat(64)));
      readResult.mockResolvedValueOnce({ status: "error" });
      fireEvent(window, new Event("visibilitychange"));
      await screen.findByText("La jornada cambió o dejó de estar disponible. Actualiza la página.");
      expect(readResult.mock.calls.map((call) => call[0])).toEqual(refs.slice(0, 4));
      expect(screen.queryByRole("button", { name: "Descargar ZIP" })).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("shares the round PNGs in order, keeps the ZIP after cancellation and revalidates versions on return", async () => {
    stubImageUrls();
    const share = vi
      .fn<Navigator["share"]>()
      .mockRejectedValueOnce(new DOMException("Dismissed", "AbortError"))
      .mockRejectedValueOnce(new Error("Denied"))
      .mockResolvedValue(undefined);
    const canShare = vi.fn<Navigator["canShare"]>(() => true);
    vi.stubGlobal("navigator", { ...navigator, share, canShare });
    try {
      const { archive, png, readResult } = await openRoundZip();
      fireEvent.click(archive.getByRole("button", { name: /Historia/ }));
      const send = await archive.findByRole("button", { name: "Compartir imágenes" });
      expect(share).not.toHaveBeenCalled();
      fireEvent.click(send);
      const data = share.mock.calls[0]![0]!;
      expect(canShare).toHaveBeenCalledWith(data);
      expect(data).toMatchObject({
        title: "Liga Norte · Jornada 1",
        url: calendarUrl + "#round-1",
        text: expect.stringContaining("Deportivo Este 3–0 Unión Oeste · Walkover"),
      });
      expect(data.text).not.toContain(calendarUrl);
      expect(data.files?.map((file) => [file.name, file.type])).toEqual(
        ["01", "02"].map((n) => [`futrob-round-1-es-story-${n}.png`, "image/png"]),
      );
      await archive.findByText("Se canceló el envío.");
      fireEvent(window, new Event("visibilitychange"));
      await waitFor(() => expect(readResult).toHaveBeenCalledTimes(6));
      fireEvent.click(await archive.findByRole("button", { name: "Compartir imágenes" }));
      await archive.findByText(/No pudimos compartir las imágenes/);
      expect(archive.getByRole("button", { name: "Descargar ZIP" })).toBeTruthy();
      await act(async () => {
        fireEvent.click(archive.getByRole("button", { name: "Compartir imágenes" }));
      });
      expect(share).toHaveBeenCalledTimes(3);
      expect(archive.queryByText(/No pudimos compartir/)).toBeNull();
      expect(png).toHaveBeenCalledTimes(2);
      readResult.mockResolvedValueOnce({ status: "not_found" });
      fireEvent(window, new Event("visibilitychange"));
      await screen.findByText("La jornada cambió o dejó de estar disponible. Actualiza la página.");
      expect(screen.queryByRole("button", { name: /Compartir imágenes|Descargar ZIP/ })).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("preserves the round ZIP if a text-only client ignores the files member", async () => {
    stubImageUrls();
    const share = vi.fn();
    vi.stubGlobal("navigator", {
      ...navigator,
      share,
      canShare: (data: ShareData) => !!data.url || !!data.text,
    });
    try {
      const { archive } = await openRoundZip();
      fireEvent.click(archive.getByRole("button", { name: /Publicación/ }));
      await archive.findByRole("button", { name: "Descargar ZIP" });
      expect(archive.queryByRole("button", { name: "Compartir imágenes" })).toBeNull();
      expect(share).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps the round ZIP when Web Share accepts one file but refuses the actual set", async () => {
    stubImageUrls();
    const share = vi.fn();
    const canShare = vi.fn<Navigator["canShare"]>((data) => (data?.files?.length ?? 0) <= 1);
    vi.stubGlobal("navigator", { ...navigator, share, canShare });
    try {
      const { archive } = await openRoundZip();
      fireEvent.click(archive.getByRole("button", { name: /Publicación/ }));
      await archive.findByRole("button", { name: "Descargar ZIP" });
      expect(canShare.mock.calls.some(([data]) => data?.files?.length === 2)).toBe(true);
      expect(archive.queryByRole("button", { name: "Compartir imágenes" })).toBeNull();
      expect(share).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("discards all round images when an earlier image version changes during preparation", async () => {
    const { archive, png, readResult } = await openRoundZip();
    const original = readResult.getMockImplementation()!;
    readResult.mockImplementation(async (ref, signal) => {
      const current = await original(ref, signal);
      if (png.mock.calls.length === 2 && current.status === "ready") {
        return {
          status: "ready",
          data: { ...current.data, result: { ...current.data.result, version: "2".repeat(64) } },
        };
      }
      return current;
    });
    fireEvent.click(archive.getByRole("button", { name: /Publicación/ }));
    await screen.findByText("La jornada cambió o dejó de estar disponible. Actualiza la página.");
    expect(png).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("button", { name: "Descargar ZIP" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Copiar texto" })).toBeNull();
  });

  it("only offers a schedule for multiple distinct, eligible fixtures without scores", () => {
    const first = scheduled[0]!;
    const second = scheduled[1]!;
    for (const entries of [
      [first],
      [first, { ...second, fixtureRef: undefined }],
      [first, { ...second, fixtureRef: first.fixtureRef }],
      [first, { ...second, score: firstRound[0]!.score }],
      [first, { ...second, status: "awaiting_result" as const }],
      [first, { ...firstRound[0]!, roundNumber: 2 }],
    ])
      expect(shareableRound({ roundNumber: 2, entries })).toBe(false);
    expect(shareableRound({ roundNumber: 2, entries: scheduled })).toBe(true);
  });

  it("shares the refreshed local schedule and withdraws it when a fixture becomes official", async () => {
    const calendar = { timeZone: "America/Lima", entries: scheduled };
    const earlier = { ...scheduled[1]!, scheduledStartAt: "2026-11-10T00:00:00.000Z" };
    const read = vi
      .fn<RoundSharing["readCalendar"]>()
      .mockResolvedValueOnce({
        status: "ready",
        data: { calendar: { ...calendar, entries: [scheduled[0]!, earlier] } },
      })
      .mockResolvedValueOnce({
        status: "ready",
        data: {
          calendar: {
            ...calendar,
            entries: [scheduled[0]!, { ...firstRound[0]!, roundNumber: 2 }],
          },
        },
      });
    await showRound(read, null, calendar);
    expect(read).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Compartir jornada · Jornada 2/ }));
    const dialog = within(await screen.findByRole("dialog"));
    const field = await dialog.findByRole<HTMLTextAreaElement>("textbox", {
      name: "Partidos de la jornada",
    });
    const text = field.value;
    expect(text).toContain("Liga Norte · Jornada 2\nHorarios en America/Lima");
    expect(text).toMatch(/9 nov.*19:00 GMT-05:00\nUnión Oeste contra Atlético Norte/);
    expect(text).toMatch(/9 nov.*20:00 GMT-05:00\nReal Sur contra Deportivo Este/);
    expect(text.indexOf("19:00")).toBeLessThan(text.indexOf("20:00"));
    expect(text.endsWith("\n\n" + calendarUrl + "#round-2")).toBe(true);
    expect(text).not.toContain(earlier.fixtureRef);
    expect(text).not.toContain("21:30");
    expect(dialog.getByRole("button", { name: "Copiar enlace" })).toBeTruthy();
    fireEvent(window, new Event("visibilitychange"));
    await dialog.findByText("La jornada cambió o dejó de estar disponible. Actualiza la página.");
    expect(dialog.queryByRole("textbox")).toBeNull();
    expect(dialog.queryByRole("button", { name: "Copiar texto" })).toBeNull();
    expect(dialog.queryByRole("button", { name: "Copiar enlace" })).toBeNull();
  });

  it("selects only the upcoming round URL on clipboard denial and keeps the full preview", async () => {
    const calendar = { timeZone: "America/Lima", entries: scheduled };
    const url = calendarUrl + "#round-2";
    const writeText = vi.fn().mockRejectedValue(new DOMException("Denied", "NotAllowedError"));
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    try {
      await showRound(async () => ({ status: "ready", data: { calendar } }), null, calendar);
      fireEvent.click(screen.getByRole("button", { name: /Compartir jornada/ }));
      const dialog = within(await screen.findByRole("dialog"));
      const field = await dialog.findByRole<HTMLTextAreaElement>("textbox");
      const preview = field.value;
      const selection = () => field.value.slice(field.selectionStart, field.selectionEnd);
      fireEvent.click(dialog.getByRole("button", { name: "Copiar enlace" }));
      await dialog.findByText("Copia el enlace seleccionado.");
      expect(writeText).toHaveBeenCalledWith(url);
      expect(document.activeElement).toBe(field);
      expect(field.value).toBe(preview);
      expect(selection()).toBe(url);
      fireEvent.click(dialog.getByRole("button", { name: "Copiar texto" }));
      await dialog.findByText("Selecciona y copia el texto con el enlace.");
      expect(selection()).toBe(preview);
      writeText.mockResolvedValueOnce(undefined);
      fireEvent.click(dialog.getByRole("button", { name: "Copiar enlace" }));
      await screen.findByText("Enlace copiado");
      expect(writeText).toHaveBeenLastCalledWith(url);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("rejects another encounter substituted for an approved result on refresh", async () => {
    await showRound(async () => ({
      status: "ready",
      data: {
        calendar: {
          ...roundCalendar,
          entries: [firstRound[0]!, { ...firstRound[1]!, resultRef: "c".repeat(22) }],
        },
      },
    }));
    fireEvent.click(screen.getByRole("button", { name: /Compartir jornada/ }));
    const dialog = within(await screen.findByRole("dialog"));
    await dialog.findByText("La jornada cambió o dejó de estar disponible. Actualiza la página.");
    expect(dialog.queryByRole("textbox")).toBeNull();
    expect(dialog.queryByRole("button", { name: "Copiar texto" })).toBeNull();
  });

  it("shares a complete round from a fresh calendar with both official slots and one clean link", async () => {
    const read = vi.fn<RoundSharing["readCalendar"]>().mockResolvedValue({
      status: "ready",
      data: {
        calendar: {
          ...roundCalendar,
          entries: [
            firstRound[1]!,
            {
              ...firstRound[0]!,
              score: [
                { homeGoals: 1, awayGoals: 0 },
                { homeGoals: 0, awayGoals: 2 },
              ],
            },
            publicCalendarFixture[2]!,
          ],
        },
      },
    });
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    try {
      await showRound(read, "Atlético Norte");
      expect(screen.queryByRole("button", { name: /Compartir jornada/ })).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
      fireEvent.click(screen.getByRole("tab", { name: "Agenda" }));
      expect(screen.queryByRole("button", { name: /Compartir jornada/ })).toBeNull();
      fireEvent.click(screen.getByRole("tab", { name: "Por jornadas" }));
      expect(read).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: /Compartir jornada/ }));
      const dialog = within(await screen.findByRole("dialog"));
      const caption = await dialog.findByRole<HTMLTextAreaElement>("textbox");
      expect(caption.readOnly).toBe(true);
      expect(caption.value).toBe(
        [
          "Liga Norte · Jornada 1",
          "",
          "Partido 1 · Atlético Norte 1–0 Real Sur",
          "Partido 2 · Atlético Norte 0–2 Real Sur",
          "",
          "Deportivo Este 3–0 Unión Oeste · Walkover",
          "",
          calendarUrl + "#round-1",
        ].join("\n"),
      );
      expect(writeText).not.toHaveBeenCalled();
      fireEvent.click(dialog.getByRole("button", { name: "Copiar texto" }));
      await screen.findByText("Texto copiado.");
      expect(writeText).toHaveBeenCalledWith(caption.value);
      fireEvent.click(dialog.getByRole("button", { name: "Copiar enlace" }));
      await screen.findByText("Enlace copiado");
      expect(writeText).toHaveBeenLastCalledWith(calendarUrl + "#round-1");
      expect(read).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("retries a failed round read and clears the caption on loss of eligibility", async () => {
    const read = vi
      .fn<RoundSharing["readCalendar"]>()
      .mockResolvedValueOnce({ status: "error" })
      .mockResolvedValueOnce({ status: "ready", data: { calendar: roundCalendar } })
      .mockResolvedValueOnce({
        status: "ready",
        data: {
          calendar: { ...roundCalendar, entries: [firstRound[0]!, publicCalendarFixture[1]!] },
        },
      });
    await showRound(read);
    fireEvent.click(screen.getByRole("button", { name: /Compartir jornada/ }));
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.click(await dialog.findByRole("button", { name: "Reintentar" }));
    await dialog.findByRole("textbox");
    fireEvent(window, new Event("visibilitychange"));
    await dialog.findByText("La jornada cambió o dejó de estar disponible. Actualiza la página.");
    expect(dialog.queryByRole("textbox")).toBeNull();
    expect(dialog.queryByRole("button", { name: "Copiar texto" })).toBeNull();
  });

  it("only offers sharing for an official score with a public graphic reference, in either view", async () => {
    const entries = publicCalendarFixture.map((entry, index) => ({
      ...entry,
      resultRef:
        index === 0 || entry.status !== "official" ? String(index).padStart(22, "a") : undefined,
    }));
    await renderEs(
      <PortalCalendarView
        sharing={{ portalRef: portalRefFixture, readResult: async () => ({ status: "not_found" }) }}
        calendar={{ timeZone: "America/Lima", entries }}
      />,
    );
    const share = () => screen.getByRole("button", { name: /Compartir resultado/ });
    expect(share().getAttribute("aria-label")).toContain("Atlético Norte contra Real Sur");
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Agenda" }));
    expect(share()).toBeTruthy();
  });

  it.each([
    ["es", "1 oficial de 2", "2 partidos", "2 oficiales"],
    ["en", "1 of 2 official", "2 matches", "2 official"],
  ] as const)(
    "summarizes visible results by round and day in %s",
    async (locale, partial, scheduled, complete) => {
      const [official, pending] = publicCalendarFixture;
      if (!official || !pending) throw new Error("calendar fixture shape");
      const entries = [
        ...publicCalendarFixture,
        { ...official, roundNumber: 3, scheduledStartAt: "2026-11-17T01:00:00Z" },
        {
          ...official,
          homeTeamName: pending.homeTeamName,
          awayTeamName: pending.awayTeamName,
          roundNumber: 3,
          scheduledStartAt: "2026-11-17T02:00:00Z",
        },
      ];
      await renderIn(
        locale,
        <PortalCalendarView calendar={{ timeZone: "America/Lima", entries }} />,
      );
      const checkGroups = () => {
        const groups = within(screen.getByRole("tabpanel")).getAllByRole("region");
        expect(groups.map((group) => group.textContent)).toEqual([
          expect.stringContaining(partial),
          expect.stringContaining(scheduled),
          expect.stringContaining(complete),
        ]);
      };
      checkGroups();
      await userEvent.setup().click(screen.getByRole("tab", { name: "Agenda" }));
      checkGroups();
    },
  );

  it("lists rounds and switches to agenda view with official scores in place", async () => {
    await renderEs(
      <PortalCalendarView
        sharing={{ portalRef: portalRefFixture, readResult: async () => ({ status: "not_found" }) }}
        calendar={{ timeZone: "America/Lima", entries: publicCalendarFixture }}
      />,
    );
    const filters = screen.getByRole("button", { name: "Jornada y estado", expanded: false });
    fireEvent.click(filters);
    expect(screen.getByRole("button", { name: "Jornada y estado", expanded: true })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Jornada 1" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Jornada 2" })).toBeTruthy();
    const official = within(
      screen.getByRole("article", { name: "Atlético Norte contra Real Sur" }),
    );
    expect(official.getByLabelText("Resultado oficial 2–1")).toBeTruthy();
    expect(official.getByText("Oficial")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Compartir resultado/ })).toBeNull();
    expect(official.queryByText("Walkover")).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: "Agenda" }));
    expect(screen.getByRole("tab", { name: "Agenda" }).getAttribute("aria-selected")).toBe("true");
  });

  it.each([
    ["es", "J", "Jornada", "Por jornadas"],
    ["en", "R", "Round", "By round"],
  ] as const)(
    "identifies each published round on a shared Agenda date in %s",
    async (locale, prefix, label, roundsTab) => {
      const [official, pending, scheduled] = publicCalendarFixture;
      if (!official || !pending || !scheduled) throw new Error("calendar fixture shape");
      await renderIn(
        locale,
        <PortalCalendarView
          calendar={{
            timeZone: "America/Lima",
            entries: [
              { ...pending, roundNumber: 3 },
              { ...scheduled, roundNumber: 127, scheduledStartAt: "2026-11-03T04:00:00.000Z" },
              { ...official, roundNumber: 8 },
            ],
          }}
        />,
      );
      const user = userEvent.setup();
      await user.click(screen.getByRole("tab", { name: "Agenda" }));
      const day = within(screen.getByRole("tabpanel")).getByRole("region");
      const matches = within(day).getAllByRole("article");
      expect(matches).toHaveLength(3);
      for (const [index, round] of [8, 3, 127].entries()) {
        const match = matches[index];
        if (!match) throw new Error("missing Agenda match");
        const row = within(match);
        expect(row.getByText(prefix + round)).toBeTruthy();
        expect(row.getByText(label + " " + round)).toBeTruthy();
      }
      await user.click(screen.getByRole("tab", { name: roundsTab }));
      const rounds = within(screen.getByRole("tabpanel")).getAllByRole("region");
      expect(rounds).toHaveLength(3);
      for (const round of rounds) {
        expect(within(round).getByText(locale === "es" ? "1 partido" : "1 match")).toBeTruthy();
      }
      expect(within(screen.getByRole("tabpanel")).queryByText(prefix + "127")).toBeNull();
    },
  );

  function observeAgendaFilters() {
    let toggle: ((visible: boolean) => void) | undefined;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(
          private readonly notify: (
            entries: { isIntersecting: boolean; boundingClientRect: { bottom: number } }[],
          ) => void,
        ) {}
        observe() {
          toggle = (visible) =>
            this.notify([
              { isIntersecting: visible, boundingClientRect: { bottom: visible ? 100 : -1 } },
            ]);
        }
        disconnect() {}
      },
    );
    return (visible: boolean) => toggle?.(visible);
  }

  it("previews the tournament date reached for each club under the active filters", async () => {
    const user = userEvent.setup();
    const toggle = observeAgendaFilters();
    const [official, , match] = publicCalendarFixture;
    if (!official || !match) throw new Error("calendar fixture shape");
    await renderIn(
      "en",
      <PortalCalendarView
        team="Real Sur"
        calendar={{
          timeZone: "America/Lima",
          entries: [
            { ...match, homeTeamName: "West", scheduledStartAt: "2027-01-06T02:00:00Z" },
            { ...match, homeTeamName: "West", scheduledStartAt: "2027-01-02T02:00:00Z" },
            { ...match, scheduledStartAt: "2027-01-01T02:00:00Z" },
            {
              ...match,
              awayTeamName: "East",
              homeTeamName: "West",
              scheduledStartAt: "2026-12-30T02:00:00Z",
            },
            {
              ...match,
              homeTeamName: "West",
              roundNumber: 1,
              scheduledStartAt: "2027-01-01T01:00:00Z",
            },
            {
              ...official,
              homeTeamName: "North",
              roundNumber: 2,
              scheduledStartAt: "2027-01-01T01:00:00Z",
            },
          ],
        }}
      />,
    );
    await user.click(screen.getByRole("tab", { name: "Agenda" }));
    await user.click(screen.getByRole("button", { name: "Round and status" }));
    await user.click(screen.getByRole("combobox", { name: "Filter by round" }));
    await user.click(await screen.findByRole("option", { name: "Round 2" }));
    await user.click(screen.getByRole("combobox", { name: "Filter by status" }));
    await user.click(await screen.findByRole("option", { name: "Scheduled" }));
    toggle(false);
    await user.click(await screen.findByRole("button", { name: "Filter by team · Real Sur" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText(/Dec 31.*Round 2.*Scheduled/)).toBeTruthy();
    const west = dialog.getByRole("button", { name: "West", description: /January 1, 2027/ });
    expect(within(west).getByText(/Jan 1, 2027/)).toBeTruthy();
    expect(
      dialog.getByRole("button", { name: "East", description: /December 29, 2026/ }),
    ).toBeTruthy();
    expect(dialog.getByRole("button", { name: "North", description: "No matches" })).toBeTruthy();
    expect(dialog.getByRole("button", { name: "Deportivo Este", description: "" })).toBeTruthy();
    await user.click(west);
    expect(await screen.findByRole("button", { name: "Filter by team · West" })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: /January 1, 2027/ }));
  });

  it("changes the club from the offscreen Agenda filters and returns to all teams", async () => {
    const user = userEvent.setup();
    const toggle = observeAgendaFilters();
    await renderEs(
      <PortalCalendarView
        calendar={{ timeZone: "America/Lima", entries: publicCalendarFixture }}
        team="Real Sur"
      />,
    );
    await user.click(screen.getByRole("tab", { name: "Agenda" }));
    const trigger = { name: "Filtrar por equipo · Real Sur" };
    expect(screen.queryByRole("button", trigger)).toBeNull();
    toggle(false);
    await user.click(await screen.findByRole("button", trigger));
    const dialog = within(await screen.findByRole("dialog", { name: "Filtrar por equipo" }));
    expect(dialog.getByRole("button", { name: "Real Sur", pressed: true })).toBeTruthy();
    await user.click(dialog.getByRole("button", { name: "Atlético Norte" }));
    const updated = await screen.findByRole("button", {
      name: "Filtrar por equipo · Atlético Norte",
    });
    const panel = within(screen.getByRole("tabpanel"));
    expect(panel.getAllByRole("article")).toHaveLength(2);
    expect(panel.queryByRole("article", { name: "Real Sur contra Deportivo Este" })).toBeNull();
    await user.click(updated);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(updated);
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Todos los equipos" }),
    );
    expect(await panel.findAllByRole("article")).toHaveLength(4);
    const all = { name: "Filtrar por equipo · Todos los equipos" };
    expect(screen.getByRole("button", all)).toBeTruthy();
    toggle(true);
    await user.click(screen.getByRole("tab", { name: "Por jornadas" }));
    expect(screen.queryByRole("button", all)).toBeNull();
  });

  it("keeps the team available and offers only status for a single round", async () => {
    await renderIn(
      "en",
      <PortalCalendarView
        calendar={{ timeZone: "America/Lima", entries: publicCalendarFixture.slice(0, 2) }}
        team="Real Sur"
      />,
    );
    expect(screen.getByRole("combobox", { name: "Filter by team" }).textContent).toContain(
      "Real Sur",
    );
    const toggle = screen.getByRole("button", { name: "Status", expanded: false });
    fireEvent.click(toggle);
    expect(screen.getByRole("combobox", { name: "Filter by status" })).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Filter by round" })).toBeNull();
    expect(screen.getByText("1 of 2 matches")).toBeTruthy();
    const onlyRound = within(screen.getByRole("region", { name: "Round 1" }));
    expect(onlyRound.queryByRole("link", { name: "Next round" })).toBeNull();
    expect(onlyRound.queryByRole("button", { name: "Round 1" })).toBeNull();
  });

  it.each(["calendar-round-2", "round-" + "s".repeat(22)])(
    "focuses and highlights the same heading on direct entry via #%s",
    async (fragment) => {
      const previous = window.location.href;
      try {
        const entries = publicCalendarFixture.map((entry) => ({
          ...entry,
          roundRef: entry.roundNumber === 2 ? "s".repeat(22) : "f".repeat(22),
        }));
        window.history.replaceState(null, "", "#" + fragment);
        await renderEs(
          <PortalCalendarView calendar={{ timeZone: "America/Lima", entries }} />,
          "/liga-norte/cmp_apertura/calendar#" + fragment,
        );
        expect(window.location.hash).toBe("#" + fragment);
        const linked = screen.getByRole("heading", { name: "Jornada 2", current: "location" });
        expect(document.activeElement).toBe(linked);
        expect(screen.getAllByRole("heading", { current: "location" })).toHaveLength(1);

        fireEvent.click(screen.getByRole("tab", { name: "Agenda" }));
        expect(screen.queryByRole("heading", { current: "location" })).toBeNull();
        fireEvent.click(screen.getByRole("tab", { name: "Por jornadas" }));
        expect(screen.getByRole("heading", { current: "location" }).id).toBe(linked.id);
      } finally {
        window.history.replaceState(null, "", previous);
      }
    },
  );

  it("opens the block containing the selected round and pages through visible rounds only", async () => {
    const [match] = publicCalendarFixture;
    if (!match) throw new Error("missing match");
    const entries = Array.from({ length: 61 }, (_, index) => ({
      ...match,
      roundNumber: index + 1,
    }));
    await renderIn("en", <PortalCalendarView calendar={{ timeZone: "America/Lima", entries }} />);
    const user = userEvent.setup();
    const trigger = screen.getByRole("button", { name: "Round 50" });
    await user.click(trigger);
    const picker = within(await screen.findByRole("dialog", { name: "Jump to round" }));
    expect(picker.getByText("Rounds 31–60")).toBeTruthy();
    expect(picker.getAllByRole("link")).toHaveLength(30);
    const current = picker.getByRole("link", { current: "location" });
    expect(current.getAttribute("href")).toBe("#calendar-round-50");
    current.focus();
    await user.keyboard("{ArrowDown}{ArrowLeft}");
    expect(document.activeElement).toBe(picker.getByRole("link", { name: "Round 54" }));
    await user.click(picker.getByRole("button", { name: "Next rounds" }));
    expect(picker.getByRole("link", { name: "Round 61" }).getAttribute("href")).toBe(
      "#calendar-round-61",
    );
    expect(picker.getAllByRole("link")).toHaveLength(1);
    await user.click(picker.getByRole("button", { name: "Previous rounds" }));
    expect(picker.getByRole("link", { current: "location" })).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens Agenda at the selected tournament month and skips months hidden by a team filter", async () => {
    const [first, other, next] = publicCalendarFixture;
    if (!first || !other || !next) throw new Error("calendar fixture shape");
    await renderIn(
      "en",
      <PortalCalendarView
        team="Real Sur"
        calendar={{
          timeZone: "America/Lima",
          entries: [
            { ...first, scheduledStartAt: "2027-01-01T01:00:00Z" },
            { ...other, scheduledStartAt: "2027-01-15T01:00:00Z" },
            { ...next, scheduledStartAt: "2027-02-02T01:00:00Z" },
            { ...first, scheduledStartAt: "2027-02-02T03:00:00Z" },
            { ...other, scheduledStartAt: "2027-02-02T04:00:00Z" },
            { ...next, scheduledStartAt: "2027-02-09T01:00:00Z" },
          ],
        }}
      />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("tab", { name: "Agenda" }));
    const trigger = screen.getByRole("button", { name: /February 1, 2027/ });
    await user.click(trigger);
    const picker = within(await screen.findByRole("dialog", { name: "Jump to date" }));
    expect(picker.getByText("February 2027")).toBeTruthy();
    expect(picker.getAllByRole("link")).toHaveLength(2);
    const current = picker.getByRole("link", {
      current: "location",
      name: /February 1, 2027.*2 matches/,
    });
    current.focus();
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(
      picker.getByRole("link", { name: /February 8, 2027.*1 match/ }),
    );
    await user.click(picker.getByRole("button", { name: /Previous month/ }));
    expect(picker.getByText("December 2026")).toBeTruthy();
    expect(picker.getByRole("link", { name: /December 31, 2026/ }).getAttribute("href")).toBe(
      "#calendar-day-2026-12-31",
    );
    expect(picker.queryByRole("link", { current: "location" })).toBeNull();
    await user.keyboard("{Escape}");
    await user.click(trigger);
    expect(screen.getByText("February 2027")).toBeTruthy();
  });

  it("navigates the visible rounds and tournament dates without dropping team matches", async () => {
    const [first, other, next] = publicCalendarFixture;
    if (!first || !other || !next) throw new Error("calendar fixture shape");
    await renderEs(
      <PortalCalendarView
        team="Real Sur"
        calendar={{
          timeZone: "America/Lima",
          entries: [
            { ...first, roundNumber: 8 },
            { ...other, roundNumber: 5 },
            { ...next, roundNumber: 2 },
          ],
        }}
      />,
    );
    const panel = within(screen.getByRole("tabpanel"));
    const rounds = panel.getAllByRole("region");
    expect(rounds).toHaveLength(2);
    const second = within(panel.getByRole("region", { name: "Jornada 2" }));
    const eighth = within(panel.getByRole("region", { name: "Jornada 8" }));
    expect(second.getByRole("link", { name: "Jornada siguiente" }).getAttribute("href")).toBe(
      "#" + eighth.getByRole("heading").id,
    );
    expect(eighth.getByRole("link", { name: "Jornada anterior" }).getAttribute("href")).toBe(
      "#" + second.getByRole("heading").id,
    );
    expect(second.queryByRole("link", { name: "Jornada anterior" })).toBeNull();
    expect(eighth.queryByRole("link", { name: "Jornada siguiente" })).toBeNull();
    const user = userEvent.setup();
    await user.click(second.getByRole("button", { name: "Jornada 2" }));
    const picker = within(await screen.findByRole("dialog", { name: "Ir a otra jornada" }));
    expect(picker.getAllByRole("link").map((link) => link.textContent)).toEqual(["2", "8"]);
    expect(picker.getByRole("link", { name: "Jornada 8" }).getAttribute("href")).toBe(
      "#calendar-round-8",
    );
    expect(picker.queryByRole("button", { name: "Siguientes jornadas" })).toBeNull();
    await user.keyboard("{Escape}");

    fireEvent.click(screen.getByRole("tab", { name: "Agenda" }));
    const agenda = within(screen.getByRole("tabpanel"));
    const days = agenda.getAllByRole("heading", { level: 2 });
    expect(days).toHaveLength(2);
    expect(agenda.getByRole("button", { name: /2 de noviembre de 2026/ })).toBeTruthy();
    expect(agenda.getByRole("link", { name: "Fecha siguiente" }).getAttribute("href")).toBe(
      "#" + days[1]?.id,
    );
    expect(agenda.getByRole("link", { name: "Fecha anterior" }).getAttribute("href")).toBe(
      "#" + days[0]?.id,
    );
    expect(agenda.getAllByRole("article")).toHaveLength(2);
    await user.click(agenda.getByRole("button", { name: /9 de noviembre de 2026/ }));
    const dates = within(await screen.findByRole("dialog", { name: "Ir a otra fecha" }));
    expect(dates.getByText("Noviembre de 2026")).toBeTruthy();
    expect(dates.queryByRole("button", { name: "Mes anterior con partidos" })).toBeNull();
    expect(dates.queryByRole("button", { name: "Siguiente mes con partidos" })).toBeNull();
    expect(
      dates
        .getByRole("link", { current: "location", name: /9 de noviembre de 2026.*1 partido/ })
        .getAttribute("href"),
    ).toBe("#calendar-day-2026-11-09");
    await user.click(dates.getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByRole("dialog", { name: "Ir a otra fecha" })).toBeNull();
  });

  it("links the calendar summary to the exact scored and scheduled rows in both views", async () => {
    const [official, waiting, scheduled] = publicCalendarFixture;
    if (!official || !waiting || !scheduled) throw new Error("calendar fixture shape");
    // Neither API order nor round number determines the latest result.
    const older = {
      ...official,
      awayTeamName: "Unión Oeste",
      roundNumber: 4,
      scheduledStartAt: "2026-10-30T00:00:00.000Z",
    };
    await renderEs(
      <PortalCalendarView
        calendar={{
          timeZone: "America/Lima",
          entries: [scheduled, waiting, official, older],
        }}
      />,
    );
    const summary = within(screen.getByRole("region", { name: "Resumen del calendario" }));
    expect(summary.getByLabelText("Resultado oficial 2–1")).toBeTruthy();
    const checkDestinations = () => {
      for (const matchup of ["Atlético Norte contra Real Sur", "Real Sur contra Deportivo Este"]) {
        const link = summary.getByRole("link", { name: new RegExp(matchup) });
        const target = document.getElementById(link.getAttribute("href")?.slice(1) ?? "");
        if (!target) throw new Error("missing summary destination");
        const row = within(target).getByRole("article");
        expect(row).toBe(screen.getByRole("article", { name: matchup }));
        expect(within(row).getByText("Volver al resumen").getAttribute("href")).toBe(`#${link.id}`);
      }
    };
    checkDestinations();
    fireEvent.click(screen.getByRole("tab", { name: "Agenda" }));
    checkDestinations();
  });

  it("keeps the local date when scheduled matches cross midnight in both calendar views", async () => {
    vi.spyOn(timeZones, "getBrowserTimeZone").mockReturnValue("Europe/Madrid");
    await renderEs(
      <PortalCalendarView
        calendar={{ timeZone: "America/Lima", entries: publicCalendarFixture }}
      />,
    );
    const checkTimes = (agenda: boolean) => {
      const summary = within(screen.getByRole("region", { name: "Resumen del calendario" }));
      const next = within(summary.getByRole("article", { name: "Próximo enfrentamiento" }));
      const tournament = within(next.getByTitle("America/Lima"));
      expect(tournament.getByText("Torneo · Lima")).toBeTruthy();
      expect(tournament.getByText("20:00")).toBeTruthy();
      expect(tournament.getByText(/9 nov/)).toBeTruthy();
      const local = within(next.getByTitle("Europe/Madrid"));
      expect(local.getByText("Tu hora · Madrid")).toBeTruthy();
      expect(local.getByText("02:00")).toBeTruthy();
      expect(local.getByText(/10 nov/)).toBeTruthy();
      const result = within(summary.getByRole("article", { name: "Último resultado oficial" }));
      expect(result.queryByText(/Torneo ·|Tu hora/)).toBeNull();
      expect(result.getByText(/20:00 · America\/Lima/)).toBeTruthy();
      const scheduled = within(
        screen.getByRole("article", { name: "Real Sur contra Deportivo Este" }),
      );
      const kickoff = within(scheduled.getByTitle("America/Lima"));
      expect(kickoff.getByText("20:00")).toBeTruthy();
      expect(kickoff.getByText(agenda ? "Lima" : /Lima · .*9 nov/)).toBeTruthy();
      const viewer = within(scheduled.getByTitle("Europe/Madrid"));
      expect(viewer.getByText("02:00")).toBeTruthy();
      expect(viewer.getByText(/Tu hora · .*10 nov/)).toBeTruthy();
      const official = within(
        screen.getByRole("article", { name: "Atlético Norte contra Real Sur" }),
      );
      expect(official.queryByText(/Tu hora/)).toBeNull();
    };
    checkTimes(false);
    fireEvent.click(screen.getByRole("tab", { name: "Agenda" }));
    checkTimes(true);
  });

  it("distinguishes paused fixtures from upcoming play and suppresses them after completion", async () => {
    const calendar = { timeZone: "America/Lima", entries: publicCalendarFixture };
    await renderEs(<PortalCalendarView calendar={calendar} status="paused" />);
    const paused = within(screen.getByRole("region", { name: "Resumen del calendario" }));
    const scheduled = within(paused.getByRole("article", { name: "Programado" }));
    expect(scheduled.getByText("Torneo · Lima")).toBeTruthy();
    expect(paused.queryByText("Próximo enfrentamiento")).toBeNull();
    cleanup();
    await renderEs(<PortalCalendarView calendar={calendar} status="finished" />);
    const finished = within(screen.getByRole("region", { name: "Resumen del calendario" }));
    expect(finished.getAllByRole("link")).toHaveLength(1);
    expect(finished.getByLabelText("Resultado oficial 2–1")).toBeTruthy();
    expect(finished.queryByText("Deportivo Este")).toBeNull();
  });

  it("says an official result was a walkover, and nothing for a pending one (#356)", async () => {
    const [first, second] = publicCalendarFixture;
    if (!first || !second) throw new Error("calendar fixture needs two entries");
    await renderEs(
      <PortalCalendarView
        calendar={{
          timeZone: "America/Lima",
          entries: [
            { ...first, status: "official", resultOrigin: "walkover" },
            { ...second, status: "awaiting_result", score: first.score, resultOrigin: "walkover" },
          ],
        }}
      />,
    );
    const decided = within(
      screen.getByRole("article", {
        name: `${first.homeTeamName} contra ${first.awayTeamName}`,
      }),
    );
    expect(decided.getByText("Walkover")).toBeTruthy();
    const pending = within(
      screen.getByRole("article", {
        name: `${second.homeTeamName} contra ${second.awayTeamName}`,
      }),
    );
    expect(pending.queryByText("Walkover")).toBeNull();
    expect(pending.queryByLabelText(/Resultado oficial/)).toBeNull();
  });

  it("applies an initial team filter when navigated from the teams directory", async () => {
    vi.spyOn(timeZones, "getBrowserTimeZone").mockReturnValue("America/Lima");
    await renderEs(
      <PortalCalendarView
        portalRef={portalRefFixture}
        calendar={{ timeZone: "America/Lima", entries: publicCalendarFixture }}
        team="Real Sur"
      />,
    );
    expect(screen.getByRole("combobox", { name: "Filtrar por equipo" }).textContent).toContain(
      "Real Sur",
    );
    expect(screen.getByRole("button", { name: "Jornada y estado", expanded: false })).toBeTruthy();
    const summary = within(screen.getByRole("region", { name: "Ver partidos de Real Sur" }));
    expect(summary.getByRole("heading", { name: "Real Sur" })).toBeTruthy();
    expect(summary.getByRole("link", { name: "Todos los equipos" }).getAttribute("href")).toBe(
      "/liga-norte/cmp_apertura/calendar",
    );
    expect(summary.queryByRole("link", { name: "Ver partidos de Real Sur" })).toBeNull();
    for (const team of ["Atlético Norte", "Deportivo Este"]) {
      const opponent = summary.getByRole("link", { name: `Ver partidos de ${team}` });
      const url = new URL(opponent.getAttribute("href") ?? "", window.location.origin);
      expect(url.pathname).toBe("/liga-norte/cmp_apertura/calendar");
      expect(url.searchParams.get("team")).toBe(team);
    }
    const last = within(summary.getByRole("article", { name: "Último resultado oficial" }));
    expect(last.getByText("Atlético Norte")).toBeTruthy();
    expect(last.getByLabelText("Resultado oficial 2–1")).toBeTruthy();
    expect(last.getByText("Real Sur")).toBeTruthy();
    expect(last.getByText("Jornada 1")).toBeTruthy();
    const next = within(summary.getByRole("article", { name: "Próximo enfrentamiento" }));
    expect(next.getByText("Jornada 2")).toBeTruthy();
    expect(next.getByText("Real Sur")).toBeTruthy();
    expect(next.getByText("Deportivo Este")).toBeTruthy();
    expect(next.getByText("Torneo · Lima")).toBeTruthy();
    expect(next.getByText("20:00")).toBeTruthy();
    expect(next.getByText(/9 nov/)).toBeTruthy();
    expect(next.queryByText(/Tu hora/)).toBeNull();
    expect(screen.getByText("2 de 4 partidos")).toBeTruthy();
    for (const matchup of ["Atlético Norte contra Real Sur", "Real Sur contra Deportivo Este"]) {
      const match = within(screen.getByRole("article", { name: matchup }));
      expect(match.getByText("Equipo seleccionado")).toBeTruthy();
    }
    fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    expect(screen.queryByText("Equipo seleccionado")).toBeNull();
    expect(screen.queryByRole("region", { name: "Ver partidos de Real Sur" })).toBeNull();
    expect(screen.getByText("4 partidos")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Por jornadas" }));
  });

  it("shows each official leg and no next match in a finished team's calendar summary", async () => {
    const entries = publicCalendarFixture.map((entry) =>
      entry.status === "official"
        ? {
            ...entry,
            score: [
              { homeGoals: 2, awayGoals: 1 },
              { homeGoals: 0, awayGoals: 0 },
            ],
          }
        : entry,
    );
    await renderEs(
      <PortalCalendarView
        calendar={{ timeZone: "America/Lima", entries }}
        status="finished"
        team="Real Sur"
      />,
    );
    const summary = within(screen.getByRole("region", { name: "Ver partidos de Real Sur" }));
    expect(summary.getByLabelText("Resultado oficial 2–1 · 0–0")).toBeTruthy();
    const result = within(screen.getByRole("article", { name: "Atlético Norte contra Real Sur" }));
    expect(result.getByLabelText("Resultado oficial 2–1 · 0–0")).toBeTruthy();
    expect(summary.queryByText("Próximo enfrentamiento")).toBeNull();
    expect(summary.queryByText("No hay próximos partidos programados.")).toBeNull();
  });

  it("keeps a team heading and exit for pending-only calendars without inventing a score or fixture", async () => {
    await renderIn(
      "en",
      <PortalCalendarView
        calendar={{ timeZone: "America/Lima", entries: publicCalendarFixture.slice(1, 2) }}
        team="Deportivo Este"
        portalRef={portalRefFixture}
      />,
    );
    const summary = within(screen.getByRole("region", { name: "See matches for Deportivo Este" }));
    expect(summary.getByRole("heading", { name: "Deportivo Este" })).toBeTruthy();
    expect(summary.getByRole("link", { name: "All teams" })).toBeTruthy();
    expect(summary.getByText("No official results yet.")).toBeTruthy();
    expect(summary.queryByRole("article")).toBeNull();
    expect(screen.getByText("Awaiting result")).toBeTruthy();
  });

  it("distinguishes a last result with no scheduled opponent from an unfiltered calendar", async () => {
    await renderEs(
      <PortalCalendarView
        calendar={{ timeZone: "America/Lima", entries: publicCalendarFixture.slice(0, 2) }}
        team="Real Sur"
        portalRef={portalRefFixture}
      />,
    );
    const summary = within(screen.getByRole("region", { name: "Ver partidos de Real Sur" }));
    expect(summary.getByText("No hay próximos partidos programados.")).toBeTruthy();
    expect(summary.getByLabelText("Resultado oficial 2–1")).toBeTruthy();
    expect(summary.queryByText("Próximo enfrentamiento")).toBeNull();
  });

  it.each([
    [
      "es",
      "Jornada y estado",
      "Filtrar por jornada",
      "Jornada 1",
      "Filtrar por estado",
      "Programado",
      "Ver los 2 partidos de Real Sur",
      "Ver partidos de Real Sur",
    ],
    [
      "en",
      "Round and status",
      "Filter by round",
      "Round 1",
      "Filter by status",
      "Scheduled",
      "View 2 matches for Real Sur",
      "See matches for Real Sur",
    ],
  ] as const)(
    "restores the team calendar from an empty Agenda in %s",
    async (locale, toggle, round, first, status, scheduled, action, summary) => {
      const user = userEvent.setup();
      const onTeamChange = vi.fn();
      await renderIn(
        locale,
        <PortalCalendarView
          team="Real Sur"
          calendar={{ timeZone: "America/Lima", entries: publicCalendarFixture }}
          onTeamChange={onTeamChange}
        />,
      );
      await user.click(screen.getByRole("tab", { name: "Agenda" }));
      await user.click(screen.getByRole("button", { name: toggle }));
      await user.click(screen.getByRole("combobox", { name: round }));
      await user.click(await screen.findByRole("option", { name: first }));
      await user.click(screen.getByRole("combobox", { name: status }));
      await user.click(await screen.findByRole("option", { name: scheduled }));
      const panel = within(screen.getByRole("tabpanel", { name: "Agenda" }));
      expect(panel.queryByRole("article")).toBeNull();
      await user.click(panel.getByRole("button", { name: action }));
      expect(onTeamChange).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(screen.getByRole("region", { name: summary }));
      expect(
        within(screen.getByRole("tabpanel", { name: "Agenda" })).getAllByRole("article"),
      ).toHaveLength(2);
    },
  );

  it("clears a stale team link without showing unrelated matches as that team’s fixtures", async () => {
    const onTeamChange = vi.fn();
    await renderEs(
      <PortalCalendarView
        team="Missing"
        calendar={{ timeZone: "America/Lima", entries: publicCalendarFixture }}
        onTeamChange={onTeamChange}
      />,
    );
    expect(screen.queryByRole("article")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    expect(onTeamChange).toHaveBeenCalledWith(null);
  });

  it.each([
    ["es", 4, "4 equipos confirmados", "teams"],
    ["es", 1, "1 equipo confirmado", "teams"],
    ["es", 0, "Ver reglamento", "rules"],
    ["en", 4, "4 confirmed teams", "teams"],
    ["en", 1, "1 confirmed team", "teams"],
    ["en", 0, "View rules", "rules"],
  ] as const)(
    "guides spectators from the empty calendar in %s with %i teams",
    async (locale, count, label, section) => {
      await renderIn(
        locale,
        <PortalCalendarView
          approvedTeamCount={count}
          calendar={{ timeZone: "America/Lima", entries: [] }}
          portalRef={portalRefFixture}
        />,
        "/liga-norte/cmp_apertura/calendar",
      );
      expect(
        screen.getByRole("heading", {
          name: locale === "es" ? "Aún no hay partidos" : "No matches yet",
        }),
      ).toBeTruthy();
      expect(screen.getByRole("link", { name: label }).getAttribute("href")).toBe(
        `/liga-norte/cmp_apertura/${section}`,
      );
    },
  );

  it("does not promise future fixtures in a finished competition", async () => {
    await renderEs(
      <PortalCalendarView calendar={{ timeZone: "America/Lima", entries: [] }} status="finished" />,
    );
    expect(screen.getByRole("heading", { name: "No hay partidos publicados" })).toBeTruthy();
    expect(screen.queryByText(/Las fechas y los rivales/)).toBeNull();
  });

  it("shows the official score and next fixture once, with the current table and leaders", async () => {
    vi.spyOn(timeZones, "getBrowserTimeZone").mockReturnValue("Europe/Madrid");
    await renderEs(
      <PortalCoverView
        competition={publicCompetitionFixture}
        calendar={{ timeZone: "America/Lima", entries: publicCalendarFixture }}
        leaders={coverLeadersFromRankings([publicRankingFixture])}
        portalRef={portalRefFixture}
        standings={publicStandingsFixture}
      />,
    );
    expect(screen.queryByText("Podio oficial")).toBeNull();
    expect(screen.getByRole("article", { name: "Partido destacado" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Tabla oficial" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Líderes individuales" })).toBeTruthy();
    const leaders = within(screen.getByRole("list", { name: "Líderes individuales" }));
    expect(leaders.getByRole("link", { name: /\+1 sobre ElTanque/ }).getAttribute("href")).toBe(
      "/liga-norte/cmp_apertura/rankings?kind=scorer",
    );
    expect(screen.getByLabelText("Resultado oficial 2–1")).toBeTruthy();
    const match = within(screen.getByRole("article", { name: "Partido destacado" }));
    expect(
      match.getByRole("link", {
        name: "Ver partidos de Atlético Norte",
        description: /Posición 1.*Puntos 3/,
      }),
    ).toBeTruthy();
    expect(
      match.getByRole("link", {
        name: "Ver partidos de Real Sur",
        description: /Posición 2.*Puntos 0/,
      }),
    ).toBeTruthy();
    const next = within(screen.getByRole("article", { name: "Próximo enfrentamiento" }));
    expect(
      next.getByRole("link", { name: "Ver partidos de Deportivo Este" }).getAttribute("href"),
    ).toBe("/liga-norte/cmp_apertura/calendar?team=Deportivo+Este");
    const teamMatches = next.getByRole("link", { name: "Ver partidos de Real Sur" });
    expect(
      new URL(teamMatches.getAttribute("href") ?? "", window.location.origin).searchParams.get(
        "team",
      ),
    ).toBe("Real Sur");
    expect(match.getByText(/20:00 · America\/Lima/)).toBeTruthy();
    expect(match.queryByText(/Tu hora/)).toBeNull();
    const tournament = within(next.getByTitle("America/Lima"));
    expect(tournament.getByText("Torneo · Lima")).toBeTruthy();
    expect(tournament.getByText("20:00")).toBeTruthy();
    expect(tournament.getByText(/9 nov/)).toBeTruthy();
    const local = within(next.getByTitle("Europe/Madrid"));
    expect(local.getByText("Tu hora · Madrid")).toBeTruthy();
    expect(local.getByText("02:00")).toBeTruthy();
    expect(local.getByText(/10 nov/)).toBeTruthy();
    const remaining = within(screen.getByRole("region", { name: "Próximos enfrentamientos" }));
    expect(remaining.getAllByRole("article")).toHaveLength(1);
    expect(remaining.getByRole("link", { name: "Ver jornada 2" }).getAttribute("href")).toMatch(
      /^\/liga-norte\/cmp_apertura\/calendar#calendar-match-/,
    );
    expect(remaining.getByText("J2")).toBeTruthy();
    expect(remaining.getByText("Jornada 2")).toBeTruthy();
    expect(within(remaining.getByTitle("America/Lima")).getByText("21:30")).toBeTruthy();
    const viewer = within(remaining.getByTitle("Europe/Madrid"));
    expect(viewer.getByText("03:30")).toBeTruthy();
    expect(viewer.getByText(/Tu hora · .*10 nov/)).toBeTruthy();
    for (const team of ["Unión Oeste", "Atlético Norte"]) {
      const link = remaining.getByRole("link", { name: `Ver partidos de ${team}` });
      const url = new URL(link.getAttribute("href") ?? "", window.location.origin);
      expect(url.pathname).toBe("/liga-norte/cmp_apertura/calendar");
      expect(url.searchParams.get("team")).toBe(team);
    }
    expect(screen.getByRole("link", { name: "Ver calendario completo" }).getAttribute("href")).toBe(
      "/liga-norte/cmp_apertura/calendar",
    );
  });

  it("keeps a single tournament clock for a scheduled match on a paused cover in the same zone", async () => {
    vi.spyOn(timeZones, "getBrowserTimeZone").mockReturnValue("America/Lima");
    await renderIn(
      "en",
      <PortalCoverView
        competition={{ ...publicCompetitionFixture, status: "paused" }}
        calendar={{ timeZone: "America/Lima", entries: publicCalendarFixture }}
        portalRef={portalRefFixture}
      />,
    );
    const match = within(screen.getByRole("article", { name: "Scheduled" }));
    expect(match.getByText("Tournament · Lima")).toBeTruthy();
    expect(match.getByText(/08:00 PM/i)).toBeTruthy();
    expect(match.getByText(/Nov 9/)).toBeTruthy();
    expect(match.queryByText(/Your time/)).toBeNull();
    const remaining = within(
      screen.getByRole("article", { name: "Unión Oeste against Atlético Norte" }),
    );
    expect(remaining.getByText(/09:30 PM/i)).toBeTruthy();
    expect(remaining.getByText(/Lima · .*Nov 9/)).toBeTruthy();
    expect(remaining.queryByText(/Your time/)).toBeNull();
    expect(screen.queryByRole("article", { name: "Next match" })).toBeNull();
  });

  it("compares only published players on the cover and keeps equal displayed ratings in order", async () => {
    const [first, second] = publicRankingFixture.rows;
    if (!first || !second) throw new Error("missing ranking rows");
    await renderIn(
      "en",
      <PortalCoverView
        competition={publicCompetitionFixture}
        calendar={null}
        portalRef={portalRefFixture}
        leaders={coverLeadersFromRankings([
          { ...publicRankingFixture, rows: [] },
          { ...publicRankingFixture, kind: "assister", rows: [{ ...first, teamName: null }] },
          {
            ...publicRankingFixture,
            kind: "rating",
            rows: [
              { ...first, value: 8.254 },
              { ...second, value: 8.251 },
            ],
          },
        ])}
      />,
    );
    const leaders = within(screen.getByRole("list", { name: "Individual leaders" }));
    expect(leaders.getAllByRole("link")).toHaveLength(2);
    const rating = leaders.getByRole("link", { name: /Same value as ElTanque/ });
    expect(rating.getAttribute("href")).toBe("/liga-norte/cmp_apertura/rankings?kind=rating");
    expect(within(rating).getByText("Nico_10")).toBeTruthy();
    expect(within(rating).getByText("8.25")).toBeTruthy();
    const assists = leaders.getByRole("link", { name: /Assists/ });
    expect(assists.getAttribute("href")).toBe("/liga-norte/cmp_apertura/rankings?kind=assister");
    expect(assists.textContent).not.toMatch(/ElTanque|ahead|Same value|null/);
  });

  it.each([
    ["league-playoffs", false],
    ["groups-knockout", false],
    ["league-playoffs", true],
    ["groups-knockout", true],
  ] as const)(
    "lands on the exact result when both stages have round one in %s (graphic refs: %s)",
    async (format, hasGraphics) => {
      const [entry] = publicCalendarFixture;
      if (!entry) throw new Error("missing result");
      const league = { ...entry, roundRef: hasGraphics ? "l".repeat(22) : undefined };
      const playoff = {
        ...entry,
        roundRef: hasGraphics ? "p".repeat(22) : undefined,
        homeTeamName: "Águilas & Sur + #1",
        scheduledStartAt: "2026-12-03T01:00:00Z",
      };
      const final = {
        ...entry,
        roundRef: hasGraphics ? "f".repeat(22) : undefined,
        homeTeamName: "Finalista",
        roundNumber: 2,
        // The calendar may highlight the other match when equal kickoffs reorder.
        scheduledStartAt: playoff.scheduledStartAt,
      };
      const calendar = { timeZone: "America/Lima", entries: [final, playoff, league] };
      const cover = await renderEs(
        <PortalCoverView
          calendar={calendar}
          competition={{ ...publicCompetitionFixture, format }}
          portalRef={portalRefFixture}
        />,
      );
      const recent = within(screen.getByRole("region", { name: "Últimos resultados" }));
      const hashes = recent
        .getAllByRole("link")
        .map((link) => new URL(link.getAttribute("href") ?? "", window.location.origin).hash)
        .filter(Boolean);
      expect(hashes).toHaveLength(2);
      const [first, second] = hashes;
      expect(first).not.toBe(second);
      cover.unmount();
      const previous = window.location.hash;
      try {
        window.history.replaceState(null, "", first);
        await renderEs(
          <PortalCalendarView calendar={{ ...calendar, entries: [playoff, final, league] }} />,
          "/liga-norte/cmp_apertura/calendar" + first,
        );
        const target = screen.getByRole("article", { name: "Águilas & Sur + #1 contra Real Sur" });
        expect(document.activeElement).toBe(target);
        expect("#" + target.id).toBe(first);
        expect(
          "#" + screen.getByRole("article", { name: "Atlético Norte contra Real Sur" }).id,
        ).toBe(second);
      } finally {
        window.history.replaceState(null, "", previous || window.location.pathname);
      }
    },
  );

  it("visibly identifies both simultaneous fixtures and focuses each match from the cover", async () => {
    const scheduled = publicCalendarFixture[2];
    if (!scheduled) throw new Error("missing fixture");
    const match = { ...scheduled, roundNumber: 1 };
    const entries = [
      match,
      { ...match, homeTeamName: "Atlético Norte", awayTeamName: "Unión Oeste" },
      { ...match, homeTeamName: "Puerto FC", awayTeamName: "Los Halcones" },
    ];
    const calendar = { timeZone: "America/Lima", entries };
    const cover = await renderEs(
      <PortalCoverView
        competition={{ ...publicCompetitionFixture, format: "league-playoffs" }}
        calendar={calendar}
        portalRef={portalRefFixture}
      />,
    );
    const section = within(screen.getByRole("region", { name: "Próximos enfrentamientos" }));
    const links = entries.slice(1).map(({ homeTeamName, awayTeamName }) => {
      const name = homeTeamName + " contra " + awayTeamName;
      const link = section.getByRole("link", { name: new RegExp(name) });
      expect(link.textContent).toContain(homeTeamName);
      return { name, hash: new URL(link.getAttribute("href") ?? "", window.location.origin).hash };
    });
    cover.unmount();
    const previous = window.location.href;
    try {
      for (const { name, hash } of links) {
        window.history.replaceState(null, "", hash);
        const view = await renderEs(
          <PortalCalendarView calendar={calendar} />,
          "/liga-norte/cmp_apertura/calendar" + hash,
        );
        expect(document.activeElement).toBe(screen.getByRole("article", { name }));
        view.unmount();
      }
    } finally {
      window.history.replaceState(null, "", previous);
    }
  });

  it("links each visible round once in match order on both cover lists", async () => {
    const [result, , scheduled] = publicCalendarFixture;
    if (!result || !scheduled) throw new Error("missing matches");
    await renderEs(
      <PortalCoverView
        competition={{ ...publicCompetitionFixture, format: "league" }}
        calendar={{
          timeZone: "America/Lima",
          entries: [
            result,
            { ...result, roundNumber: 3, scheduledStartAt: "2026-10-19T01:00:00Z" },
            { ...result, roundNumber: 7, scheduledStartAt: "2026-10-26T01:00:00Z" },
            scheduled,
            { ...scheduled, roundNumber: 9, scheduledStartAt: "2026-11-17T01:00:00Z" },
            { ...scheduled, roundNumber: 9, scheduledStartAt: "2026-11-18T01:00:00Z" },
          ],
        }}
        portalRef={portalRefFixture}
      />,
    );
    const recent = within(screen.getByRole("region", { name: "Últimos resultados" }));
    const upcoming = within(screen.getByRole("region", { name: "Próximos enfrentamientos" }));
    expect(
      recent.getAllByRole("link", { name: /^Jornada / }).map((link) => link.getAttribute("href")),
    ).toEqual([
      "/liga-norte/cmp_apertura/calendar#calendar-round-7",
      "/liga-norte/cmp_apertura/calendar#calendar-round-3",
    ]);
    expect(upcoming.getByRole("link", { name: "Ver jornada 9" }).getAttribute("href")).toBe(
      "/liga-norte/cmp_apertura/calendar#calendar-round-9",
    );
  });

  it("links both clubs in earlier cover results, preserving the name and published score order", async () => {
    const [match] = publicCalendarFixture;
    if (!match) throw new Error("missing match");
    const earlier = {
      ...match,
      roundNumber: 12,
      homeTeamName: "Águilas & Sur + 1",
      awayTeamName: "Norte #2",
      scheduledStartAt: "2026-10-27T00:00:00.000Z",
      score: [
        { homeGoals: 1, awayGoals: 2 },
        { homeGoals: 3, awayGoals: 0 },
      ],
    };
    await renderIn(
      "en",
      <PortalCoverView
        competition={{ ...publicCompetitionFixture, status: "finished" }}
        calendar={{ timeZone: "America/Lima", entries: [earlier, match] }}
        portalRef={portalRefFixture}
      />,
    );
    const recent = within(screen.getByRole("region", { name: "Latest results" }));
    expect(recent.getByRole("link", { name: "View round 12" }).getAttribute("href")).toBe(
      "/liga-norte/cmp_apertura/calendar#calendar-round-12",
    );
    expect(recent.getByText("R12")).toBeTruthy();
    expect(recent.getByText("Round 12")).toBeTruthy();
    expect(recent.getByLabelText("Official score 1–2 · 3–0")).toBeTruthy();
    for (const team of [earlier.homeTeamName, earlier.awayTeamName]) {
      const link = recent.getByRole("link", { name: `See matches for ${team}` });
      const url = new URL(link.getAttribute("href") ?? "", window.location.origin);
      expect(url.pathname).toBe("/liga-norte/cmp_apertura/calendar");
      expect([...url.searchParams]).toEqual([["team", team]]);
    }
  });

  it("keeps a club visible without linking it to an invalid calendar filter", async () => {
    const [scheduled] = publicCalendarFixture.filter((entry) => entry.status === "scheduled");
    if (!scheduled) throw new Error("missing scheduled match");
    const name = "A".repeat(121);
    await renderEs(
      <PortalCoverView
        competition={publicCompetitionFixture}
        calendar={{ timeZone: "America/Lima", entries: [{ ...scheduled, homeTeamName: name }] }}
        portalRef={portalRefFixture}
      />,
    );
    const match = within(screen.getByRole("article", { name: "Partido destacado" }));
    expect(match.getByText(name)).toBeTruthy();
    expect(match.getAllByRole("link")).toHaveLength(1);
    expect(match.getByRole("link", { name: "Ver partidos de Deportivo Este" })).toBeTruthy();
  });

  it("links only rows with a public team reference from the cover", async () => {
    await renderEs(
      <PortalCoverView
        competition={publicCompetitionFixture}
        calendar={{ timeZone: "America/Lima", entries: publicCalendarFixture }}
        portalRef={portalRefFixture}
        standings={{
          ...publicStandingsFixture,
          rows: publicStandingsFixture.rows.map((row) =>
            row.teamName === publicTeamFixture.name
              ? { ...row, teamRef: publicTeamFixture.ref }
              : row,
          ),
        }}
      />,
    );
    const table = within(screen.getByRole("table"));
    expect(table.getByRole("link", { name: "Real Sur" }).getAttribute("href")).toBe(
      "/liga-norte/cmp_apertura/teams/Zk3pQ9wX1aB2",
    );
    expect(table.queryByRole("link", { name: "Atlético Norte" })).toBeNull();
  });

  it("keeps the top five and both featured clubs in table order with their net points", async () => {
    await renderEs(
      <PortalCoverView
        competition={publicCompetitionFixture}
        calendar={{ timeZone: "America/Lima", entries: publicCalendarFixture }}
        portalRef={portalRefFixture}
        standings={publicCoverStandingsFixture}
      />,
    );
    const table = within(screen.getByRole("table"));
    expect(table.getByText("Costa Azul")).toBeTruthy();
    expect(table.queryByText("Club Central")).toBeNull();
    expect(table.getByText("1 equipo intermedio")).toBeTruthy();
    expect(table.getByText("2 equipos intermedios")).toBeTruthy();
    const [awayRow, homeRow] = table.getAllByRole("row", { name: /Partido destacado/ });
    if (!awayRow || !homeRow) throw new Error("missing featured clubs");
    const away = within(awayRow);
    expect(away.getByRole("link", { name: "Real Sur" }).getAttribute("href")).toBe(
      "/liga-norte/cmp_apertura/teams/Zk3pQ9wX1aB2",
    );
    expect(away.getByText("9")).toBeTruthy();
    expect(away.getByText("3 puntos descontados por sanción")).toBeTruthy();
    expect(within(homeRow).getByText("Atlético Norte")).toBeTruthy();
  });

  it("counts skipped rows rather than position numbers when a featured club is in the top five", async () => {
    const rows = publicCoverStandingsFixture.rows.map((row, index) => {
      if (index === 0) return { ...row, teamName: "Atlético Norte" };
      return { ...row, position: index === 6 ? 12 : row.position };
    });
    await renderIn(
      "en",
      <PortalCoverView
        competition={publicCompetitionFixture}
        calendar={{ timeZone: "America/Lima", entries: publicCalendarFixture }}
        portalRef={portalRefFixture}
        standings={{ ...publicCoverStandingsFixture, rows: rows.slice(0, 7) }}
      />,
    );
    const table = within(screen.getByRole("table"));
    expect(table.getByText("Atlético Norte")).toBeTruthy();
    expect(table.getByText("1 team in between")).toBeTruthy();
    expect(table.getByText("12")).toBeTruthy();
    expect(table.getByRole("link", { name: "Real Sur" })).toBeTruthy();
  });

  it("features the earliest scheduled fixture before approval without inventing a score", async () => {
    vi.spyOn(timeZones, "getBrowserTimeZone").mockReturnValue("America/Lima");
    await renderIn(
      "en",
      <PortalCoverView
        competition={publicCompetitionFixture}
        calendar={{ timeZone: "America/Lima", entries: publicCalendarFixture.slice(1) }}
        portalRef={portalRefFixture}
      />,
    );
    const featured = within(screen.getByRole("article", { name: "Featured match" }));
    expect(featured.getByText("Real Sur")).toBeTruthy();
    expect(featured.getByText("Deportivo Este")).toBeTruthy();
    expect(screen.queryByLabelText(/Official score/)).toBeNull();
    expect(featured.getByText("vs")).toBeTruthy();
    expect(featured.getByText("Tournament · Lima")).toBeTruthy();
    expect(featured.getByText(/Nov 9/)).toBeTruthy();
    expect(featured.getByText(/08:00 PM/i)).toBeTruthy();
    expect(featured.queryByText(/Your time|America\/Lima/)).toBeNull();
    expect(screen.getByRole("link", { name: "Teams" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Rules" })).toBeTruthy();
  });

  it("pairs the viewer's kickoff with the correct day across midnight and retains competition time", async () => {
    vi.spyOn(timeZones, "getBrowserTimeZone").mockReturnValue("Europe/Madrid");
    await renderEs(
      <PortalCoverView
        competition={{ ...publicCompetitionFixture, status: "paused", format: "knockout" }}
        calendar={{ timeZone: "America/Lima", entries: publicCalendarFixture.slice(2, 3) }}
        portalRef={portalRefFixture}
      />,
    );
    const featured = within(screen.getByRole("article", { name: "Partido destacado" }));
    expect(featured.getByText("Programado")).toBeTruthy();
    expect(featured.getByText("vs")).toBeTruthy();
    const tournament = within(featured.getByTitle("America/Lima"));
    expect(tournament.getByText("Torneo · Lima")).toBeTruthy();
    expect(tournament.getByText("20:00")).toBeTruthy();
    expect(tournament.getByText(/9 nov/)).toBeTruthy();
    const local = within(featured.getByTitle("Europe/Madrid"));
    expect(local.getByText("Tu hora · Madrid")).toBeTruthy();
    expect(local.getByText("02:00")).toBeTruthy();
    expect(local.getByText(/10 nov/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Bracket" })).toBeTruthy();
  });

  it("shows one kickoff when the browser resolves the competition zone to an alias", async () => {
    const timeZone = "America/Argentina/Buenos_Aires";
    vi.spyOn(timeZones, "getBrowserTimeZone").mockReturnValue(
      new Intl.DateTimeFormat("es", { timeZone }).resolvedOptions().timeZone,
    );
    await renderEs(
      <PortalCoverView
        competition={publicCompetitionFixture}
        calendar={{ timeZone, entries: publicCalendarFixture.slice(2, 3) }}
        portalRef={portalRefFixture}
      />,
    );
    const featured = within(screen.getByRole("article", { name: "Partido destacado" }));
    expect(featured.getByText("Torneo · Buenos Aires")).toBeTruthy();
    expect(featured.getByText("22:00")).toBeTruthy();
    expect(featured.queryByText(/Tu hora/)).toBeNull();
  });

  it("keeps overdue fixtures pending and never fabricates a next opponent", async () => {
    await renderEs(
      <PortalCoverView
        competition={publicCompetitionFixture}
        calendar={{ timeZone: "America/Lima", entries: publicCalendarFixture.slice(1, 2) }}
        portalRef={portalRefFixture}
      />,
    );
    expect(screen.getByText("Pendiente de resultado")).toBeTruthy();
    expect(screen.queryByText(/Tu hora/)).toBeNull();
    expect(screen.queryByText("Próximo enfrentamiento")).toBeNull();
    expect(screen.queryByText("Último resultado oficial")).toBeNull();
  });

  it("keeps approved legs separate, shows their origin and links to the knockout path", async () => {
    const [entry] = publicCalendarFixture;
    if (!entry) throw new Error("missing match");
    await renderEs(
      <PortalCoverView
        competition={{ ...publicCompetitionFixture, format: "knockout" }}
        calendar={{
          timeZone: "America/Lima",
          entries: [
            {
              ...entry,
              resultOrigin: "manual_result",
              score: [
                { homeGoals: 3, awayGoals: 0 },
                { homeGoals: 0, awayGoals: 1 },
              ],
            },
          ],
        }}
        portalRef={portalRefFixture}
      />,
    );
    const featured = within(screen.getByRole("article", { name: "Partido destacado" }));
    expect(featured.getByLabelText("Resultado oficial 3–0 · 0–1")).toBeTruthy();
    expect(featured.getByText("P1")).toBeTruthy();
    expect(featured.getByText("P2")).toBeTruthy();
    expect(featured.queryByLabelText("Resultado oficial 3–1")).toBeNull();
    expect(screen.getByText("Resultado manual")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Bracket" }).getAttribute("href")).toBe(
      "/liga-norte/cmp_apertura/bracket",
    );
    expect(screen.queryByRole("link", { name: "Tabla" })).toBeNull();
  });

  it("never presents the first group as the competition leader", async () => {
    await renderEs(
      <PortalCoverView
        competition={{ ...publicCompetitionFixture, format: "groups-knockout" }}
        calendar={{ timeZone: "America/Lima", entries: publicCalendarFixture }}
        portalRef={portalRefFixture}
        standings={publicGroupStandingsFixture}
      />,
    );
    expect(screen.getByRole("heading", { name: /Tabla oficial · Grupo A/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Tabla · Grupo A" }).getAttribute("href")).toBe(
      "/liga-norte/cmp_apertura/standings#standings-group-A",
    );
  });

  it("follows the featured clubs to their own group in both cover links, keeping published points", async () => {
    const [entry] = publicCalendarFixture;
    const [first, second] = publicGroupStandingsFixture.tables;
    if (!entry || !first || !second) throw new Error("missing match or groups");
    await renderEs(
      <PortalCoverView
        competition={{ ...publicCompetitionFixture, format: "groups-knockout" }}
        calendar={{
          timeZone: "America/Lima",
          entries: [{ ...entry, homeTeamName: "Deportivo Oeste", awayTeamName: "Unión Este" }],
        }}
        portalRef={portalRefFixture}
        standings={{
          ...publicGroupStandingsFixture,
          tables: [
            first,
            {
              ...second,
              rows: second.rows.map((row) =>
                row.teamName === "Deportivo Oeste"
                  ? { ...row, points: -1, pointsDeducted: 4 }
                  : row,
              ),
            },
          ],
        }}
      />,
    );
    const match = within(screen.getByRole("article", { name: "Partido destacado" }));
    expect(
      match.getByRole("link", {
        name: "Ver partidos de Deportivo Oeste",
        description: /Posición 2.*Puntos -1.*4 puntos descontados/,
      }),
    ).toBeTruthy();
    expect(
      match.getByRole("link", {
        name: "Ver partidos de Unión Este",
        description: /Posición 1.*Puntos 3/,
      }),
    ).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Tabla oficial · Grupo B" })).toBeTruthy();
    for (const name of ["Tabla · Grupo B", "Ver tabla completa"]) {
      expect(screen.getByRole("link", { name }).getAttribute("href")).toBe(
        "/liga-norte/cmp_apertura/standings#standings-group-B",
      );
    }
  });

  it("reserves the podium for a confirmed league finish and suppresses remaining fixtures", async () => {
    const competition = {
      ...publicCompetitionFixture,
      status: "finished" as const,
      format: "league" as const,
    };
    for (const championName of [null, "Real Sur", "Atlético Norte"]) {
      await renderEs(
        <PortalCoverView
          competition={{ ...competition, championName }}
          calendar={{ timeZone: "America/Lima", entries: publicCalendarFixture }}
          portalRef={portalRefFixture}
          standings={publicStandingsFixture}
        />,
      );
      expect(!!screen.queryByRole("heading", { name: "Podio oficial" })).toBe(
        championName === "Atlético Norte",
      );
      if (championName === "Atlético Norte") {
        const podium = within(screen.getByRole("list", { name: "Podio oficial" }));
        expect(podium.getAllByRole("listitem")).toHaveLength(2);
        expect(podium.getByText("1G · 0E · 0P")).toBeTruthy();
        expect(podium.queryByRole("link")).toBeNull();
      }
      expect(screen.queryByText("Próximo enfrentamiento")).toBeNull();
      expect(screen.queryByText("Deportivo Este")).toBeNull();
      cleanup();
    }
  });

  it("keeps the table when first place is withdrawn or shared", async () => {
    for (const withdrawn of [true, false]) {
      await renderEs(
        <PortalCoverView
          competition={{
            ...publicCompetitionFixture,
            status: "finished",
            format: "swiss",
            championName: "Atlético Norte",
          }}
          calendar={null}
          portalRef={portalRefFixture}
          standings={{
            ...publicStandingsFixture,
            rows: publicStandingsFixture.rows.map((row) =>
              withdrawn
                ? { ...row, withdrawn: row.position === 1 }
                : { ...row, position: 1, points: 3 },
            ),
          }}
        />,
      );
      expect(screen.getByRole("heading", { name: "Tabla oficial" })).toBeTruthy();
      expect(screen.queryByRole("heading", { name: "Podio oficial" })).toBeNull();
      cleanup();
    }
  });

  it("keeps published Swiss places, shared thirds, byes, profile links and net points", async () => {
    const [first, second] = publicStandingsFixture.rows;
    if (!first || !second) throw new Error("missing standings");
    await renderIn(
      "en",
      <PortalCoverView
        competition={{
          ...publicCompetitionFixture,
          status: "finished",
          format: "swiss",
          championName: first.teamName,
        }}
        calendar={null}
        portalRef={portalRefFixture}
        standings={{
          ...publicStandingsFixture,
          rows: [
            { ...first, byes: 1, points: 6 },
            { ...second, teamRef: publicTeamFixture.ref, points: 2, pointsDeducted: 1 },
            { ...second, teamName: "Unión Oeste", position: 3 },
            { ...second, teamName: "Deportivo Este", position: 3 },
            { ...second, teamName: "Fuera", position: 5, points: -1 },
          ],
        }}
      />,
    );
    const podium = within(screen.getByRole("list", { name: "Official podium" }));
    expect(podium.getAllByRole("listitem")).toHaveLength(4);
    expect(podium.getAllByText("#3")).toHaveLength(2);
    expect(podium.getByText(/1 bye/)).toBeTruthy();
    expect(podium.getByText("2 pts")).toBeTruthy();
    expect(podium.getByText("−1 pts")).toBeTruthy();
    expect(podium.getByRole("link", { name: /^Real Sur/ }).getAttribute("href")).toBe(
      `/liga-norte/cmp_apertura/teams/${publicTeamFixture.ref}`,
    );
    expect(podium.queryByText("Fuera")).toBeNull();
  });

  it("offers a retry when the calendar read failed instead of calling it unpublished", async () => {
    const onRetry = vi.fn();
    const empty = { ...publicStandingsFixture, rows: [] };
    await renderEs(
      <PortalCoverView
        competition={publicCompetitionFixture}
        calendar={null}
        onCalendarRetry={onRetry}
        portalRef={portalRefFixture}
        standings={empty}
      />,
    );
    expect(screen.queryByText("Calendario pendiente")).toBeNull();
    expect(screen.queryByRole("link", { name: /^Equipos/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it.each([
    ["es", 4, "league-playoffs", "Equipos 4 confirmados", "Reglamento Liga + playoffs"],
    ["es", 1, "swiss", "Equipos 1 confirmado", "Reglamento Sistema suizo"],
    ["es", 0, "groups-knockout", "Equipos 0 confirmados", "Reglamento Grupos + eliminación"],
    ["en", 4, "league", "Teams 4 confirmed", "Rules League"],
    ["en", 0, "knockout", "Teams 0 confirmed", "Rules Knockout"],
  ] as const)(
    "shows team count and format on the pending cover in %s with %i teams",
    async (locale, count, format, teams, rules) => {
      await renderIn(
        locale,
        <PortalCoverView
          competition={{ ...publicCompetitionFixture, approvedTeamCount: count, format }}
          calendar={{ timeZone: "America/Lima", entries: [] }}
          portalRef={portalRefFixture}
        />,
        "/liga-norte/cmp_apertura",
      );
      expect(
        screen.getByRole("heading", {
          name: locale === "es" ? "Calendario pendiente" : "Fixtures pending",
        }),
      ).toBeTruthy();
      expect(screen.queryByRole("button")).toBeNull();
      expect(screen.getByRole("link", { name: teams }).getAttribute("href")).toBe(
        "/liga-norte/cmp_apertura/teams",
      );
      expect(screen.getByRole("link", { name: rules }).getAttribute("href")).toBe(
        "/liga-norte/cmp_apertura/rules",
      );
      expect(screen.getAllByRole("link")).toHaveLength(2);
    },
  );

  it.each([
    ["es", 4, "liga-norte", "Ver equipos 4 confirmados", "/liga-norte/cmp_apertura/teams"],
    ["es", 1, "liga-norte", "Ver equipos 1 confirmado", "/liga-norte/cmp_apertura/teams"],
    ["en", 1, "liga-norte", "View teams 1 confirmed", "/liga-norte/cmp_apertura/teams"],
    ["es", 0, "liga-norte", "Ver organización Liga Norte", "/liga-norte"],
    ["en", 0, "terms", "View organization Terms", "/o/terms"],
  ] as const)(
    "guides spectators from a finished cover without results in %s with %i teams for %s",
    async (locale, count, organizationSlug, label, path) => {
      await renderIn(
        locale,
        <PortalCoverView
          competition={{
            ...publicCompetitionFixture,
            status: "finished",
            approvedTeamCount: count,
          }}
          calendar={{ timeZone: "America/Lima", entries: [] }}
          portalRef={{ ...portalRefFixture, organizationSlug }}
        />,
        `/${organizationSlug}/cmp_apertura`,
      );
      expect(
        screen.getByRole("heading", {
          name: locale === "es" ? "Competición finalizada" : "Competition finished",
        }),
      ).toBeTruthy();
      expect(
        screen.getByText(
          locale === "es"
            ? "Sin resultados oficiales publicados."
            : "No official results published.",
        ),
      ).toBeTruthy();
      expect(screen.getByRole("link").getAttribute("href")).toBe(path);
      expect(screen.getByRole("link", { name: label })).toBeTruthy();
      expect(screen.queryByText(/Calendario pendiente|Fixtures pending/)).toBeNull();
    },
  );

  it("keeps published standings on a finished cover without calendar entries", async () => {
    await renderEs(
      <PortalCoverView
        competition={{ ...publicCompetitionFixture, status: "finished" }}
        calendar={{ timeZone: "America/Lima", entries: [] }}
        portalRef={portalRefFixture}
        standings={publicStandingsFixture}
      />,
    );
    expect(screen.getByText("Atlético Norte")).toBeTruthy();
    expect(screen.queryByText("Sin resultados oficiales publicados.")).toBeNull();
  });

  it("marks only the places the fixture sends to the playoffs, on the cover and the table", async () => {
    const [template] = publicStandingsFixture.rows;
    if (!template) throw new Error("fixture shape");
    const standings = {
      ...publicStandingsFixture,
      qualifyingSpots: 2,
      rows: Array.from({ length: 6 }, (_, index) => ({
        ...template,
        position: index + 1,
        teamName: `Equipo ${index + 1}`,
      })),
    };
    await renderEs(
      <PortalCoverView
        competition={publicCompetitionFixture}
        calendar={null}
        portalRef={portalRefFixture}
        standings={standings}
      />,
    );
    expect(screen.getByText("Los dos primeros pasan al playoff")).toBeTruthy();
    cleanup();

    await renderEs(<PortalStandingsView standings={standings} />);
    expect(screen.getByText("Los dos primeros pasan al playoff")).toBeTruthy();
  });
});

describe("tables", () => {
  it("renders the official table with KPI summary and form strip", async () => {
    await renderEs(<PortalStandingsView standings={publicStandingsFixture} />);
    expect(screen.getByText(/0?3:00 · UTC/)).toBeTruthy();
    expect(screen.getByRole("region", { name: "Resumen de la clasificación" })).toBeTruthy();
    expect(screen.getByRole("cell", { name: /Atlético Norte/ })).toBeTruthy();
    expect(screen.getByRole("cell", { name: "-1" })).toBeTruthy();
    expect(screen.getByRole("row", { name: /Atlético Norte.*Victoria/ })).toBeTruthy();
  });

  it.each([
    ["es", "Aún no hay tabla", "Ver calendario"],
    ["en", "No table yet", "View calendar"],
  ] as const)(
    "links the empty table to this competition's calendar in %s",
    async (locale, title, action) => {
      await renderIn(
        locale,
        <PortalStandingsView
          portalRef={portalRefFixture}
          standings={{ ...publicStandingsFixture, rows: [] }}
        />,
      );
      expect(screen.getByRole("heading", { name: title })).toBeTruthy();
      expect(screen.getByRole("link", { name: action }).getAttribute("href")).toBe(
        "/liga-norte/cmp_apertura/calendar",
      );
    },
  );

  it("announces only published form outcomes and distinguishes missing form from no matches", async () => {
    const [leader, second] = publicStandingsFixture.rows;
    if (!leader || !second) throw new Error("fixture shape");
    await renderEs(
      <PortalStandingsView
        standings={{
          ...publicStandingsFixture,
          rows: [
            { ...leader, played: 2, draws: 1, points: 4, form: ["win", "draw"] },
            { ...second, form: [] },
          ],
        }}
      />,
    );
    expect(screen.getByRole("row", { name: /Atlético Norte.*Victoria,\s*Empate/ })).toBeTruthy();
    const team = within(screen.getByRole("row", { name: /Real Sur/ }));
    expect(team.getByRole("cell", { name: "Forma reciente no disponible" })).toBeTruthy();
    expect(team.queryByText("Derrota")).toBeNull();
    cleanup();
    await renderIn("en", <PortalStandingsView standings={publicCoverStandingsFixture} />);
    expect(screen.getByRole("row", { name: /Real Sur.*Recent form unavailable/ })).toBeTruthy();
  });

  it("jumps to each published group without hiding the other table or changing its cut", async () => {
    await renderEs(<PortalStandingsView standings={publicGroupStandingsFixture} />);
    const index = screen.getByRole("navigation", { name: "Grupos" });
    for (const [name, team] of [
      ["Grupo A", "Atlético Norte"],
      ["Grupo B", "Unión Este"],
    ] as const) {
      const link = within(index).getByRole("link", { name });
      const heading = screen.getByRole("heading", { name });
      expect(link.getAttribute("href")).toBe(`#${heading.id}`);
      const table = screen.getByRole("group", { name });
      expect(within(table).getByRole("row", { name: new RegExp(team) })).toBeTruthy();
    }
    expect(screen.getAllByText("El primero clasifica a la siguiente fase")).toHaveLength(2);
    for (const back of screen.getAllByRole("link", { name: "Grupos" })) {
      expect(back.getAttribute("href")).toBe(`#${index.id}`);
    }
  });

  it("steps between published groups across an unlabelled stage, keeping table fragments", async () => {
    const [first, second] = publicGroupStandingsFixture.tables;
    if (!first || !second) throw new Error("fixture shape");
    await renderEs(
      <PortalStandingsView
        standings={{
          ...publicGroupStandingsFixture,
          tables: [second, { ...first, stageKind: "league", groupLabel: null }, first],
        }}
      />,
    );
    expect(screen.getByRole("button", { name: "Grupo B" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Grupo siguiente" }).getAttribute("href")).toBe(
      "#standings-group-A",
    );
    expect(screen.getByRole("link", { name: "Grupo anterior" }).getAttribute("href")).toBe(
      "#standings-group-B",
    );
    for (const name of ["Grupo anterior", "Grupo siguiente"]) {
      expect(screen.getByRole("button", { name }).hasAttribute("disabled")).toBe(true);
    }
  });

  it("shares the selected published table fragment independently of the incoming URL", async () => {
    const [first, second] = publicGroupStandingsFixture.tables;
    if (!first || !second) throw new Error("fixture shape");
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { share });
    const path = "/liga-norte/cmp_apertura/standings";
    await renderEs(
      <PortalStandingsView
        share={{ origin: "https://futrob.app", path, title: "Apertura" }}
        standings={{
          ...publicGroupStandingsFixture,
          tables: [second, { ...first, stageKind: "league", groupLabel: null }, first],
        }}
      />,
      path + "?return=discard#unrelated",
    );
    fireEvent.click(screen.getByRole("button", { name: "Compartir Grupo A" }));
    expect(share).toHaveBeenCalledWith({
      title: "Apertura · Grupo A",
      url: "https://futrob.app" + path + "#standings-group-A",
    });
  });

  it("omits jump and share controls for a single published group", async () => {
    await renderIn(
      "en",
      <PortalStandingsView
        share={{
          origin: "https://futrob.app",
          path: "/liga-norte/cmp_apertura/standings",
          title: "Apertura",
        }}
        standings={{
          ...publicGroupStandingsFixture,
          tables: publicGroupStandingsFixture.tables.slice(0, 1),
        }}
      />,
    );
    expect(screen.getByRole("heading", { name: "Group A" })).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Groups" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Group A|Previous group|Next group/ })).toBeNull();
  });

  it("offers the statistics for every group before JavaScript loads", () => {
    const container = document.createElement("div");
    container.innerHTML = renderToStaticMarkup(
      <PresentationTestProvider initialLocale="es">
        <PortalStandingsView
          share={{
            origin: "https://futrob.app",
            path: "/liga-norte/cmp_apertura/standings",
            title: "Apertura",
          }}
          standings={publicGroupStandingsFixture}
        />
      </PresentationTestProvider>,
    );
    const initial = within(container);
    const index = initial.getByRole("navigation", { name: "Grupos" });
    expect(within(index).getByRole("link", { name: "Grupo B" }).getAttribute("href")).toBe(
      "#standings-group-B",
    );
    expect(initial.queryByRole("button", { name: "Grupo A" })).toBeNull();
    fireEvent.click(initial.getByLabelText("Compartir Grupo B"));
    expect(
      initial.getByRole("textbox", { name: "Enlace público · Apertura · Grupo B" }),
    ).toHaveProperty(
      "value",
      "https://futrob.app/liga-norte/cmp_apertura/standings#standings-group-B",
    );
    const toggle = initial.getByText("Más estadísticas");
    fireEvent.click(toggle);
    for (const club of ["Atlético Norte", "Unión Este"]) {
      const stats = within(initial.getByLabelText(club));
      expect(stats.getByText("Goles en contra")).toBeTruthy();
    }
    expect(initial.getByText("Menos estadísticas")).toBeTruthy();
  });

  it("expands team statistics and collapses them without changing the net points", async () => {
    const [first] = publicStandingsFixture.rows;
    if (!first) throw new Error("fixture shape");
    await renderEs(
      <PortalStandingsView
        standings={{
          ...publicStandingsFixture,
          rows: [{ ...first, points: 2, pointsDeducted: 1 }],
        }}
      />,
    );
    expect(screen.queryByRole("navigation", { name: "Grupos" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Más estadísticas", expanded: false }));
    const details = within(screen.getByLabelText("Atlético Norte"));
    expect(details.getByText("Goles a favor")).toBeTruthy();
    expect(details.getAllByRole("definition").map((stat) => stat.textContent)).toEqual([
      "1",
      "0",
      "0",
      "2",
      "1",
    ]);
    const netPoints = () => screen.getByRole("cell", { name: "2 1 punto descontado por sanción" });
    expect(netPoints()).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Menos estadísticas", expanded: true }));
    expect(screen.queryByLabelText("Atlético Norte")).toBeNull();
    expect(netPoints()).toBeTruthy();
  });

  it("shows a sanction's deducted points next to the net total, only on the deducted row", async () => {
    const [leader, second] = publicStandingsFixture.rows;
    if (!leader || !second) throw new Error("fixture shape");
    await renderEs(
      <PortalStandingsView
        standings={{
          ...publicStandingsFixture,
          rows: [
            { ...leader, pointsDeducted: 0 },
            { ...second, points: 0, pointsDeducted: 3 },
          ],
        }}
      />,
    );
    const deducted = within(screen.getByRole("row", { name: /Real Sur/ }));
    expect(deducted.getByText("−3 pts")).toBeTruthy();
    expect(deducted.getByText("3 puntos descontados por sanción")).toBeTruthy();
    const clean = within(screen.getByRole("row", { name: /Atlético Norte/ }));
    expect(clean.queryByText(/descontad/)).toBeNull();
    expect(clean.queryByText(/−\d+ pts/)).toBeNull();
  });

  it("says a single deducted point in English", async () => {
    const [leader] = publicStandingsFixture.rows;
    if (!leader) throw new Error("fixture shape");
    await renderIn(
      "en",
      <PortalStandingsView
        standings={{ ...publicStandingsFixture, rows: [{ ...leader, pointsDeducted: 1 }] }}
      />,
    );
    expect(screen.getByText("−1 pts")).toBeTruthy();
    expect(screen.getByText("1 point deducted by sanction")).toBeTruthy();
  });

  it("links a team to its page when the row carries its public reference", async () => {
    const [leader, second] = publicStandingsFixture.rows;
    if (!leader || !second) throw new Error("fixture shape");
    await renderEs(
      <PortalStandingsView
        portalRef={portalRefFixture}
        standings={{
          ...publicStandingsFixture,
          rows: [{ ...leader, teamRef: "Zk3pQ9wX1aB2" }, second],
        }}
      />,
    );
    expect(screen.getByRole("link", { name: "Atlético Norte" }).getAttribute("href")).toBe(
      "/liga-norte/cmp_apertura/teams/Zk3pQ9wX1aB2",
    );
    expect(screen.queryByRole("link", { name: "Real Sur" })).toBeNull();
    expect(screen.getByText("Real Sur")).toBeTruthy();
  });

  it.each([
    [
      "es",
      "scorer",
      "Sin datos de goleadores",
      { official: 3, total: 6 },
      "Ver calendario 3 de 6 oficiales",
    ],
    [
      "en",
      "assister",
      "No assist data",
      { official: 0, total: 6 },
      "View calendar 0 of 6 official",
    ],
    ["es", "rating", "Sin datos de rating", null, "Ver calendario"],
    ["es", "mvp", "Sin datos de MVP", { official: 0, total: 0 }, "Ver calendario"],
    ["es", "goalkeeper", "Sin datos de porteros", { official: 7, total: 6 }, "Ver calendario"],
  ] as const)(
    "links an empty %s %s ranking to the calendar with available progress",
    async (locale, kind, title, progress, label) => {
      await renderIn(
        locale,
        <PortalRankingView
          portalRef={portalRefFixture}
          progress={progress}
          ranking={{ kind, rows: [], updatedAt: null }}
        />,
        `/liga-norte/cmp_apertura/rankings?kind=${kind}`,
      );
      expect(screen.getByRole("heading", { name: title })).toBeTruthy();
      expect(screen.getByRole("link", { name: label }).getAttribute("href")).toBe(
        "/liga-norte/cmp_apertura/calendar",
      );
      expect(screen.queryByRole("searchbox")).toBeNull();
      if (kind === "goalkeeper") expect(screen.getByText(/menos goles/)).toBeTruthy();
    },
  );

  it("shows the ranking leader, criterion, search filter, and links every kind", async () => {
    await renderEs(
      <PortalRankingView portalRef={portalRefFixture} ranking={publicRankingFixture} />,
    );
    const summary = within(screen.getByRole("region", { name: "Resumen del ranking" }));
    expect(summary.getByText("Nico_10")).toBeTruthy();
    expect(summary.getByText("+1 sobre ElTanque")).toBeTruthy();
    const details = screen.getByRole("button", { name: "Detalles" });
    expect(details.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(details);
    const comparison = within(screen.getByRole("region", { name: "Comparación del líder" }));
    expect(comparison.getByText("Nico_10")).toBeTruthy();
    expect(comparison.getByText("ElTanque")).toBeTruthy();
    expect(comparison.getByText("2,00")).toBeTruthy();
    expect(comparison.getByText("1,00")).toBeTruthy();
    fireEvent.click(details);
    expect(screen.queryByRole("region", { name: "Comparación del líder" })).toBeNull();
    expect(screen.getByText("Más goles en partidos oficiales aprobados.")).toBeTruthy();
    expect(screen.getByRole("cell", { name: /Nico_10/ })).toBeTruthy();
    const kinds = within(screen.getByRole("navigation", { name: "Tipo de ranking" }));
    expect(kinds.getByRole("link", { name: "Goleadores" }).getAttribute("aria-current")).toBe(
      "page",
    );
    expect(kinds.getByRole("link", { name: "Asistencias" }).getAttribute("href")).toBe(
      "/liga-norte/cmp_apertura/rankings?kind=assister",
    );

    const search = screen.getByRole("searchbox", { name: "Buscar jugador" });
    fireEvent.change(search, { target: { value: "  atletico " } });
    expect(screen.getByRole("cell", { name: /Nico_10/ })).toBeTruthy();
    expect(screen.queryByRole("cell", { name: "Real Sur" })).toBeNull();
    fireEvent.change(search, { target: { value: "nadie" } });
    expect(screen.getByText("Ningún jugador coincide")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Ver calendario/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    expect(screen.getByRole("cell", { name: /Nico_10/ })).toBeTruthy();
    expect(document.activeElement).toBe(search);
  });

  it("keeps the published leader when text search only matches the runner-up", async () => {
    await renderEs(
      <PortalRankingView portalRef={portalRefFixture} ranking={publicRankingFixture} />,
    );
    const table = within(screen.getByRole("table"));
    expect(table.getByRole("columnheader", { name: "Equipo" })).toBeTruthy();
    const leader = within(table.getByRole("row", { name: /Nico_10/ }));
    expect(leader.getByText("+1 sobre ElTanque")).toBeTruthy();
    fireEvent.click(leader.getByRole("button", { name: "Detalles" }));
    expect(screen.getByText(/Mejor ritmo por PJ/)).toBeTruthy();

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Tanque" } });
    expect(table.queryByRole("button", { name: "Detalles" })).toBeNull();
    expect(table.getByRole("cell", { name: "Real Sur" })).toBeTruthy();
    const summary = within(screen.getByRole("region", { name: "Resumen del ranking" }));
    const comparison = within(summary.getByRole("region", { name: "Comparación del líder" }));
    expect(comparison.getByText("Nico_10")).toBeTruthy();
    expect(comparison.getByText("ElTanque")).toBeTruthy();
    fireEvent.click(summary.getByRole("button", { name: "Detalles", expanded: true }));
    expect(summary.getByText("Nico_10")).toBeTruthy();
  });

  it("preserves overall positions on a shared team ranking and carries the team across categories", async () => {
    const onTeamChange = vi.fn();
    await renderEs(
      <PortalRankingView
        portalRef={portalRefFixture}
        ranking={publicRankingFixture}
        team="Real Sur"
        onTeamChange={onTeamChange}
      />,
    );
    expect(screen.getByText("Líder del equipo · N.º 2 general")).toBeTruthy();
    const teamLeader = within(screen.getByRole("row", { name: /ElTanque/ }));
    fireEvent.click(teamLeader.getByRole("button", { name: "Detalles" }));
    const performance = within(screen.getByRole("region", { name: "Rendimiento del líder" }));
    expect(performance.getByText("ElTanque")).toBeTruthy();
    expect(performance.queryByText("Nico_10")).toBeNull();
    fireEvent.click(teamLeader.getByRole("button", { name: "Detalles" }));
    expect(screen.getByRole("cell", { name: /ElTanque/ })).toBeTruthy();
    expect(screen.queryByRole("cell", { name: /Nico_10/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Asistencias" }).getAttribute("href")).toBe(
      "/liga-norte/cmp_apertura/rankings?kind=assister&team=Real+Sur",
    );
    const search = screen.getByRole("searchbox", { name: "Buscar jugador" });
    fireEvent.change(search, { target: { value: "Nico" } });
    expect(screen.getByText("Ningún jugador coincide")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Limpiar búsqueda" }));
    expect(document.activeElement).toBe(search);
    expect(onTeamChange).not.toHaveBeenCalled();
    expect(screen.getByRole("cell", { name: /ElTanque/ })).toBeTruthy();
    expect(screen.queryByRole("cell", { name: /Nico_10/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    expect(onTeamChange).toHaveBeenCalledWith(undefined);
  });

  it("keeps the club on the way back from a category without its players", async () => {
    await renderEs(
      <PortalRankingView
        portalRef={portalRefFixture}
        ranking={{
          ...publicRankingFixture,
          kind: "assister",
          rows: publicRankingFixture.rows.slice(0, 1),
        }}
        team="Real Sur"
      />,
      "/liga-norte/cmp_apertura/rankings?kind=assister&team=Real+Sur",
    );
    expect(screen.getByText(/El equipo no figura en este ranking/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Goleadores" }).getAttribute("href")).toBe(
      "/liga-norte/cmp_apertura/rankings?kind=scorer&team=Real+Sur",
    );
  });

  it("compares the displayed ratings when the raw lead is below half a hundredth", async () => {
    const ranking = {
      ...publicRankingFixture,
      kind: "rating" as const,
      rows: publicRankingFixture.rows.map((row, index) => ({
        ...row,
        value: index === 0 ? 7.00625 : 7.004,
      })),
    };
    await renderEs(<PortalRankingView portalRef={portalRefFixture} ranking={ranking} />);
    const leader = within(screen.getByRole("row", { name: /Nico_10/ }));
    expect(leader.getByText("7,01")).toBeTruthy();
    expect(leader.getByText("+0,01 sobre ElTanque")).toBeTruthy();
  });

  it("reports equal metrics without changing rank or dividing ratings by matches", async () => {
    const ranking = {
      ...publicRankingFixture,
      kind: "rating" as const,
      rows: publicRankingFixture.rows.map((row) => ({ ...row, value: 8.25 })),
    };
    await renderEs(<PortalRankingView portalRef={portalRefFixture} ranking={ranking} />);
    const leader = within(screen.getByRole("row", { name: /Nico_10/ }));
    expect(leader.getByText("Misma cifra que ElTanque")).toBeTruthy();
    fireEvent.click(leader.getByRole("button", { name: "Detalles" }));
    expect(screen.getByText("El rating ya es un promedio por partido.")).toBeTruthy();
    expect(screen.queryByText(/Mejor ritmo por PJ/)).toBeNull();
  });
});

describe("structure", () => {
  it("jumps to the followed club in a round and leaves the champion undecided", async () => {
    await renderEs(
      <PortalBracketView
        bracket={publicBracketFixture}
        format="league-playoffs"
        selection={{ team: "Real Sur" }}
      />,
    );
    // jsdom has no layout. Simulate a draw wider than its scroll region.
    const canvas = screen.getByRole("region", { name: /Cuadro desplazable/ });
    Object.defineProperty(canvas, "clientWidth", { value: 320, configurable: true });
    fireEvent.resize(window);
    const shortcuts = within(await screen.findByRole("group", { name: "Rondas · Playoffs" }));
    const summary = screen.getByRole("button", { name: "Ver en el cuadro · Ronda 2 · Cruce 1" });
    const latest = within(canvas).getByRole("button", { name: /Ver cruce 1 de la ronda 2/ });
    summary.scrollIntoView = vi.fn();
    latest.scrollIntoView = vi.fn();
    fireEvent.click(summary);
    expect(document.activeElement).toBe(latest);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(shortcuts.getByRole("button", { name: "Volver al resumen de Real Sur" }));
    expect(document.activeElement).toBe(summary);
    const bye = within(canvas).getByRole("button", { name: /Ver cruce 2 de la ronda 1/ });
    const champion = within(canvas).getByRole("group", { name: "Campeón · Por definir" });
    bye.scrollIntoView = vi.fn();
    champion.scrollIntoView = vi.fn();
    fireEvent.click(shortcuts.getByRole("button", { name: "Ir a la ronda 1" }));
    expect(document.activeElement).toBe(bye);
    fireEvent.keyDown(bye, { key: "Escape" });
    expect(document.activeElement).toBe(shortcuts.getByRole("button", { name: "Ir a la ronda 1" }));
    fireEvent.click(shortcuts.getByRole("button", { name: "Campeón" }));
    expect(document.activeElement).toBe(champion);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens a scheduled draw card across midnight and only offers the known team", async () => {
    vi.spyOn(timeZones, "getBrowserTimeZone").mockReturnValue("Europe/Madrid");
    await renderEs(<PortalBracketView bracket={publicBracketFixture} format="league-playoffs" />);
    fireEvent.click(screen.getByRole("button", { name: /Ver cruce 1 de la ronda 2/ }));
    const dialog = within(await screen.findByRole("dialog", { name: "Ronda 2 · Cruce 1" }));
    expect(dialog.getByText("Ganador del cruce 1")).toBeTruthy();
    expect(dialog.getByText("Real Sur")).toBeTruthy();
    expect(dialog.getByText("Torneo · Lima")).toBeTruthy();
    expect(dialog.getByText(/7 dic/)).toBeTruthy();
    expect(dialog.getByText("Tu hora · Madrid")).toBeTruthy();
    expect(dialog.getByText(/8 dic/)).toBeTruthy();
    expect(dialog.getByRole("button", { name: "Seguir a Real Sur" })).toBeTruthy();
    expect(dialog.queryByRole("button", { name: /Seguir a Ganador/ })).toBeNull();

    const preview = /Ronda 1 · Cruce 1.*1.º de la fase anterior vs 4.º de la fase anterior/;
    fireEvent.click(dialog.getByRole("button", { name: preview }));
    const earlier = within(await screen.findByRole("dialog", { name: "Ronda 1 · Cruce 1" }));
    expect(earlier.getByText("1.º de la fase anterior")).toBeTruthy();
    expect(earlier.queryByRole("button", { name: /Seguir a/ })).toBeNull();
    const back = earlier.getByRole("button", { name: "Volver al cruce 1 de la ronda 2" });
    expect(document.activeElement).toBe(back);
    fireEvent.click(back);
    expect(document.activeElement).toBe(dialog.getByRole("button", { name: preview }));
    expect(dialog.getByText("Real Sur")).toBeTruthy();
  });

  it("only opens an explicitly linked earlier tie from the same stage", async () => {
    const bracket = structuredClone(publicBracketFixture);
    const final = bracket.stages[0]?.rounds[1]?.encounters[0];
    if (!final) throw new Error("fixture shape");
    Object.assign(final, {
      home: { kind: "winner", roundNumber: 1, order: 99 },
      away: { kind: "winner", roundNumber: 1, order: 2 },
    });
    await renderIn("en", <PortalBracketView bracket={bracket} format="league-playoffs" />);
    fireEvent.click(screen.getByRole("button", { name: /View round 2, tie 1/ }));
    const dialog = within(await screen.findByRole("dialog", { name: "Round 2 · Tie 1" }));
    expect(dialog.getByText("Winner of tie 99 (round 1)")).toBeTruthy();
    expect(dialog.queryByRole("button", { name: /Winner of tie 99/ })).toBeNull();
    fireEvent.click(dialog.getByRole("button", { name: /Round 1 · Tie 2.*Real Sur · Bye/ }));
    const bye = within(await screen.findByRole("dialog", { name: "Round 1 · Tie 2" }));
    expect(bye.getByText("Bye")).toBeTruthy();
    expect(bye.queryByRole("button", { name: /Next tie/ })).toBeNull();
    expect(bye.queryByText(/Tournament ·|Your time|\d+:\d+/i)).toBeNull();
    expect(bye.getByRole("button", { name: "Follow Real Sur" })).toBeTruthy();
  });

  it("previews both earlier ties without assigning a winner or offering their clubs to follow", async () => {
    const bracket = structuredClone(publicBracketFixture);
    const [first, last] = bracket.stages[0]?.rounds ?? [];
    const final = last?.encounters[0];
    const [one, two] = first?.encounters ?? [];
    if (!one || !two || !final) throw new Error("fixture shape");
    Object.assign(one, {
      home: { kind: "team", name: "Deportivo Este" },
      away: { kind: "team", name: "Atlético Norte" },
    });
    Object.assign(two, { away: { kind: "team", name: "Unión Oeste" }, status: "scheduled" });
    Object.assign(final, { away: { kind: "winner", roundNumber: 1, order: 2 } });
    await renderEs(<PortalBracketView bracket={bracket} format="league-playoffs" />);
    fireEvent.click(screen.getByRole("button", { name: /Ver cruce 1 de la ronda 2/ }));
    const dialog = within(await screen.findByRole("dialog", { name: "Ronda 2 · Cruce 1" }));
    expect(
      dialog.getByRole("button", { name: /Ronda 1 · Cruce 1.*Deportivo Este vs Atlético Norte/ }),
    ).toBeTruthy();
    expect(
      dialog.getByRole("button", { name: /Ronda 1 · Cruce 2.*Real Sur vs Unión Oeste/ }),
    ).toBeTruthy();
    expect(dialog.queryByRole("button", { name: /Seguir a/ })).toBeNull();
  });

  it.each(["missing", "ambiguous"])(
    "keeps a bye standalone when its next tie is %s",
    async (assignment) => {
      const bracket = structuredClone(publicBracketFixture);
      const stage = bracket.stages[0];
      const last = stage?.rounds[1];
      const final = last?.encounters[0];
      if (!stage || !last || !final) throw new Error("fixture shape");
      if (assignment === "missing") Object.assign(stage, { rounds: stage.rounds.slice(0, 1) });
      else Object.assign(last, { encounters: [final, { ...final, order: 2 }] });
      await renderIn("en", <PortalBracketView bracket={bracket} format="league-playoffs" />);
      fireEvent.click(screen.getByRole("button", { name: /View round 1, tie 2/ }));
      const dialog = within(await screen.findByRole("dialog", { name: "Round 1 · Tie 2" }));
      expect(dialog.getByText("Bye")).toBeTruthy();
      expect(dialog.getByRole("button", { name: "Follow Real Sur" })).toBeTruthy();
      expect(dialog.queryByRole("button", { name: /Next tie/ })).toBeNull();
      expect(dialog.queryByText(/vs|Tournament ·|Your time|\d+:\d+/i)).toBeNull();
      expect(dialog.queryByLabelText(/Official result/i)).toBeNull();
    },
  );

  it("opens the assigned next tie from a bye and restores focus on return", async () => {
    const { bracket } = assignedBracket("away");
    const bye = bracket.stages[0]?.rounds[0]?.encounters[1];
    if (!bye) throw new Error("fixture shape");
    Object.assign(bye, { home: bye.away, away: bye.home });
    await renderIn("en", <PortalBracketView bracket={bracket} format="league-playoffs" />);
    fireEvent.click(screen.getByRole("button", { name: /View round 1, tie 2/ }));
    const detail = within(await screen.findByRole("dialog", { name: "Round 1 · Tie 2" }));
    const next = /Next tie · Round 2.*Atlético Norte vs Real Sur/;
    fireEvent.click(detail.getByRole("button", { name: next }));
    const destination = within(await screen.findByRole("dialog", { name: "Round 2 · Tie 1" }));
    const back = destination.getByRole("button", { name: "Back to round 1, tie 2" });
    expect(document.activeElement).toBe(back);
    fireEvent.click(back);
    expect(detail.getByText("Bye")).toBeTruthy();
    expect(document.activeElement).toBe(detail.getByRole("button", { name: next }));
  });

  it("links both bracket views and assigned teams without JavaScript", () => {
    const path = "/liga-norte/cmp_apertura/bracket";
    function initialBracket(team?: string, view?: "list") {
      const container = document.createElement("div");
      container.innerHTML = renderToStaticMarkup(
        <PresentationTestProvider initialLocale="es">
          <StubRouterProvider
            initialPath={
              path + (view ? "?view=list&team=Real+Sur&unrelated=discard" : "?team=Desconocido")
            }
          >
            <PortalBracketView
              bracket={publicBracketFixture}
              format="league-playoffs"
              selection={{ team, view }}
            />
          </StubRouterProvider>
        </PresentationTestProvider>,
      );
      return within(container);
    }

    const list = initialBracket("Real Sur", "list");
    expect(list.getByRole("link", { name: "Lista", current: "page" })).toBeTruthy();
    const canvasLink = list.getByRole("link", { name: "Cuadro" });
    expect(canvasLink.getAttribute("href")).toBe(path + "?team=Real+Sur");
    expect(canvasLink.getAttribute("aria-current")).toBeNull();
    expect(list.getByRole("link", { name: "Quitar filtro" }).getAttribute("href")).toBe(
      path + "?view=list",
    );
    fireEvent.click(list.getByText("Equipo"));
    expect(list.getByRole("link", { name: "Todos los equipos" }).getAttribute("href")).toBe(
      path + "?view=list",
    );

    const draw = initialBracket("Desconocido");
    expect(draw.getByRole("link", { name: "Cuadro", current: "page" })).toBeTruthy();
    expect(draw.getByRole("link", { name: "Lista" }).getAttribute("href")).toBe(
      path + "?view=list",
    );
    fireEvent.click(draw.getByText("Equipo"));
    expect(draw.getByRole("link", { name: "Real Sur" }).getAttribute("href")).toBe(
      path + "?team=Real+Sur",
    );
    expect(draw.queryByRole("link", { name: /Ganador del cruce/ })).toBeNull();
  });

  it("shows visual bracket and accessible list with never a score for a bye", async () => {
    const [stage] = publicBracketFixture.stages;
    const [first, second] = stage?.rounds ?? [];
    if (!stage || !first || !second) throw new Error("fixture shape");
    // Even a walkover recorded as 3–0 must not paint a score on a bye.
    const withScoredBye = {
      ...publicBracketFixture,
      stages: [
        {
          ...stage,
          rounds: [
            {
              ...first,
              encounters: first.encounters.map((encounter) =>
                encounter.away.kind === "bye"
                  ? { ...encounter, score: [{ homeGoals: 3, awayGoals: 0 }] }
                  : encounter,
              ),
            },
            second,
          ],
        },
      ],
    };
    await renderEs(<PortalBracketView bracket={withScoredBye} format="league-playoffs" />);
    expect(screen.getByRole("heading", { name: "Playoffs" })).toBeTruthy();
    expect(screen.getByText("1.º de la fase anterior")).toBeTruthy();
    expect(screen.getByText("Ganador del cruce 1 (ronda 1)")).toBeTruthy();
    expect(screen.queryByText("3")).toBeNull();

    // Accessible list view works equivalently (UX-BRK-001).
    fireEvent.click(screen.getByRole("tab", { name: "Lista" }));
    expect(screen.getByRole("tab", { name: "Lista" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.queryByText("3")).toBeNull();
    expect(screen.getByText("Descanso")).toBeTruthy();
    expect(screen.queryByText(/21:30/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Ronda 1 · Cruce 2 · Real Sur/ }));
    const detail = within(await screen.findByRole("dialog", { name: "Ronda 1 · Cruce 2" }));
    expect(detail.getByRole("button", { name: "Seguir a Real Sur" })).toBeTruthy();
    expect(detail.queryByText(/21:30/)).toBeNull();
    expect(
      detail.getByRole("button", {
        name: /Siguiente cruce · Ronda 2.*Ganador del cruce 1 \(ronda 1\) vs Real Sur/,
      }),
    ).toBeTruthy();
    expect(detail.queryByLabelText(/Resultado oficial/)).toBeNull();
  });

  it("opens a prior tie from the filtered list without changing the selected team", async () => {
    const onSelectionChange = vi.fn();
    await renderEs(
      <PortalBracketView
        bracket={publicBracketFixture}
        format="league-playoffs"
        selection={{ team: "Real Sur", view: "list" }}
        onSelectionChange={onSelectionChange}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Ronda 2 · Cruce 1 · .*Real Sur/ }));
    const detail = within(await screen.findByRole("dialog", { name: "Ronda 2 · Cruce 1" }));
    expect(detail.queryByRole("button", { name: "Seguir a Real Sur" })).toBeNull();
    fireEvent.click(detail.getByRole("button", { name: /Ronda 1 · Cruce 1/ }));
    const source = within(await screen.findByRole("dialog", { name: "Ronda 1 · Cruce 1" }));
    expect(source.getByText("1.º de la fase anterior")).toBeTruthy();
    expect(onSelectionChange).not.toHaveBeenCalled();
  });

  it("opens a shared team path with only its assigned rounds and lets the fan restore the draw", async () => {
    vi.spyOn(timeZones, "getBrowserTimeZone").mockReturnValue("Europe/Madrid");
    const onSelectionChange = vi.fn();
    await renderEs(
      <PortalBracketView
        bracket={publicBracketFixture}
        format="league-playoffs"
        selection={{ team: "Real Sur", view: "list" }}
        onSelectionChange={onSelectionChange}
      />,
    );
    const filter = screen.getByRole("combobox", { name: "Seguir a un equipo" });
    expect(filter.textContent).toContain("Equipo");
    expect(screen.getByRole("combobox", { description: /Real Sur.*2 cruces/ })).toBe(filter);
    const upcoming = within(screen.getByRole("region", { name: "Ronda 2 · Cruce 1" }));
    expect(upcoming.queryByRole("button", { name: /Ver en el cuadro/ })).toBeNull();
    expect(upcoming.getByText("Ganador del cruce 1 (ronda 1)")).toBeTruthy();
    expect(upcoming.getByText("vs")).toBeTruthy();
    const tournament = within(upcoming.getByTitle("America/Lima"));
    expect(tournament.getByText("Torneo · Lima")).toBeTruthy();
    expect(tournament.getByText("20:00")).toBeTruthy();
    expect(tournament.getByText(/7 dic/)).toBeTruthy();
    const local = within(upcoming.getByTitle("Europe/Madrid"));
    expect(local.getByText("Tu hora · Madrid")).toBeTruthy();
    expect(local.getByText("02:00")).toBeTruthy();
    expect(local.getByText(/8 dic/)).toBeTruthy();
    expect(screen.queryByText("1.º de la fase anterior")).toBeNull();
    expect(screen.getByText("Descanso")).toBeTruthy();
    expect(screen.queryByText(/21:30/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Quitar filtro" }));
    expect(onSelectionChange).toHaveBeenCalledWith({ view: "list" });
  });

  it("shows one tournament clock above the draw when the viewer shares the zone", async () => {
    vi.spyOn(timeZones, "getBrowserTimeZone").mockReturnValue("America/Lima");
    await renderIn(
      "en",
      <PortalBracketView
        bracket={publicBracketFixture}
        format="league-playoffs"
        selection={{ team: "Real Sur" }}
      />,
    );
    const tie = within(screen.getByRole("region", { name: "Round 2 · Tie 1" }));
    expect(tie.getByText("Tournament · Lima")).toBeTruthy();
    expect(tie.getByText(/08:00 PM/i)).toBeTruthy();
    expect(tie.getByText(/Dec 7/)).toBeTruthy();
    expect(tie.queryByText(/Your time/)).toBeNull();
  });

  it("keeps each match of a two-leg tie in both the canvas and the list", async () => {
    vi.spyOn(timeZones, "getBrowserTimeZone").mockReturnValue("Europe/Madrid");
    const [stage] = publicBracketFixture.stages;
    const [first, second] = stage?.rounds ?? [];
    if (!stage || !first || !second) throw new Error("fixture shape");
    const twoLegs = {
      ...publicBracketFixture,
      stages: [
        {
          ...stage,
          rounds: [
            {
              ...first,
              encounters: first.encounters.map((encounter) =>
                encounter.order === 1
                  ? {
                      ...encounter,
                      home: { kind: "team" as const, name: "Atlético Norte" },
                      away: { kind: "team" as const, name: "Unión Oeste" },
                      status: "official" as const,
                      score: [
                        { homeGoals: 3, awayGoals: 0 },
                        { homeGoals: 0, awayGoals: 1 },
                      ],
                      winner: null,
                    }
                  : encounter,
              ),
            },
            second,
          ],
        },
      ],
    };
    await renderEs(<PortalBracketView bracket={twoLegs} format="league-playoffs" />);
    expect(screen.getByText("(3 · 0)")).toBeTruthy();
    expect(screen.getByText("(0 · 1)")).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: "Lista" }));
    const list = within(screen.getByRole("tabpanel", { name: "Lista" }));
    expect(list.getByText("P1")).toBeTruthy();
    expect(list.getByText("P2")).toBeTruthy();
    expect(list.getByLabelText("Resultado oficial 3–0 · 0–1")).toBeTruthy();
    expect(list.getByText("Ganador por definir")).toBeTruthy();
    expect(list.getByText("Ganador del cruce 1 (ronda 1)")).toBeTruthy();
    const tournament = within(list.getByTitle("America/Lima"));
    expect(tournament.getByText("20:00")).toBeTruthy();
    expect(tournament.getByText(/Lima · .*7 dic/)).toBeTruthy();
    const local = within(list.getByTitle("Europe/Madrid"));
    expect(local.getByText("02:00")).toBeTruthy();
    expect(local.getByText(/Tu hora · .*8 dic/)).toBeTruthy();
  });

  function assignedBracket(winner: "home" | "away" | null) {
    const bracket = structuredClone(publicBracketFixture);
    const first = bracket.stages[0]?.rounds[0]?.encounters[0];
    const final = bracket.stages[0]?.rounds[1]?.encounters[0];
    if (!first || !final) throw new Error("fixture shape");
    const club = { kind: "team", name: "Atlético Norte" };
    Object.assign(first, {
      home: { kind: "team", name: "Deportivo Este" },
      away: club,
      status: "official",
      winner,
      score: [
        { homeGoals: 0, awayGoals: 3 },
        { homeGoals: 1, awayGoals: 0 },
      ],
    });
    Object.assign(final, { home: club });
    return { bracket, club };
  }

  it("labels both legs in home–away order below the selected team's assigned opponent", async () => {
    const { bracket, club } = assignedBracket("away");
    await renderEs(
      <PortalBracketView
        bracket={bracket}
        format="league-playoffs"
        selection={{ team: club.name, view: "list" }}
      />,
    );
    const upcoming = within(screen.getByRole("region", { name: "Ronda 2 · Cruce 1" }));
    expect(upcoming.getByText("Real Sur")).toBeTruthy();
    expect(upcoming.getByText("Torneo · Lima")).toBeTruthy();
    expect(upcoming.getByText("vs")).toBeTruthy();
    const official = within(screen.getByRole("region", { name: "Ronda 1 · Cruce 1" }));
    expect(official.queryByText(/Torneo ·|Tu hora/)).toBeNull();
    expect(official.getByText("Deportivo Este perdió ante Atlético Norte")).toBeTruthy();
    expect(official.getByText("Ida")).toBeTruthy();
    expect(official.getByLabelText("Resultado oficial 0–3")).toBeTruthy();
    expect(official.getByText("Vuelta")).toBeTruthy();
    expect(official.getByLabelText("Resultado oficial 1–0")).toBeTruthy();
    expect(official.queryByLabelText("Resultado oficial 1–3")).toBeNull();

    fireEvent.click(official.getByRole("button", { name: /Ronda 1 · Cruce 1/ }));
    const result = within(await screen.findByRole("dialog", { name: "Ronda 1 · Cruce 1" }));
    const next = /siguiente cruce/i;
    fireEvent.click(
      result.getByRole("button", { name: /Siguiente cruce · Ronda 2.*Atlético Norte vs Real Sur/ }),
    );
    const destination = within(await screen.findByRole("dialog", { name: "Ronda 2 · Cruce 1" }));
    expect(destination.getByText("Real Sur")).toBeTruthy();
    expect(destination.getByText("Torneo · Lima")).toBeTruthy();
    expect(destination.queryByRole("button", { name: next })).toBeNull();
    expect(destination.queryByRole("button", { name: "Seguir a Atlético Norte" })).toBeNull();
    const back = destination.getByRole("button", { name: "Volver al cruce 1 de la ronda 1" });
    expect(document.activeElement).toBe(back);
    fireEvent.click(back);
    expect(document.activeElement).toBe(result.getByRole("button", { name: next }));
    expect(result.getByLabelText("Resultado oficial 0–3")).toBeTruthy();
  });

  it.each([null, "home"] as const)(
    "does not link a later assignment for the away club when the published winner is %s",
    async (winner) => {
      const { bracket } = assignedBracket(winner);
      await renderIn("en", <PortalBracketView bracket={bracket} format="league-playoffs" />);
      fireEvent.click(screen.getByRole("button", { name: /View round 1, tie 1/ }));
      const detail = within(await screen.findByRole("dialog", { name: "Round 1 · Tie 1" }));
      expect(detail.queryByRole("button", { name: /next tie/i })).toBeNull();
    },
  );

  it.each(["canvas", "list"])("opens the confirmed final from the champion in %s", async (view) => {
    const { bracket } = assignedBracket("away");
    const final = bracket.stages[0]?.rounds[1]?.encounters[0];
    if (!final) throw new Error("fixture shape");
    Object.assign(final, {
      status: "official",
      winner: "away",
      score: [{ homeGoals: 1, awayGoals: 2 }],
    });
    const onSelectionChange = vi.fn();
    await renderEs(
      <PortalBracketView
        bracket={bracket}
        championName="Real Sur"
        format="league-playoffs"
        selection={view === "list" ? { view: "list" } : {}}
        onSelectionChange={onSelectionChange}
      />,
    );
    const action = screen.getByRole("button", { name: "Ver final" });
    if (view === "canvas") {
      const canvas = screen.getByRole("region", { name: /Cuadro desplazable/ });
      Object.defineProperty(canvas, "clientWidth", { value: 320, configurable: true });
      fireEvent.resize(window);
      action.scrollIntoView = vi.fn();
      fireEvent.click(await screen.findByRole("button", { name: "Campeón" }));
      expect(document.activeElement).toBe(action);
      expect(screen.queryByRole("dialog")).toBeNull();
    }
    fireEvent.click(action);
    const detail = within(await screen.findByRole("dialog", { name: "Ronda 2 · Cruce 1" }));
    expect(detail.getByLabelText("Resultado oficial 1–2")).toBeTruthy();
    expect(detail.getByText("Campeón")).toBeTruthy();
    expect(onSelectionChange).not.toHaveBeenCalled();
  });

  it.each(["Atlético Norte", "Real Sur", null])(
    "only identifies the official final winner as champion when the competition confirms %s",
    async (championName) => {
      const { bracket, club } = assignedBracket("away");
      const final = bracket.stages[0]?.rounds[1]?.encounters[0];
      if (!final) throw new Error("fixture shape");
      Object.assign(final, {
        status: "official",
        winner: "home",
        score: [{ homeGoals: 2, awayGoals: 1 }],
      });
      await renderEs(
        <PortalBracketView
          bracket={bracket}
          championName={championName}
          format="league-playoffs"
        />,
      );
      expect(Boolean(screen.queryByRole("button", { name: "Ver final" }))).toBe(
        championName === club.name,
      );
      fireEvent.click(screen.getByRole("button", { name: /Ver cruce 1 de la ronda 1/ }));
      const detail = within(await screen.findByRole("dialog"));
      expect(detail.queryByText("Campeón")).toBeNull();
      expect(detail.getByText("Ganador: Atlético Norte")).toBeTruthy();
      fireEvent.click(detail.getByRole("button", { name: /Siguiente cruce/ }));
      expect(detail.getByLabelText("Resultado oficial 2–1")).toBeTruthy();
      if (championName === club.name) {
        expect(detail.getByText("Campeón")).toBeTruthy();
        expect(detail.queryByText("Ganador: Atlético Norte")).toBeNull();
      } else {
        expect(detail.queryByText("Campeón")).toBeNull();
        expect(detail.getByText("Ganador: Atlético Norte")).toBeTruthy();
      }
      fireEvent.click(detail.getByRole("button", { name: /Volver al cruce/ }));
      expect(detail.queryByText("Campeón")).toBeNull();
    },
  );

  it("keeps a tied final undecided and does not project a champion", async () => {
    const bracket = {
      ...publicBracketFixture,
      stages: publicBracketFixture.stages.map((stage) => ({
        ...stage,
        rounds: structuredClone(stage.rounds.slice(-1)),
      })),
    };
    const final = bracket.stages[0]?.rounds[0]?.encounters[0];
    if (!final) throw new Error("fixture shape");
    Object.assign(final, {
      status: "official",
      home: { kind: "team", name: "Unión Oeste" },
      score: [{ homeGoals: 1, awayGoals: 1 }],
      winner: null,
    });
    await renderEs(
      <PortalBracketView
        bracket={bracket}
        format="league-playoffs"
        selection={{ team: "Real Sur" }}
      />,
    );
    expect(screen.getByText("Ganador por definir")).toBeTruthy();
    expect(screen.getByText("Por definir")).toBeTruthy();
    const summary = screen.getByRole("button", { name: /Ver en el cuadro/ });
    const card = screen.getByRole("button", { name: /Ver cruce 1 de la ronda 2/ });
    summary.scrollIntoView = vi.fn();
    card.scrollIntoView = vi.fn();
    fireEvent.click(summary);
    expect(document.activeElement).toBe(card);
    fireEvent.keyDown(card, { key: "Escape" });
    expect(document.activeElement).toBe(summary);
    fireEvent.click(card);
    const detail = within(await screen.findByRole("dialog"));
    expect(detail.getByText("Ganador por definir")).toBeTruthy();
    expect(detail.queryByText("Campeón")).toBeNull();
  });

  it("shows the full draw for a stale team link without repeating the query", async () => {
    await renderEs(
      <PortalBracketView
        bracket={publicBracketFixture}
        format="league-playoffs"
        selection={{ team: "Unknown" }}
      />,
    );
    expect(screen.getByText(/El equipo ya no figura/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Ver en el cuadro/ })).toBeNull();
    expect(screen.queryByText("Unknown")).toBeNull();
    expect(screen.getByText("1.º de la fase anterior")).toBeTruthy();
  });

  it.each([
    ["es", "league-playoffs", "Cuadro pendiente", "Ver tabla Liga + playoffs", "standings"],
    ["en", "groups-knockout", "Bracket pending", "View table Groups + knockout", "standings"],
    ["es", "knockout", "Cuadro pendiente", "Ver calendario Eliminación directa", "calendar"],
    ["es", "league", "Sin eliminatorias", "Ver tabla Liga", "standings"],
    ["en", "swiss", "No knockout rounds", "View table Swiss system", "standings"],
  ] as const)(
    "guides spectators from the empty %s bracket for %s",
    async (locale, format, title, action, destination) => {
      await renderIn(
        locale,
        <PortalBracketView bracket={null} format={format} portalRef={portalRefFixture} />,
        "/liga-norte/cmp_apertura/bracket?view=list&team=Missing",
      );
      expect(screen.getByRole("heading", { name: title })).toBeTruthy();
      expect(screen.getByRole("link", { name: action }).getAttribute("href")).toBe(
        `/liga-norte/cmp_apertura/${destination}`,
      );
    },
  );

  it("does not promise future ties for a finished competition with no published rounds", async () => {
    await renderEs(
      <PortalBracketView
        bracket={{ ...publicBracketFixture, stages: [] }}
        format="league-playoffs"
        status="finished"
        portalRef={portalRefFixture}
      />,
    );
    expect(screen.getByRole("heading", { name: "Sin cuadro publicado" })).toBeTruthy();
    expect(screen.queryByText(/cuando se publiquen/)).toBeNull();
    expect(screen.getByRole("link", { name: "Ver tabla Liga + playoffs" })).toBeTruthy();
  });

  it("lists teams enriched with standings and supports search", async () => {
    await renderEs(
      <PortalTeamsView
        portalRef={portalRefFixture}
        standings={publicStandingsFixture}
        teams={["Atlético Norte", "Deportivo Este", "Real Sur", "Unión Oeste"].map((name) => ({
          name,
        }))}
      />,
    );
    expect(screen.getByText("Real Sur")).toBeTruthy();
    expect(screen.getByText("1.º · Tabla general")).toBeTruthy();
    const search = screen.getByRole("searchbox", { name: "Buscar equipo" });
    fireEvent.change(search, { target: { value: "Sur" } });
    expect(screen.getByText("Real Sur")).toBeTruthy();
    expect(screen.queryByText("Unión Oeste")).toBeNull();
    fireEvent.change(search, { target: { value: "atletico" } });
    expect(screen.getByText("Atlético Norte")).toBeTruthy();
    expect(screen.queryByText("Real Sur")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    expect(document.activeElement).toBe(search);
    expect(screen.getByText("Unión Oeste")).toBeTruthy();
  });

  it.each([
    ["es", "league-playoffs", "Sin equipos confirmados", "Reglamento Liga + playoffs"],
    ["en", "groups-knockout", "No confirmed teams", "Rules Groups + knockout"],
  ] as const)(
    "links an empty team directory to the published rules in %s",
    async (locale, format, title, label) => {
      await renderIn(
        locale,
        <PortalTeamsView
          competition={{ format, status: "published" }}
          portalRef={portalRefFixture}
          teams={[]}
        />,
        "/liga-norte/cmp_apertura/teams",
      );
      expect(screen.getByRole("heading", { name: title })).toBeTruthy();
      expect(screen.getByRole("link", { name: label }).getAttribute("href")).toBe(
        "/liga-norte/cmp_apertura/rules",
      );
      expect(screen.queryByRole("searchbox")).toBeNull();
    },
  );

  it("keeps the format without promising new teams after the competition ends", async () => {
    await renderEs(
      <PortalTeamsView
        competition={{ format: "swiss", status: "finished" }}
        portalRef={portalRefFixture}
        teams={[]}
      />,
    );
    expect(screen.getByRole("link", { name: "Reglamento Sistema suizo" })).toBeTruthy();
    expect(screen.queryByText(/apruebe su inscripción/)).toBeNull();
  });

  it("keeps the published group, net points and sanction outside the first standings table", async () => {
    const standings = structuredClone(publicGroupStandingsFixture);
    const secondGroup = standings.tables[1];
    const row = secondGroup?.rows[0];
    if (!row) throw new Error("fixture shape");
    Object.assign(row, { points: 2, pointsDeducted: 1, teamRef: "east" });
    await renderEs(
      <PortalTeamsView standings={standings} teams={[{ name: "Unión Este", ref: "east" }]} />,
    );
    expect(screen.getByText("1.º · Grupo B")).toBeTruthy();
    expect(screen.getByText("2 pts")).toBeTruthy();
    expect(screen.getByText("−1 pts")).toBeTruthy();
  });

  it("does not attach another club's position by name when public references disagree", async () => {
    const standings = {
      ...publicStandingsFixture,
      rows: publicStandingsFixture.rows.map((row) => ({ ...row, teamRef: "other" })),
    };
    await renderEs(
      <PortalTeamsView teams={[{ name: "Real Sur", ref: "current" }]} standings={standings} />,
    );
    expect(screen.getByText("Sin posición publicada")).toBeTruthy();
  });

  it("links each team with a public reference to its page and keeps its matches link", async () => {
    await renderEs(
      <PortalTeamsView
        portalRef={portalRefFixture}
        teams={[{ name: "Real Sur", ref: "Zk3pQ9wX1aB2" }, { name: "Unión Oeste" }]}
      />,
    );
    expect(screen.getByRole("link", { name: "Real Sur" }).getAttribute("href")).toBe(
      "/liga-norte/cmp_apertura/teams/Zk3pQ9wX1aB2",
    );
    expect(screen.queryByRole("link", { name: "Unión Oeste" })).toBeNull();
    expect(
      screen.getByRole("link", { name: "Ver partidos de Real Sur" }).getAttribute("href"),
    ).toMatch(/calendar\?team=Real(\+|%20)Sur$/);
    expect(screen.getByRole("link", { name: "Ver partidos de Unión Oeste" })).toBeTruthy();
  });

  it("lists all standings once per club with a single calendar link", async () => {
    const standings = structuredClone(publicGroupStandingsFixture);
    const row = standings.tables[0]?.rows[1];
    if (!row) throw new Error("fixture shape");
    Object.assign(row, { points: 5, pointsDeducted: 3 });
    standings.tables.push({
      stageKind: "league",
      groupLabel: null,
      qualifyingSpots: null,
      rows: [{ ...row, position: 3, points: 9, pointsDeducted: 0 }],
    });
    await renderIn(
      "en",
      <PortalTeamsView
        portalRef={portalRefFixture}
        teams={[{ name: "Real Sur", ref: publicTeamFixture.ref }]}
        standings={standings}
      />,
    );
    expect(screen.getByText("#2 · Group A")).toBeTruthy();
    expect(screen.getByText("#3 · Overall table")).toBeTruthy();
    expect(screen.getByText("5 pts")).toBeTruthy();
    expect(screen.getByText("9 pts")).toBeTruthy();
    expect(screen.getByText("3 points deducted by sanction")).toBeTruthy();
    expect(screen.getByRole("link", { name: "See matches for Real Sur" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /^Real Sur/ }).getAttribute("href")).toContain(
      publicTeamFixture.ref,
    );
  });

  it("explains a knockout without using table criteria to decide a tied series", async () => {
    const rules = {
      ...publicRulesFixture,
      format: "knockout" as const,
      stages: publicRulesFixture.stages.filter((stage) => stage.stage === "knockout"),
    };
    await renderEs(<PortalRulesView rules={rules} />);
    expect(screen.queryByText("Diferencia de goles")).toBeNull();
    expect(screen.getByText("Marcador global")).toBeTruthy();
    expect(screen.getByText(/Si hay empate, el pase queda pendiente/)).toBeTruthy();
  });

  it("explains independent knockout matches without assuming aggregate goals", async () => {
    const rules = {
      ...publicRulesFixture,
      format: "knockout" as const,
      stages: publicRulesFixture.stages
        .filter(({ stage }) => stage === "knockout")
        .map((stage) => ({ ...stage, resolutionMode: "independent_matches" as const })),
    };
    await renderIn("en", <PortalRulesView rules={rules} portalRef={portalRefFixture} />);
    expect(screen.getByText("The team with more wins advances.")).toBeTruthy();
    expect(screen.queryByText("Aggregate score")).toBeNull();
    expect(screen.queryByRole("link", { name: "View table" })).toBeNull();
  });

  it("shows the published scoring and the last Swiss tiebreaker", async () => {
    const rules = {
      ...publicRulesFixture,
      format: "swiss" as const,
      stages: publicRulesFixture.stages
        .filter((stage) => stage.stage === "regular")
        .map((stage) => ({
          ...stage,
          winPoints: 5,
          drawPoints: 2,
          lossPoints: -1,
          rescheduling: { allowed: true as const, maxPerTeam: null, minimumNoticeHours: 12 },
        })),
    };
    await renderEs(<PortalRulesView rules={rules} />);
    expect(screen.getByText("5 pts")).toBeTruthy();
    expect(screen.getByText("-1 pt")).toBeTruthy();
    expect(screen.getByText("Sin límite, con 12 h de aviso")).toBeTruthy();
    expect(screen.getByText("Buchholz")).toBeTruthy();
    expect(screen.getByText("Orden inicial de los equipos")).toBeTruthy();
    expect(screen.queryByText("Marcador global")).toBeNull();
  });

  it.each([
    ["es", { official: 2, total: 5 }, 4, "Ver calendario 2 de 5 oficiales", "/calendar"],
    ["en", { official: 0, total: 2 }, 4, "View calendar 0 of 2 official", "/calendar"],
    ["es", { official: 7, total: 6 }, 4, "Ver calendario", "/calendar"],
    ["es", { official: 0, total: 0 }, 4, "Ver equipos 4 confirmados", "/teams"],
    ["es", null, 1, "Ver equipos 1 confirmado", "/teams"],
    ["en", undefined, 4, "View teams 4 confirmed", "/teams"],
    ["es", null, 0, "Ver portada", ""],
    ["en", undefined, undefined, "View overview", ""],
  ] as const)(
    "guides spectators from empty rules in %s with progress %j and %s teams",
    async (locale, progress, count, action, path) => {
      await renderIn(
        locale,
        <PortalRulesView
          portalRef={portalRefFixture}
          rules={{
            ...publicRulesFixture,
            format: "league-playoffs",
            teams: null,
            stages: [],
            maxRosterSize: null,
          }}
          progress={progress}
          approvedTeamCount={count}
        />,
        "/liga-norte/cmp_apertura/rules",
      );
      expect(
        screen.getByText(
          locale === "es" ? "Formato · Liga + playoffs" : "Format · League + playoffs",
        ),
      ).toBeTruthy();
      expect(screen.getByRole("link", { name: action }).getAttribute("href")).toBe(
        `/liga-norte/cmp_apertura${path}`,
      );
    },
  );

  it("spells out the competition rules and platform tiebreak rules", async () => {
    await renderEs(<PortalRulesView portalRef={portalRefFixture} rules={publicRulesFixture} />);
    expect(screen.getByRole("link", { name: "Ver tabla" }).getAttribute("href")).toBe(
      "/liga-norte/cmp_apertura/standings",
    );
    expect(screen.getByRole("link", { name: "Ver cuadro" }).getAttribute("href")).toBe(
      "/liga-norte/cmp_apertura/bracket",
    );
    expect(screen.getByText("De 4 a 8")).toBeTruthy();
    expect(screen.getByText("Hasta 2 por equipo, con 24 h de aviso")).toBeTruthy();
    expect(screen.getByText("Marcador global")).toBeTruthy();
    expect(screen.getByText("No se permiten")).toBeTruthy();
    expect(screen.getByText("Reglas de la plataforma")).toBeTruthy();
  });
});

describe("PortalNotFound", () => {
  it("does not say whether the competition exists", async () => {
    await renderEs(<PortalNotFound />);
    expect(screen.getByText("Esta competición no está disponible")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ir a Futrob" }).getAttribute("href")).toBe("/");
  });
});

describe("team page", () => {
  it("restores the directory search and focuses the club without putting filters in either URL", async () => {
    const teams = publicGroupStandingsFixture.tables.flatMap((table) =>
      table.rows.map(({ teamName: name }) => ({
        name,
        ref: name === publicTeamFixture.name ? publicTeamFixture.ref : undefined,
      })),
    );
    function Journey() {
      const { pathname, state } = useLocation();
      return pathname.endsWith("/teams") ? (
        <PortalTeamsView
          portalRef={portalRefFixture}
          teams={teams}
          standings={publicGroupStandingsFixture}
          returnTo={state.portalDirectory}
        />
      ) : (
        <PortalTeamView
          portalRef={portalRefFixture}
          team={publicTeamFixture}
          timeZone="America/Lima"
        />
      );
    }
    const path = "/liga-norte/cmp_apertura/teams";
    await renderEs(<Journey />, path);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "ReAl" } });
    const club = screen.getByRole("link", { name: /^Real Sur/ });
    expect(club.getAttribute("href")).toBe(path + "/" + publicTeamFixture.ref);
    fireEvent.click(club);
    const back = await screen.findByRole("link", { name: "Volver a la lista" });
    expect(back.getAttribute("href")).toBe(path);
    fireEvent.click(back);
    const search = await screen.findByRole("searchbox");
    expect(screen.getByDisplayValue("ReAl")).toBe(search);
    expect(screen.queryByText("Atlético Norte")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("listitem"));
    fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    expect(document.activeElement).toBe(search);
    expect(screen.getByText("Atlético Norte")).toBeTruthy();
  });

  it("restores a published group and drops obsolete filters without focusing a namesake", async () => {
    const teams = publicGroupStandingsFixture.tables.flatMap((table) =>
      table.rows.map(({ teamName: name }) => ({
        name,
        ref: name === "Real Sur" ? "new-ref" : undefined,
      })),
    );
    const returnTo = { teamRef: "old-ref", group: "A", query: "" };
    await renderEs(
      <PortalTeamsView
        teams={teams}
        standings={publicGroupStandingsFixture}
        returnTo={returnTo}
        portalRef={portalRefFixture}
      />,
    );
    expect(screen.getByText("Real Sur")).toBeTruthy();
    expect(screen.queryByText("Unión Este")).toBeNull();
    expect(document.activeElement).toBe(document.body);
    cleanup();
    await renderEs(
      <PortalTeamsView teams={teams.slice(0, 2)} returnTo={{ ...returnTo, query: "missing" }} />,
    );
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("returns to the original group row even when the same club appears in two tables", async () => {
    const [first] = publicGroupStandingsFixture.tables;
    if (!first) throw new Error("fixture shape");
    const rows = first.rows.map((row) =>
      row.teamName === publicTeamFixture.name ? { ...row, teamRef: publicTeamFixture.ref } : row,
    );
    const standings = {
      ...publicGroupStandingsFixture,
      tables: ["A", "D"].map((groupLabel) => ({ ...first, groupLabel, rows })),
    };
    function Journey() {
      const { pathname, state } = useLocation();
      return pathname.endsWith("/standings") ? (
        <PortalStandingsView
          portalRef={portalRefFixture}
          standings={standings}
          returnTo={state.portalStanding}
        />
      ) : (
        <PortalTeamView
          portalRef={portalRefFixture}
          team={publicTeamFixture}
          timeZone="America/Lima"
        />
      );
    }
    await renderEs(<Journey />);
    const group = () => within(screen.getByRole("group", { name: "Grupo D" }));
    fireEvent.click(group().getByRole("link", { name: "Real Sur" }));
    const back = await screen.findByRole("link", { name: "Volver a la tabla" });
    expect(back.getAttribute("href")).toBe("/liga-norte/cmp_apertura/standings");
    fireEvent.click(back);
    await screen.findByRole("group", { name: "Grupo D" });
    expect(document.activeElement).toBe(group().getByRole("row", { name: /Real Sur/ }));
  });

  it("does not focus a different group or a namesake if standings changed during a visit", async () => {
    const [first, second] = publicGroupStandingsFixture.tables;
    if (!first || !second) throw new Error("fixture shape");
    const team = first.rows[1];
    if (!team) throw new Error("fixture shape");
    await renderEs(
      <PortalStandingsView
        portalRef={portalRefFixture}
        standings={{
          ...publicGroupStandingsFixture,
          tables: [
            { ...second, rows: [{ ...team, teamRef: publicTeamFixture.ref }] },
            { ...first, rows: [{ ...team, teamRef: "other-team" }] },
          ],
        }}
        returnTo={{
          tableIndex: 0,
          stageKind: "groups",
          groupLabel: "A",
          teamRef: publicTeamFixture.ref,
        }}
      />,
    );
    expect(screen.getAllByRole("link", { name: "Real Sur" })).toHaveLength(2);
    expect(document.activeElement).toBe(document.body);
  });

  it("shows crest, table rows with the deduction, roster game accounts and official results", async () => {
    await renderEs(
      <PortalTeamView
        portalRef={portalRefFixture}
        team={publicTeamFixture}
        timeZone="America/Lima"
      />,
    );
    expect(screen.getByRole("heading", { level: 2, name: "Real Sur" })).toBeTruthy();
    expect([...document.querySelectorAll("img")].map((img) => img.getAttribute("src"))).toContain(
      "https://media.example.com/crests/real-sur.png",
    );

    const table = within(screen.getByRole("region", { name: "Posición en la tabla" }));
    expect(table.getByText("2.º · Grupo A")).toBeTruthy();
    expect(table.getByText("0 pts")).toBeTruthy();
    expect(table.getByText("−3 pts")).toBeTruthy();
    expect(table.getByText("3 puntos descontados por sanción")).toBeTruthy();

    const roster = within(screen.getByRole("region", { name: "Plantilla" }));
    expect(roster.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "ElTanque",
      "Pibe_9",
    ]);

    const results = within(screen.getByRole("region", { name: "Resultados oficiales" }));
    expect(results.getByLabelText("Resultado oficial 2–1")).toBeTruthy();

    expect(screen.getByRole("link", { name: "Ver partidos" }).getAttribute("href")).toMatch(
      /calendar\?team=Real(\+|%20)Sur$/,
    );
    expect(screen.getByRole("link", { name: "Todos los equipos" }).getAttribute("href")).toBe(
      "/liga-norte/cmp_apertura/teams",
    );
  });

  it("keeps each position, net points and sanction with its own table", async () => {
    const group = publicTeamFixture.standings[0];
    if (!group) throw new Error("fixture shape");
    await renderEs(
      <PortalTeamView
        portalRef={portalRefFixture}
        team={{
          ...publicTeamFixture,
          standings: [
            group,
            {
              stageKind: "league",
              groupLabel: null,
              row: { ...group.row, position: 3, points: 9, pointsDeducted: 0 },
            },
          ],
        }}
        timeZone="America/Lima"
      />,
    );
    const table = within(screen.getByRole("region", { name: "Posición en la tabla" }));
    const rows = table.getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain("Grupo A");
    expect(rows[0]?.textContent).toContain("#2");
    expect(rows[0]?.textContent).toContain("−3 pts");
    expect(rows[1]?.textContent).toContain("Tabla general");
    expect(rows[1]?.textContent).toContain("#3");
    expect(rows[1]?.textContent).toContain("9 pts");
    expect(rows[1]?.textContent).not.toContain("Sanción");
  });

  it("leads with the newest official result and keeps both legs and older scores available", async () => {
    const first = publicTeamFixture.results[0];
    if (!first) throw new Error("fixture shape");
    const newest = {
      ...first,
      roundNumber: 2,
      scheduledStartAt: "2026-11-05T01:00:00.000Z",
      score: [
        { homeGoals: 0, awayGoals: 2 },
        { homeGoals: 1, awayGoals: 1 },
      ],
    };
    await renderEs(
      <PortalTeamView
        portalRef={portalRefFixture}
        team={{ ...publicTeamFixture, results: [first, newest] }}
        timeZone="America/Lima"
      />,
    );
    const results = within(screen.getByRole("region", { name: "Resultados oficiales" }));
    const latest = within(results.getByRole("article", { name: "Último resultado oficial" }));
    expect(latest.getByLabelText("Resultado oficial 0–2 · 1–1")).toBeTruthy();
    expect(results.getByLabelText("Resultado oficial 2–1")).toBeTruthy();
  });

  it("explains each empty part instead of hiding it", async () => {
    await renderEs(
      <PortalTeamView
        portalRef={portalRefFixture}
        team={{ ...publicTeamFixture, crestUrl: null, roster: [], results: [], standings: [] }}
        timeZone="America/Lima"
      />,
    );
    expect(
      screen.getByText("Aparece en la tabla cuando se oficialice su primer resultado."),
    ).toBeTruthy();
    expect(screen.getByText("Aún no tiene resultados oficiales.")).toBeTruthy();
    expect(screen.getByText("La plantilla aún no declaró cuentas de juego.")).toBeTruthy();
    expect(document.querySelector("img[src*='crests']")).toBeNull();
  });

  it("speaks English", async () => {
    await renderIn(
      "en",
      <PortalTeamView
        portalRef={portalRefFixture}
        team={publicTeamFixture}
        timeZone="America/Lima"
      />,
    );
    expect(screen.getByRole("region", { name: "Table position" }).textContent).toContain(
      "#2 · Group A",
    );
    expect(screen.getByRole("region", { name: "Roster" })).toBeTruthy();
    expect(screen.getByText("3 points deducted by sanction")).toBeTruthy();
  });

  it("says the team is not available and leads back to the team list", async () => {
    await renderEs(<PortalTeamNotFound portalRef={portalRefFixture} />);
    expect(screen.getByText("Este equipo no está disponible")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ver equipos" }).getAttribute("href")).toBe(
      "/liga-norte/cmp_apertura/teams",
    );
  });
});

describe("organization page", () => {
  it("lists the given competitions, each linked to its portal", async () => {
    await renderEs(<PortalOrganizationView {...publicOrganizationFixture} />, "/liga-norte/x/y");
    expect(screen.getByRole("heading", { level: 1, name: "Liga Norte" })).toBeTruthy();
    const list = within(screen.getByRole("list", { name: "Competiciones" }));
    const links = list.getAllByRole("link", { name: /^(Liga Norte Apertura|Copa Invierno)/ });
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/liga-norte/cmp_apertura",
      "/liga-norte/cmp_copa",
    ]);
    expect(links[0]?.textContent).toContain("Liga Norte Apertura");
    expect(links[0]?.textContent).toContain("Publicada");
    expect(list.queryByText("En juego")).toBeNull();
    expect(
      list.getByRole("link", { name: "Ver partidos de Liga Norte Apertura" }).getAttribute("href"),
    ).toBe("/liga-norte/cmp_apertura/calendar");
    expect(links[1]?.textContent).toContain("Finalizada");
    expect([...document.querySelectorAll("img")].map((img) => img.getAttribute("src"))).toContain(
      publicOrganizationFixture.competitions[1]?.coverImageUrl,
    );
    expect(screen.getByText("2 competiciones")).toBeTruthy();
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  function searchableCompetitions() {
    const [league, cup] = publicOrganizationFixture.competitions;
    if (!league || !cup) throw new Error("fixture shape");
    return [
      league,
      cup,
      { ...league, competitionKey: "cmp_union", name: "Copa Unión", status: "paused" as const },
      { ...cup, competitionKey: "cmp_sur", name: "Copa Sur" },
    ];
  }

  it("edits the offscreen directory search without clearing the status", async () => {
    const user = userEvent.setup();
    let leaveViewport: (() => void) | undefined;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(
          private readonly notify: (
            entries: { isIntersecting: boolean; boundingClientRect: { bottom: number } }[],
          ) => void,
        ) {}
        observe(target: Element) {
          if (target instanceof HTMLInputElement) {
            leaveViewport = () =>
              this.notify([{ isIntersecting: false, boundingClientRect: { bottom: -1 } }]);
          }
        }
        disconnect() {}
      },
    );
    await renderEs(
      <PortalOrganizationView
        {...publicOrganizationFixture}
        competitions={searchableCompetitions()}
      />,
    );
    const input = screen.getByRole<HTMLInputElement>("searchbox");
    const query = "  CÓPA ";
    fireEvent.change(input, { target: { value: query } });
    await user.click(screen.getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: "Finalizada" }));
    expect(screen.queryByRole("button", { name: "Editar filtros" })).toBeNull();
    expect(leaveViewport).toBeDefined();
    leaveViewport?.();
    await user.click(
      await screen.findByRole("button", {
        name: "Editar filtros",
        description: /CÓPA\s*·\s*Finalizada/,
      }),
    );
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe(query);
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, query.length]);
    await user.keyboard("Sur");
    expect(input.value).toBe("Sur");
    expect(screen.getByRole("combobox").textContent).toContain("Finalizada");
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  it.each([
    ["cover", /^Copa Sur/, ""],
    ["calendar", /^Ver partidos de Copa Sur/, "/calendar"],
  ] as const)("returns from the %s to the same filtered competition", async (_, name, suffix) => {
    const user = userEvent.setup();
    const root = createRootRoute({ component: Outlet });
    const directory = createRoute({
      getParentRoute: () => root,
      path: "/$organizationSlug",
      component: () => (
        <PortalOrganizationView
          {...publicOrganizationFixture}
          competitions={searchableCompetitions()}
        />
      ),
    });
    const destination = createRoute({
      getParentRoute: () => root,
      path: "/$organizationSlug/$competitionKey" + suffix,
      component: () => <p>Torneo abierto</p>,
    });
    const history = createMemoryHistory({ initialEntries: ["/liga-norte"] });
    const router = createRouter({ routeTree: root.addChildren([directory, destination]), history });
    await router.load();
    render(
      <PresentationTestProvider initialLocale="es">
        <RouterProvider router={router} />
      </PresentationTestProvider>,
    );
    const query = "  CÓPA ";
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: query } });
    await user.click(screen.getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: "Finalizada" }));
    await user.click(screen.getByRole("link", { name }));
    await screen.findByText("Torneo abierto");
    expect(history.location.href).toBe("/liga-norte/cmp_sur" + suffix);
    history.back();
    const search = await screen.findByRole("searchbox");
    expect(history.location.href).toBe("/liga-norte");
    expect((search as HTMLInputElement).value).toBe(query);
    expect(screen.getByRole("combobox").textContent).toContain("Finalizada");
    expect(screen.getAllByRole("heading", { level: 3 }).map((el) => el.textContent)).toEqual([
      "Copa Invierno",
      "Copa Sur",
    ]);
    expect(document.activeElement?.contains(screen.getByRole("link", { name }))).toBe(true);
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("link", { name: /^Copa Sur/ }));
    await user.click(screen.getByRole("button", { name: "Ver las 4" }));
    expect(document.activeElement).toBe(search);
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
  });

  it.each([
    ["es", "  UNION ", "Hay 1 competición en otro estado.", ["Copa Unión"]],
    [
      "en",
      "Copa",
      "3 competitions match without the status filter.",
      ["Copa Invierno", "Copa Unión", "Copa Sur"],
    ],
  ] as const)(
    "removes only the organization status for %s search %s",
    async (locale, query, hint, expected) => {
      const user = userEvent.setup();
      await renderIn(
        locale,
        <PortalOrganizationView
          {...publicOrganizationFixture}
          competitions={searchableCompetitions()}
        />,
      );
      const search = screen.getByRole("searchbox");
      fireEvent.change(search, { target: { value: query } });
      await user.click(screen.getByRole("combobox"));
      await user.click(
        await screen.findByRole("option", { name: locale === "es" ? "Publicada" : "Published" }),
      );
      expect(screen.getByText(hint)).toBeTruthy();
      expect(screen.queryByRole("list")).toBeNull();
      expect(screen.queryByRole("button", { name: /Limpiar filtros|Clear filters/ })).toBeNull();
      await user.click(
        screen.getByRole("button", {
          name: locale === "es" ? "Quitar filtro de estado" : "Remove status filter",
        }),
      );
      expect(document.activeElement).toBe(search);
      expect(screen.getByDisplayValue(query, { trim: false, collapseWhitespace: false })).toBe(
        search,
      );
      expect(screen.getAllByRole("heading", { level: 3 }).map((el) => el.textContent)).toEqual(
        expected,
      );
      expect(screen.queryByText(hint)).toBeNull();
    },
  );

  it.each([
    ["es", "Finalizada", "Ver las 5"],
    ["en", "Finished", "Show all 5"],
  ] as const)(
    "restores the full listed directory from a filtered count in %s",
    async (locale, status, label) => {
      const user = userEvent.setup();
      const competitions = searchableCompetitions();
      const [league] = competitions;
      if (!league) throw new Error("fixture shape");
      competitions.push({ ...league, competitionKey: "cmp_extra", name: "Liga Extra" });
      await renderIn(
        locale,
        <PortalOrganizationView {...publicOrganizationFixture} competitions={competitions} />,
      );
      const search = screen.getByRole("searchbox");
      expect(screen.queryByRole("button", { name: label })).toBeNull();
      fireEvent.change(search, { target: { value: "Copa" } });
      expect(screen.getByRole("button", { name: label })).toBeTruthy();
      const list = within(screen.getByRole("list"));
      expect(list.getAllByText(status)).toHaveLength(2);
      await user.click(screen.getByRole("combobox"));
      await user.click(await screen.findByRole("option", { name: status }));
      expect(screen.getAllByRole("listitem")).toHaveLength(2);
      expect(list.queryByText(status)).toBeNull();
      expect(screen.getByRole("combobox").textContent).toContain(status);
      expect(
        list
          .getByRole("link", {
            name: locale === "es" ? "Ver partidos de Copa Sur" : "See matches for Copa Sur",
          })
          .getAttribute("href"),
      ).toBe("/liga-norte/cmp_sur/calendar");
      await user.click(screen.getByRole("button", { name: label }));
      expect(list.getAllByText(status)).toHaveLength(2);
      expect(document.activeElement).toBe(search);
      expect((search as HTMLInputElement).value).toBe("");
      expect(screen.getAllByRole("heading", { level: 3 }).map((el) => el.textContent)).toEqual(
        competitions.map(({ name }) => name),
      );
      expect(screen.queryByRole("button", { name: label })).toBeNull();
    },
  );

  it("finds a listed competition by name without accents and clears an empty search", async () => {
    const competitions = searchableCompetitions();
    await renderEs(
      <PortalOrganizationView {...publicOrganizationFixture} competitions={competitions} />,
    );
    const search = screen.getByRole("searchbox", { name: "Buscar competición" });
    fireEvent.change(search, { target: { value: "  UNION " } });
    expect(screen.getByText("1 competición")).toBeTruthy();
    expect(screen.getByText("En pausa")).toBeTruthy();
    expect(screen.queryByText("Copa Sur")).toBeNull();
    const user = userEvent.setup();
    await user.click(screen.getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: "En pausa" }));
    fireEvent.change(search, { target: { value: "xyz" } });
    expect(screen.getByText("Sin coincidencias")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Quitar filtro de estado" })).toBeNull();
    expect(screen.queryByText("No hay torneos en la lista")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    expect(document.activeElement).toBe(search);
    expect(screen.getByText("4 competiciones")).toBeTruthy();
  });

  it("shares the canonical organization link even for a slug shadowed by a site page", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { share });
    await renderEs(
      <PortalOrganizationView
        {...publicOrganizationFixture}
        organization={{ ...publicOrganizationFixture.organization, slug: "terms" }}
      />,
      "/terms/x/y?return=private#ignored",
    );
    fireEvent.click(screen.getByRole("button", { name: "Compartir" }));
    expect(share).toHaveBeenCalledWith({
      title: "Liga Norte",
      url: `${window.location.origin}/o/terms`,
    });
  });

  it("explains direct links when an organization lists no competitions", async () => {
    await renderEs(
      <PortalOrganizationView {...publicOrganizationFixture} competitions={[]} />,
      "/liga-norte/x/y",
    );
    const main = within(screen.getByRole("main"));
    expect(main.getByRole("heading", { name: "No hay torneos en la lista" })).toBeTruthy();
    expect(
      main.getByText("Si te compartieron un torneo, abre el enlace del mensaje."),
    ).toBeTruthy();
    expect(main.queryByRole("link")).toBeNull();
    expect(main.queryByRole("searchbox")).toBeNull();
    expect(screen.queryByRole("list", { name: "Competiciones" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
  });

  it("falls back when an upload has already failed before hydration", async () => {
    const failed = "https://futrob.app/missing.webp";
    const failedLogo = "https://futrob.app/missing-logo.webp";
    vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockImplementation(function (
      this: HTMLImageElement,
    ) {
      return this.src === failed || this.src === failedLogo;
    });
    vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(0);
    await renderEs(
      <PortalOrganizationView
        organization={{ ...publicOrganizationFixture.organization, logoUrl: failedLogo }}
        competitions={publicOrganizationFixture.competitions.map((c) => ({
          ...c,
          coverImageUrl: failed,
        }))}
      />,
    );
    expect(screen.getByText("LN")).toBeTruthy();
    // Covers switch to their preset. The avatar keeps the failed source mounted but hidden.
    expect([...document.images].some((image) => image.src === failed)).toBe(false);
    expect(screen.queryByRole("img", { name: "Escudo de Liga Norte" })).toBeNull();
  });

  it("shows the uploaded logo, or the monogram without one", async () => {
    const logoUrl = "https://futrob.app/media/public/organizations/liga-norte/logo?v=2";
    await renderEs(
      <PortalOrganizationView
        {...publicOrganizationFixture}
        organization={{ ...publicOrganizationFixture.organization, logoUrl }}
      />,
      "/liga-norte/x/y",
    );
    // jsdom does not load images. A pending upload must not replace the monogram yet.
    expect(screen.getByText("LN")).toBeTruthy();
    expect(screen.queryByRole("img", { name: "Escudo de Liga Norte" })).toBeNull();
    fireEvent.load(screen.getByAltText("Escudo de Liga Norte"));
    expect(screen.getByRole("img", { name: "Escudo de Liga Norte" }).getAttribute("src")).toBe(
      logoUrl,
    );
    cleanup();

    await renderEs(<PortalOrganizationView {...publicOrganizationFixture} />, "/liga-norte/x/y");
    expect(screen.queryByRole("img", { name: "Escudo de Liga Norte" })).toBeNull();
    expect(screen.getByText("LN")).toBeTruthy();
  });

  it("explains direct links in English when the directory is empty", async () => {
    await renderIn(
      "en",
      <PortalOrganizationView {...publicOrganizationFixture} competitions={[]} />,
      "/liga-norte/x/y",
    );
    expect(screen.getByRole("heading", { name: "No competitions listed" })).toBeTruthy();
    expect(
      screen.getByText("If someone shared a competition with you, open the link in their message."),
    ).toBeTruthy();
  });

  it("does not say whether the organization exists", async () => {
    await renderEs(<PortalOrganizationNotFound />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Esta organización no está disponible" }),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ir a Futrob" }).getAttribute("href")).toBe("/");
  });
});

describe("shared result destination", () => {
  it.each([
    ["es", "Partido", "Ver calendario completo"],
    ["en", "Match", "See all fixtures"],
  ] as const)(
    "reads both legs in %s and returns to the same calendar",
    async (locale, match, action) => {
      await renderIn(
        locale,
        <PortalResultView result={publicResultFixture} portalRef={portalRefFixture} />,
        new URL(publicResultFixture.url).pathname,
      );
      expect(screen.queryByRole("button", { name: /Compartir resultado|Share result/ })).toBeNull();
      const board = screen.getByRole("img", { name: /Atlético Norte 2–1 Real Sur/ });
      expect(board.getAttribute("aria-label")).toContain(
        `${match} 2 · Atlético Norte 0–3 Real Sur`,
      );
      expect(screen.getByRole("link", { name: action }).getAttribute("href")).toBe(
        "/liga-norte/cmp_apertura/calendar",
      );
    },
  );
  it("offers a return home without identifying a withdrawn competition", async () => {
    await renderEs(<PortalResultUnavailable />);
    expect(screen.getByText("Este resultado ya no está disponible.")).toBeTruthy();
    expect(screen.queryByText(publicResultFixture.competitionName)).toBeNull();
    expect(screen.getByRole("link", { name: "Futrob" }).getAttribute("href")).toBe("/");
  });
});
