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
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { loadCatalog } from "@/shared/presentation/i18n/catalogs.ts";
import { createTranslator } from "@/shared/presentation/i18n/translate.ts";
import { standingsCaption } from "./result-summary.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  portalRefFixture,
  publicBracketFixture,
  publicCalendarFixture,
  publicCompetitionFixture,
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
    <I18nProvider initialLocale={locale}>
      <RouterProvider router={router} />
    </I18nProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("PublicPortalLayout", () => {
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
    // Only the spectator Share utility button is present; no operator actions (UX-PUB-001).
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(1);
    expect(buttons[0]?.textContent).toContain("Compartir");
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
    expect(await dialog.findByText("Link copied.")).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith(corrected.url);
    fireEvent.click(dialog.getByRole("button", { name: "Copy caption" }));
    expect(await dialog.findByText("Caption copied.")).toBeTruthy();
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
    expect(dialog.queryByText("Imagen copiada.")).toBeNull();
    await act(async () => finishWrite());
    await dialog.findByText("Imagen copiada.");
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
    await dialog.findByText("Texto copiado.");
    expect(writeText.mock.lastCall?.[0]).toContain("Partido 2 · Atlético Norte 0–3 Real Sur");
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
    expect(dialog.queryByText("Texto copiado.")).toBeNull();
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
    expect(await dialog.findByText("Enlace copiado.")).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith(graphic.url);
    fireEvent.click(dialog.getByRole("button", { name: "Copiar texto" }));
    expect(await dialog.findByText("Texto copiado.")).toBeTruthy();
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
    expect(await dialog.findByText("Texto copiado.")).toBeTruthy();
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
    await archive.findByText("Tabla copiada.");
    expect(archive.queryByRole("textbox")).toBeNull();
    expect(writeText).toHaveBeenLastCalledWith(caption);
    expect(png).toHaveBeenCalledTimes(3);
    fireEvent.click(archive.getByRole("button", { name: "Cerrar" }));
    fireEvent.click(await dialog.findByRole("button", { name: "Copiar texto" }));
    await dialog.findByText("Texto copiado.");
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
    await dialog.findByText("Enlace copiado.");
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
    await full.findByText("Texto copiado.");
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
    await dialog.findByText("Texto copiado.");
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
    expect(await dialog.findByText("Link copied.")).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith(fixture.url);
    fireEvent.click(dialog.getByRole("button", { name: "Copy caption" }));
    expect(await dialog.findByText("Caption copied.")).toBeTruthy();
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
    await dialog.findByText("Enlace copiado.");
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
          initialTeam={initialTeam}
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
      await dialog.findByText("Enlace copiado.");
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
      await dialog.findByText("Texto copiado.");
      expect(writeText).toHaveBeenCalledWith(caption.value);
      fireEvent.click(dialog.getByRole("button", { name: "Copiar enlace" }));
      await dialog.findByText("Enlace copiado.");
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
      resultRef: index === 0 || entry.status !== "official" ? "a".repeat(22) : undefined,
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

  it("lists rounds and switches to agenda view with official scores in place", async () => {
    await renderEs(
      <PortalCalendarView
        sharing={{ portalRef: portalRefFixture, readResult: async () => ({ status: "not_found" }) }}
        calendar={{ timeZone: "America/Lima", entries: publicCalendarFixture }}
      />,
    );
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

  it("says an official result was a walkover, and nothing for a pending one (#356)", async () => {
    const [first, second] = publicCalendarFixture;
    if (!first || !second) throw new Error("calendar fixture needs two entries");
    await renderEs(
      <PortalCalendarView
        calendar={{
          timeZone: "America/Lima",
          entries: [
            { ...first, status: "official", resultOrigin: "walkover" },
            { ...second, status: "awaiting_result", score: null, resultOrigin: "walkover" },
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
  });

  it("applies an initial team filter when navigated from the teams directory", async () => {
    await renderEs(
      <PortalCalendarView
        calendar={{ timeZone: "America/Lima", entries: publicCalendarFixture }}
        initialTeam="Real Sur"
      />,
    );
    expect(screen.getByText("Mostrando 2 de 4 enfrentamientos")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    expect(screen.getByText("4 enfrentamientos")).toBeTruthy();
  });

  it("explains a competition without fixture instead of an empty list", async () => {
    await renderEs(<PortalCalendarView calendar={{ timeZone: "America/Lima", entries: [] }} />);
    expect(screen.getByText("El calendario aún no está publicado")).toBeTruthy();
  });

  it("puts podium, featured match, official table, leaders, and calendar blocks on the cover", async () => {
    await renderEs(
      <PortalCoverView
        calendar={{ timeZone: "America/Lima", entries: publicCalendarFixture }}
        leaders={coverLeadersFromRankings([publicRankingFixture])}
        portalRef={portalRefFixture}
        standings={publicStandingsFixture}
      />,
    );
    expect(screen.getByRole("region", { name: "Podio oficial" })).toBeTruthy();
    expect(screen.getByRole("article", { name: "Partido destacado" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Tabla oficial" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Líderes individuales" })).toBeTruthy();
    const results = within(screen.getByRole("region", { name: "Últimos resultados" }));
    expect(results.getByLabelText("Resultado oficial 2–1")).toBeTruthy();
    const upcoming = within(screen.getByRole("region", { name: "Próximos enfrentamientos" }));
    expect(upcoming.getAllByRole("article")).toHaveLength(2);
  });

  it("offers a retry when the calendar read failed instead of calling it unpublished", async () => {
    const onRetry = vi.fn();
    const empty = { ...publicStandingsFixture, rows: [] };
    await renderEs(
      <PortalCoverView
        calendar={null}
        onCalendarRetry={onRetry}
        portalRef={portalRefFixture}
        standings={empty}
      />,
    );
    expect(screen.queryByText("El calendario aún no está publicado")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(onRetry).toHaveBeenCalledOnce();
    cleanup();

    await renderEs(
      <PortalCoverView
        calendar={{ timeZone: "America/Lima", entries: [] }}
        portalRef={portalRefFixture}
        standings={empty}
      />,
    );
    expect(screen.getByText("El calendario aún no está publicado")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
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
      <PortalCoverView calendar={null} portalRef={portalRefFixture} standings={standings} />,
    );
    expect(screen.getByText("Los dos primeros pasan al playoff")).toBeTruthy();
    cleanup();

    await renderEs(<PortalStandingsView standings={standings} />);
    expect(screen.getByText("Los dos primeros pasan al playoff")).toBeTruthy();
  });
});

describe("tables", () => {
  it("renders the official table with KPI summary, form strip, and its empty state", async () => {
    await renderEs(<PortalStandingsView standings={publicStandingsFixture} />);
    expect(screen.getAllByText(/0?3:00 UTC/)).toHaveLength(2);
    expect(screen.getByRole("region", { name: "Resumen de la clasificación" })).toBeTruthy();
    expect(screen.getByRole("cell", { name: /Atlético Norte/ })).toBeTruthy();
    expect(screen.getByRole("cell", { name: "-1" })).toBeTruthy();
    expect(screen.getAllByText("Victoria").length).toBeGreaterThan(0);
    cleanup();
    await renderEs(<PortalStandingsView standings={{ ...publicStandingsFixture, rows: [] }} />);
    expect(screen.getByText("Aún no hay tabla")).toBeTruthy();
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

  it("shows the ranking KPI summary, criterion, search filter, and links every kind", async () => {
    await renderEs(
      <PortalRankingView portalRef={portalRefFixture} ranking={publicRankingFixture} />,
    );
    expect(screen.getByRole("region", { name: "Resumen del ranking" })).toBeTruthy();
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
    fireEvent.change(search, { target: { value: "nadie" } });
    expect(screen.getByText("Ningún jugador coincide")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    expect(screen.getByRole("cell", { name: /Nico_10/ })).toBeTruthy();
  });
});

describe("structure", () => {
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
  });

  it("keeps each match of a two-leg tie in both the canvas and the list", async () => {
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
    expect(screen.getByText("(3 · 0)")).toBeTruthy();
    expect(screen.getByText("(0 · 1)")).toBeTruthy();
  });

  it("says there is no bracket yet before the fixture exists", async () => {
    await renderEs(<PortalBracketView bracket={null} format="knockout" />);
    expect(screen.getByText("Aún no hay cuadro")).toBeTruthy();
  });

  it("says a league has no elimination stage when its bracket URL is opened", async () => {
    await renderEs(<PortalBracketView bracket={null} format="league" />);
    expect(screen.getByText("Esta competición no tiene eliminatorias")).toBeTruthy();
  });

  it("lists teams enriched with standings, supports search, and explains an empty list", async () => {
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
    expect(screen.getByText("#1")).toBeTruthy();
    const search = screen.getByRole("searchbox", { name: "Buscar equipo" });
    fireEvent.change(search, { target: { value: "Sur" } });
    expect(screen.getByText("Real Sur")).toBeTruthy();
    expect(screen.queryByText("Unión Oeste")).toBeNull();
    cleanup();
    await renderEs(<PortalTeamsView teams={[]} />);
    expect(screen.getByText("Aún no hay equipos confirmados")).toBeTruthy();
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
    expect(screen.getAllByRole("link", { name: "Ver partidos" })).toHaveLength(2);
  });

  it("spells out the competition rules and platform tiebreak rules", async () => {
    await renderEs(<PortalRulesView rules={publicRulesFixture} />);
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
    expect(table.getByText("Grupo A")).toBeTruthy();
    expect(table.getByText("#2")).toBeTruthy();
    expect(table.getByText("−3 pts")).toBeTruthy();
    expect(table.getByText("3 puntos descontados por sanción")).toBeTruthy();

    const roster = within(screen.getByRole("region", { name: "Plantilla" }));
    expect(roster.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "ElTanque",
      "Pibe_9",
    ]);

    const results = within(screen.getByRole("region", { name: "Resultados oficiales" }));
    expect(results.getByLabelText("Resultado oficial 2–1")).toBeTruthy();

    expect(screen.getByRole("link", { name: "Todos los equipos" }).getAttribute("href")).toBe(
      "/liga-norte/cmp_apertura/teams",
    );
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
    expect(screen.getByRole("region", { name: "Table position" })).toBeTruthy();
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
    const links = list.getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/liga-norte/cmp_apertura",
      "/liga-norte/cmp_copa",
    ]);
    expect(links[0]?.textContent).toContain("Liga Norte Apertura");
    expect(links[0]?.textContent).toContain("En juego");
    expect(links[1]?.textContent).toContain("Finalizada");
    expect([...document.querySelectorAll("img")].map((img) => img.getAttribute("src"))).toContain(
      publicOrganizationFixture.competitions[1]?.coverImageUrl,
    );
    expect(screen.getByText("2 competiciones")).toBeTruthy();
  });

  it("says there are no public competitions yet without calling it an error", async () => {
    await renderEs(
      <PortalOrganizationView {...publicOrganizationFixture} competitions={[]} />,
      "/liga-norte/x/y",
    );
    expect(screen.getByText("Aún no hay competiciones públicas")).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Competiciones" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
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

  it("speaks English", async () => {
    await renderIn(
      "en",
      <PortalOrganizationView {...publicOrganizationFixture} competitions={[]} />,
      "/liga-norte/x/y",
    );
    expect(screen.getByText("No public competitions yet")).toBeTruthy();
  });

  it("does not say whether the organization exists", async () => {
    await renderEs(<PortalOrganizationNotFound />);
    expect(screen.getByText("Esta organización no está disponible")).toBeTruthy();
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
