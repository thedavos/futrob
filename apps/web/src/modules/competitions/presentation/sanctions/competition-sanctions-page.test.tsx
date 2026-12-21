// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { CompetitionSanctionDto } from "@futrob/api-contracts";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { LiveStatusRegion } from "@/shared/presentation/live-status-region.tsx";
import { StubRouterProvider } from "@/shared/presentation/stub-router.tsx";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { teamSummaryFixture } from "@/modules/teams/presentation/competition-teams-view.fixtures.ts";
import {
  CompetitionSanctionsPageView,
  CompetitionSanctionsRoute,
} from "./competition-sanctions-page.tsx";
import { sanctionSearchSchema } from "./sanction-search.ts";
import { TeamSanctionsSection, TeamSanctionsSectionView } from "./team-sanctions-section.tsx";

const COMPETITION = "/api/v1/organizations/org-1/competitions/competition-1";

const active: CompetitionSanctionDto = {
  id: "sanction-1",
  competitionId: "competition-1",
  targetType: "team",
  teamId: "team-1",
  teamName: "Cuervos FC",
  playerProfileId: null,
  playerName: null,
  type: "points_deduction",
  pointsDeducted: 3,
  suspensionMatches: null,
  encounterId: null,
  reason: "Alineación indebida",
  imposedByActorId: "actor-organizer",
  imposedAt: "2026-10-14T18:00:00.000Z",
  requestId: "req-1",
  revocation: null,
};

const failure = (status: number, code: string) =>
  Response.json({ code, messageKey: `errors.${code}` }, { status });

type Sent = { readonly method: string; readonly path: string; readonly body: unknown };

function serve({
  canManage,
  list,
  organizationAccess,
  teams,
}: {
  readonly canManage: boolean;
  readonly list: () => Response;
  readonly organizationAccess?: () => Response | Promise<Response>;
  readonly teams?: () => Response;
}) {
  const sent: Sent[] = [];
  let sanctions = [active];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), "https://web.test");
      const method = init?.method ?? "GET";
      const body: unknown = init?.body ? JSON.parse(String(init.body)) : null;
      sent.push({ method, path: url.pathname, body });
      if (url.pathname === "/api/v1/authorization/effective-access") {
        if (
          !url.searchParams.has("competitionId") &&
          url.searchParams.get("organizationId") === "org-1"
        ) {
          return organizationAccess?.() ?? failure(403, "api.forbidden");
        }
        return Response.json({
          actorId: "actor-1",
          scope: { organizationId: "org-1", competitionId: "competition-1" },
          roles: [],
          permissions: [
            {
              permission: COMPETITION_PERMISSION.sanctionsManage,
              allowed: canManage,
              decidedAt: "organization",
            },
          ],
        });
      }
      if (
        (url.pathname === `${COMPETITION}/sanctions` ||
          url.pathname === `${COMPETITION}/teams/team-1/sanctions`) &&
        method === "GET"
      ) {
        const response = list();
        return response.ok ? Response.json({ sanctions }) : response;
      }
      if (url.pathname === `${COMPETITION}/team-management`) {
        if (teams) return teams();
        const team = teamSummaryFixture();
        return Response.json({
          items: [{ ...team, entry: { ...team.entry, status: "approved" } }],
          nextCursor: null,
        });
      }
      if (url.pathname === `${COMPETITION}/encounters`) {
        return Response.json({ encounters: [] });
      }
      if (url.pathname === `${COMPETITION}/sanctions/sanction-1/revoke` && method === "POST") {
        const revoked = {
          ...active,
          revocation: {
            actorId: "actor-1",
            revokedAt: "2026-10-15T10:00:00.000Z",
            reason: "Error de registro",
            requestId: "req-2",
          },
        };
        sanctions = [revoked];
        return Response.json(revoked);
      }
      return failure(404, "api.not_found");
    }),
  );
  return sent;
}

function organizationPermissions(profile: boolean, competitions: boolean) {
  return Response.json({
    actorId: "actor-1",
    scope: { organizationId: "org-1" },
    roles: [],
    permissions: [
      { permission: ORGANIZATION_PERMISSION.read, allowed: profile, decidedAt: "organization" },
      { permission: COMPETITION_PERMISSION.read, allowed: competitions, decidedAt: "organization" },
      {
        permission: COMPETITION_PERMISSION.sanctionsRead,
        allowed: true,
        decidedAt: "organization",
      },
    ],
  });
}

function renderRoute(
  view: "competition" | "team" = "competition",
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  render(
    <QueryClientProvider client={queryClient}>
      <I18nProvider initialLocale="es">
        <StubRouterProvider>
          {view === "competition" ? (
            <CompetitionSanctionsRoute competitionId="competition-1" organizationId="org-1" />
          ) : (
            <TeamSanctionsSection
              competitionId="competition-1"
              organizationId="org-1"
              teamId="team-1"
            />
          )}
        </StubRouterProvider>
      </I18nProvider>
    </QueryClientProvider>,
  );
  return queryClient;
}

function renderSanctionsWithWorkspace() {
  const root = createRootRoute();
  const sanctions = createRoute({
    getParentRoute: () => root,
    path: "/",
    component: () => (
      <CompetitionSanctionsRoute competitionId="competition-1" organizationId="org-1" />
    ),
  });
  const personal = createRoute({
    getParentRoute: () => root,
    path: "/player",
    component: () => <h1>Inicio personal</h1>,
  });
  const router = createRouter({
    routeTree: root.addChildren([sanctions, personal]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <I18nProvider initialLocale="es">
        <RouterProvider router={router} />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return client;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Competition sanctions page", () => {
  it("groups by team ID, filters by target, status and reason, and restores the list", async () => {
    const user = userEvent.setup();
    const suspension: CompetitionSanctionDto = {
      ...active,
      id: "s2",
      targetType: "player",
      playerName: "Diego Ramírez",
      playerProfileId: "p1",
      type: "match_suspension",
      pointsDeducted: null,
      suspensionMatches: 2,
      revocation: {
        reason: "Revisión del vídeo",
        actorId: "org",
        requestId: "rev",
        revokedAt: "2026-10-17T11:00:00Z",
      },
    };
    const other = { ...active, id: "s3", teamId: "team-2", reason: "Partido suspendido" };
    render(
      <I18nProvider initialLocale="es">
        <CompetitionSanctionsPageView
          commands={null}
          competitionId="competition-1"
          organizationId="org-1"
          state={{ kind: "ready", data: { sanctions: [active, suspension, other] } }}
        />
      </I18nProvider>,
    );
    const first = screen.getByRole("button", { name: /Cuervos FC.*2 sanciones/ });
    const second = screen.getByRole("button", { name: /Cuervos FC.*1 sanción/ });
    expect(first.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Diego Ramírez")).toBeTruthy();
    const quick = screen.getByRole("button", { name: /Resumen de sanción · Diego Ramírez/ });
    await user.click(quick);
    expect(quick).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Revisión del vídeo")).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(quick);
    expect(screen.queryByText("Revisión del vídeo")).toBeNull();
    await user.click(second);
    expect(first.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByText(other.reason)).toBeTruthy();
    await user.click(screen.getByRole("tab", { name: /Revocadas/ }));
    const input = screen.getByRole("searchbox");
    await user.type(input, "ramirez");
    expect(screen.getByText("Diego Ramírez")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Borrar búsqueda" }));
    expect(document.activeElement).toBe(input);
    expect(screen.getByRole("tab", { name: /Revocadas/, selected: true })).toBeTruthy();
    await user.type(input, "revision");
    await user.click(screen.getByRole("button", { name: "Filtros" }));
    await user.click(screen.getByRole("combobox", { name: "Tipo" }));
    await user.click(await screen.findByRole("option", { name: "Advertencia" }));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Filtros" }));
    expect(screen.getByRole("combobox", { name: "Tipo" }).textContent).not.toContain("Advertencia");
    await user.click(screen.getByRole("combobox", { name: "Sancionado" }));
    await user.click(await screen.findByRole("option", { name: "Jugador" }));
    expect(screen.getByText("Diego Ramírez")).toBeTruthy();
    await user.click(screen.getByRole("combobox", { name: "Tipo" }));
    await user.click(await screen.findByRole("option", { name: "Advertencia" }));
    expect(screen.queryByText("Ninguna sanción coincide con los filtros")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    expect(screen.getByText("Ninguna sanción coincide con los filtros")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    expect(screen.getAllByRole("button", { name: /^Cuervos FC.*sanci(ón|ones)/ })).toHaveLength(2);
    expect(screen.getByRole("searchbox").getAttribute("value")).toBe("");
  });

  it("ignores stale URL filters without losing valid ones", () => {
    expect(
      sanctionSearchSchema.parse({
        status: "expired",
        type: "warning",
        q: "a".repeat(121),
        target: "player",
      }),
    ).toEqual({ type: "warning", target: "player" });
  });

  it("rechecks the list before showing cached active sanctions on return from Match Center", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    client.setQueryData(queryKeys.competitions.sanctions("org-1", "competition-1"), {
      sanctions: [
        {
          ...active,
          type: "administrative_defeat",
          encounterId: "encounter-1",
          pointsDeducted: null,
          reason: "Derrota revocada en otra pestaña",
        },
      ],
    });
    serve({ canManage: true, list: () => Response.json({}) });
    renderRoute("competition", client);

    expect(screen.queryByText("Derrota revocada en otra pestaña")).toBeNull();
    expect(await screen.findByText(active.reason)).toBeTruthy();
  });

  it("reserves the team groups while the list loads and skips the empty state", () => {
    const commands = {
      impose: async () => undefined,
      revoke: async () => undefined,
    };
    const { rerender } = render(
      <I18nProvider initialLocale="es">
        <LiveStatusRegion />
        <CompetitionSanctionsPageView
          commands={commands}
          competitionId="competition-1"
          organizationId="org-1"
          state={{ kind: "loading" }}
        />
      </I18nProvider>,
    );

    const status = screen.getByRole("status", { name: "Cargando sanciones" });
    expect(status.textContent).toBe("Cargando sanciones");
    expect(status.closest("[aria-busy='true']")).toBeNull();
    expect(document.querySelector("[aria-busy='true']")).not.toBeNull();
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.queryByText("Sin sanciones")).toBeNull();
    expect(screen.queryByRole("button", { name: "Sancionar" })).toBeNull();

    rerender(
      <I18nProvider initialLocale="es">
        <LiveStatusRegion />
        <CompetitionSanctionsPageView
          commands={commands}
          competitionId="competition-1"
          organizationId="org-1"
          state={{ kind: "ready", data: { sanctions: [active] } }}
        />
      </I18nProvider>,
    );

    expect(document.contains(status)).toBe(true);
    expect(status.textContent).toBe("");
    expect(status.getAttribute("aria-label")).toBeNull();
    expect(document.querySelector("[aria-busy='true']")).toBeNull();
  });

  it("keeps the team loading status outside the busy table wrapper and clears it when ready", () => {
    const { rerender } = render(
      <I18nProvider initialLocale="es">
        <TeamSanctionsSectionView state={{ kind: "loading" }} />
      </I18nProvider>,
    );

    const status = screen.getByRole("status", { name: "Cargando las sanciones del equipo" });
    expect(status.textContent).toBe("Cargando las sanciones del equipo");
    expect(status.closest("[aria-busy='true']")).toBeNull();
    expect(document.querySelector("[aria-busy='true']")).not.toBeNull();
    expect(screen.getByRole("columnheader", { name: "Sanción" })).toBeTruthy();
    expect(screen.queryByRole("columnheader", { name: "Acciones" })).toBeNull();
    expect(document.querySelector("[data-slot='table-container']")?.getAttribute("tabindex")).toBe(
      "-1",
    );

    rerender(
      <I18nProvider initialLocale="es">
        <TeamSanctionsSectionView state={{ kind: "ready", data: { sanctions: [active] } }} />
      </I18nProvider>,
    );

    expect(document.contains(status)).toBe(true);
    expect(status.textContent).toBe("");
    expect(status.getAttribute("aria-label")).toBeNull();
    expect(document.querySelector("[aria-busy='true']")).toBeNull();
  });

  it("lets an actor with sanctions.manage revoke with a reason and keeps the row as revoked", async () => {
    const user = userEvent.setup();
    const sent = serve({ canManage: true, list: () => Response.json({}) });
    renderRoute();

    const groups = await screen.findByRole("region", { name: "Sanciones de la competición" });
    expect(within(groups).getByText("−3 puntos")).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Sancionar" })).toBeTruthy();

    await user.click(within(groups).getByRole("button", { name: /Descuento de puntos/ }));
    await user.click(screen.getByRole("button", { name: "Revocar" }));
    await user.type(screen.getByLabelText("Motivo"), "Error de registro");
    await user.click(screen.getByRole("button", { name: "Revocar sanción" }));

    const detail = await screen.findByRole("dialog", { name: "Detalle de la sanción" });
    expect(await within(detail).findByText("Error de registro")).toBeTruthy();
    expect(within(detail).queryByRole("button", { name: "Revocar" })).toBeNull();
    await user.keyboard("{Escape}");
    expect(await within(groups).findByText("Revocada")).toBeTruthy();
    expect(sent).toContainEqual({
      method: "POST",
      path: `${COMPETITION}/sanctions/sanction-1/revoke`,
      body: { reason: "Error de registro" },
    });
  });

  it("shows the list without impose or revoke controls to a reader without sanctions.manage", async () => {
    serve({ canManage: false, list: () => Response.json({}) });
    renderRoute();

    const groups = await screen.findByRole("region", { name: "Sanciones de la competición" });
    expect(within(groups).getByText("Cuervos FC")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sancionar" })).toBeNull();
    await userEvent
      .setup()
      .click(within(groups).getByRole("button", { name: /Descuento de puntos/ }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Revocar" })).toBeNull();
  });

  it("links an active administrative defeat to its official result only for a result approver (#356)", async () => {
    const defeat: CompetitionSanctionDto = {
      ...active,
      id: "sanction-2",
      type: "administrative_defeat",
      pointsDeducted: null,
      encounterId: "encounter-1",
    };
    const revoked: CompetitionSanctionDto = {
      ...defeat,
      id: "sanction-3",
      revocation: {
        actorId: "actor-1",
        revokedAt: "2026-10-15T10:00:00.000Z",
        reason: "Error de registro",
        requestId: "req-3",
      },
    };
    const renderView = (canOfficialize: boolean) => {
      const root = createRootRoute({
        component: () => (
          <CompetitionSanctionsPageView
            canOfficialize={canOfficialize}
            commands={null}
            competitionId="competition-1"
            organizationId="org-1"
            state={{ kind: "ready", data: { sanctions: [active, defeat, revoked] } }}
          />
        ),
      });
      const router = createRouter({
        routeTree: root,
        history: createMemoryHistory({ initialEntries: ["/"] }),
      });
      return render(
        <I18nProvider initialLocale="es">
          <RouterProvider router={router} />
        </I18nProvider>,
      );
    };

    const user = userEvent.setup();
    renderView(true);
    await user.click(
      await screen.findByRole("button", { name: /Derrota administrativa.*Revocada/ }),
    );
    expect(screen.queryByRole("link", { name: "Oficializar derrota" })).toBeNull();
    await user.keyboard("{Escape}");
    await user.click(
      await screen.findByRole("button", { name: /Derrota administrativa.*Vigente/ }),
    );
    const links = await screen.findAllByRole("link", { name: "Oficializar derrota" });
    expect(links).toHaveLength(1);
    const href = links[0]?.getAttribute("href") ?? "";
    expect(href.startsWith("/orgs/org-1/competitions/competition-1/encounters/encounter-1?")).toBe(
      true,
    );
    const search = new URLSearchParams(href.slice(href.indexOf("?")));
    expect(Object.fromEntries(search)).toEqual({
      administrative: "administrative_defeat",
      loser: "team-1",
      originType: "sanction",
      originId: "sanction-2",
    });
    cleanup();

    renderView(false);
    await user.click(
      await screen.findByRole("button", { name: /Derrota administrativa.*Vigente/ }),
    );
    await screen.findByRole("dialog");
    expect(screen.queryByRole("link", { name: "Oficializar derrota" })).toBeNull();
  });

  it("shows the permission state, not an empty list, when the API refuses with 403", async () => {
    serve({ canManage: false, list: () => failure(403, "api.forbidden") });
    renderRoute();

    expect(await screen.findByText("Sanciones no disponibles")).toBeTruthy();
    expect(screen.getByText("Acceso restringido")).toBeVisible();
    expect(screen.getByRole("link", { name: "Volver a la competición" }).getAttribute("href")).toBe(
      "/orgs/org-1/competitions/competition-1",
    );
    expect(screen.queryByText("Sin sanciones")).toBeNull();
    expect(screen.queryByRole("button", { name: "Sancionar" })).toBeNull();
  });

  it("preserves the focused personal exit when the organization exit becomes available after a 404", async () => {
    const pending: ((response: Response) => void)[] = [];
    serve({
      canManage: false,
      list: () => failure(404, "competitions.not_found"),
      organizationAccess: () => new Promise<Response>((resolve) => pending.push(resolve)),
    });
    renderSanctionsWithWorkspace();
    const user = userEvent.setup();

    expect(await screen.findByText("Competición no encontrada")).toBeTruthy();
    expect(screen.queryByText("Acceso restringido")).toBeNull();
    expect(pending).toHaveLength(1);
    const personal = screen.getByRole("link", { name: "Volver al espacio personal" });
    expect(personal.getAttribute("href")).toBe("/player");
    await user.tab();
    expect(document.activeElement).toBe(personal);
    expect(screen.queryByRole("link", { name: "Volver a la organización" })).toBeNull();
    expect(screen.queryByRole("status", { name: "Cargando sanciones" })).toBeNull();

    pending[0](organizationPermissions(true, true));
    const exit = await screen.findByRole("link", { name: "Volver a la organización" });
    expect(exit.getAttribute("href")).toBe("/orgs/org-1");
    expect(document.activeElement).toBe(personal);
    expect(personal.getAttribute("href")).toBe("/player");
    expect(screen.getByRole("link", { name: "Volver al espacio personal" })).toBe(personal);
    expect(screen.queryByRole("link", { name: "Volver a la competición" })).toBeNull();
    expect(screen.queryByText("Sin sanciones")).toBeNull();
    expect(screen.queryByRole("button", { name: "Sancionar" })).toBeNull();

    await user.keyboard("{Enter}");
    expect(await screen.findByRole("heading", { name: "Inicio personal" })).toBeTruthy();
  });

  it.each([
    ["both reads are denied", () => organizationPermissions(false, false)],
    ["profile read is denied", () => organizationPermissions(false, true)],
    ["competition list read is denied", () => organizationPermissions(true, false)],
    ["access is unavailable", () => failure(503, "api.unavailable")],
  ] as const)(
    "returns to the personal workspace after a 404 when %s",
    async (_, organizationAccess) => {
      serve({
        canManage: false,
        list: () => failure(404, "competitions.not_found"),
        organizationAccess,
      });
      const client = renderSanctionsWithWorkspace();

      await screen.findByText("Competición no encontrada");
      await waitFor(() => expect(client.isFetching()).toBe(0));
      const exit = screen.getByRole("link", { name: "Volver al espacio personal" });
      expect(exit.getAttribute("href")).toBe("/player");
      expect(screen.queryByRole("link", { name: "Volver a la organización" })).toBeNull();
      await userEvent.setup().click(exit);
      expect(await screen.findByRole("heading", { name: "Inicio personal" })).toBeTruthy();
    },
  );

  it.each(["competition", "team"] as const)(
    "removes cached %s sanctions after a refreshed read is denied",
    async (view) => {
      let denied = false;
      serve({
        canManage: false,
        list: () => (denied ? failure(403, "api.forbidden") : Response.json({})),
      });
      const queryClient = renderRoute(view);
      const label = view === "competition" ? "Sanciones de la competición" : "Sanciones del equipo";
      expect(
        await screen.findByRole(view === "team" ? "table" : "region", { name: label }),
      ).toBeTruthy();

      denied = true;
      await act(async () => {
        await queryClient.invalidateQueries({
          queryKey: queryKeys.competitions.sanctions("org-1", "competition-1"),
        });
      });

      expect(
        await screen.findByText(
          view === "competition"
            ? "Sanciones no disponibles"
            : "No puedes ver las sanciones de este equipo.",
        ),
      ).toBeTruthy();
      expect(screen.queryByRole(view === "team" ? "table" : "region", { name: label })).toBeNull();
      expect(screen.queryByText("Alineación indebida")).toBeNull();
    },
  );

  it("rejects fractional deductions instead of silently recording fewer points", async () => {
    const user = userEvent.setup();
    const sent = serve({ canManage: true, list: () => Response.json({}) });
    renderRoute();

    await user.click(await screen.findByRole("button", { name: "Sancionar" }));
    await user.click(screen.getByRole("combobox", { name: "Tipo" }));
    await user.click(await screen.findByRole("option", { name: "Descuento de puntos" }));
    await user.click(screen.getByRole("combobox", { name: "Equipo" }));
    await user.click(await screen.findByRole("option", { name: "Cuervos FC" }));
    await user.type(screen.getByLabelText("Puntos a descontar"), "1.9");
    await user.type(screen.getByLabelText("Motivo"), "Alineación indebida");
    await user.click(screen.getByRole("button", { name: "Registrar sanción" }));

    expect(await screen.findByText("Escribe un número entero entre 1 y 100.")).toBeTruthy();
    expect(sent.filter((request) => request.method === "POST")).toEqual([]);
  });

  it("offers a retry, not an empty team picker, when the team list is refused", async () => {
    const user = userEvent.setup();
    serve({
      canManage: true,
      list: () => Response.json({ sanctions: [] }),
      teams: () => failure(403, "teams.read_forbidden"),
    });
    renderRoute();

    await user.click(await screen.findByRole("button", { name: "Sancionar" }));

    expect(await screen.findByRole("button", { name: "Reintentar" })).toBeTruthy();
    expect(screen.getAllByText("No se pudieron cargar los equipos.").length).toBeGreaterThan(0);
  });

  it("reads a refused team list again when the dialog reopens within the cache window", async () => {
    const user = userEvent.setup();
    let teamsStatus = 403;
    const sent = serve({
      canManage: true,
      list: () => Response.json({ sanctions: [] }),
      teams: () => {
        if (teamsStatus === 403) return failure(403, "teams.read_forbidden");
        const team = teamSummaryFixture();
        return Response.json({
          items: [{ ...team, entry: { ...team.entry, status: "approved" } }],
          nextCursor: null,
        });
      },
    });
    const queryClient = renderRoute();
    // The app client keeps reads fresh for 30 seconds; the refusal must not ride on that.
    queryClient.setDefaultOptions({ queries: { retry: false, staleTime: 30_000 } });

    await user.click(await screen.findByRole("button", { name: "Sancionar" }));
    expect(await screen.findByRole("button", { name: "Reintentar" })).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();

    teamsStatus = 200;
    await user.click(await screen.findByRole("button", { name: "Sancionar" }));

    expect(await screen.findByText("Elige un equipo")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
    expect(
      sent.filter((request) => request.path === `${COMPETITION}/team-management`),
    ).toHaveLength(2);
  });
});
