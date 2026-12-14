// @vitest-environment jsdom

import type { ReactNode } from "react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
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
import { StubRouterProvider } from "@/shared/presentation/stub-router.tsx";
import * as timeZones from "@/shared/presentation/time-zone-options.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  portalRefFixture,
  publicBracketFixture,
  publicCalendarFixture,
  publicGroupStandingsFixture,
  publicCompetitionFixture,
  publicCoverStandingsFixture,
  publicOrganizationFixture,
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
import { PortalCalendarView } from "./public-portal-calendar.tsx";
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
    <I18nProvider initialLocale={locale}>
      <RouterProvider router={router} />
    </I18nProvider>,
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
        <I18nProvider initialLocale="es">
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
        </I18nProvider>,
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
      <I18nProvider initialLocale="es">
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
      </I18nProvider>,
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
      <I18nProvider initialLocale="es">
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
      </I18nProvider>,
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
    const trigger = nav.getByRole("button", { name: "Ver todas las secciones" });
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
    fireEvent.click(screen.getByRole("button", { name: "View all sections" }));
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
    expect(await screen.findByRole("button", { name: "Link copied" })).toBeTruthy();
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
      <I18nProvider initialLocale="es">
        <RouterProvider router={router} />
      </I18nProvider>,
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
      <I18nProvider initialLocale="es">
        <RouterProvider router={router} />
      </I18nProvider>,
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

describe("calendar and cover", () => {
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

  it("focuses the linked round when entering the calendar from the cover", async () => {
    const previous = window.location.href;
    try {
      window.history.replaceState(null, "", "#calendar-round-2");
      await renderEs(
        <PortalCalendarView
          calendar={{ timeZone: "America/Lima", entries: publicCalendarFixture }}
        />,
        "/liga-norte/cmp_apertura/calendar#calendar-round-2",
      );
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
  });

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
    expect(dates.queryByRole("button")).toBeNull();
    expect(
      dates
        .getByRole("link", { current: "location", name: /9 de noviembre de 2026.*1 partido/ })
        .getAttribute("href"),
    ).toBe("#calendar-day-2026-11-09");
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

  it.each(["league-playoffs", "groups-knockout"] as const)(
    "lands on the exact result when both stages have round one in %s",
    async (format) => {
      const [league] = publicCalendarFixture;
      if (!league) throw new Error("missing result");
      const playoff = {
        ...league,
        homeTeamName: "Águilas & Sur + #1",
        scheduledStartAt: "2026-12-03T01:00:00Z",
      };
      const final = {
        ...league,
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
      <I18nProvider initialLocale="es">
        <PortalStandingsView
          share={{
            origin: "https://futrob.app",
            path: "/liga-norte/cmp_apertura/standings",
            title: "Apertura",
          }}
          standings={publicGroupStandingsFixture}
        />
      </I18nProvider>,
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
    const details = summary.getByRole("button", { name: "Detalles" });
    expect(details.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(details);
    expect(summary.getByText(/Mejor ritmo por PJ/)).toBeTruthy();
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
    expect(summary.getByText("Nico_10")).toBeTruthy();
    expect(summary.getByRole("button", { name: "Detalles", expanded: true })).toBeTruthy();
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
    expect(teamLeader.getByRole("button", { name: "Detalles" })).toBeTruthy();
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
        <I18nProvider initialLocale="es">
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
        </I18nProvider>,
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
      <I18nProvider initialLocale="es">
        <RouterProvider router={router} />
      </I18nProvider>,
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
    vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockImplementation(function (
      this: HTMLImageElement,
    ) {
      return this.src === failed;
    });
    vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(0);
    await renderEs(
      <PortalOrganizationView
        organization={{ ...publicOrganizationFixture.organization, logoUrl: failed }}
        competitions={publicOrganizationFixture.competitions.map((c) => ({
          ...c,
          coverImageUrl: failed,
        }))}
      />,
    );
    expect(screen.getByText("LN")).toBeTruthy();
    expect([...document.images].some((image) => image.src === failed)).toBe(false);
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
