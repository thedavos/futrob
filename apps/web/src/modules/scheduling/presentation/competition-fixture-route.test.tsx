// @vitest-environment jsdom

import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { leagueDraft } from "@/modules/competitions/presentation/competition-rules-fixtures.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { compactSwissFixture } from "./competition-fixture.fixtures.ts";
import { CompetitionFixtureRoute } from "./competition-fixture-page.tsx";

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  useRouterState: () => undefined,
  Link: ({ children }: { children?: ReactNode }) => <a href="#encounter">{children}</a>,
}));

const permissions = vi.hoisted(() => ({ manage: true }));
vi.mock("@/shared/presentation/permissions/index.ts", () => ({
  useCapabilities: () => ({ manageSchedule: permissions.manage, loading: false }),
}));

const API = "/api/v1/organizations/org-1/competitions/competition-1";

type Server = {
  fixture: unknown;
  draft: object;
  approved: number;
  standings: unknown;
};

function serve(server: Server) {
  const posts: { path: string; body: unknown }[] = [];
  const reads: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = input instanceof Request ? new URL(input.url).pathname : String(input);
      const method = init?.method ?? "GET";
      if (method === "POST") {
        posts.push({ path, body: await new Response(init?.body).json() });
        // A preview answers what would be saved and saves nothing.
        if (path.endsWith("/preview")) {
          return Response.json({
            fixture: compactSwissFixture.fixture,
            teams: compactSwissFixture.teams,
          });
        }
        server.fixture = compactSwissFixture.fixture;
        return Response.json(compactSwissFixture.fixture);
      }
      reads.push(path);
      if (path === `${API}/fixture`) {
        return Response.json({ fixture: server.fixture, teams: compactSwissFixture.teams });
      }
      if (path === `${API}/standings`) return Response.json({ standings: server.standings });
      if (path === `${API}/participants`) {
        return Response.json({
          participants: Array.from({ length: server.approved }, (_, index) => ({
            id: `entry-${index}`,
            organizationId: "org-1",
            competitionId: "competition-1",
            teamId: `team-${index}`,
            status: "approved",
            createdAt: "2026-01-01T00:00:00.000Z",
          })),
        });
      }
      if (path.endsWith("/competition-1") || path.endsWith("/draft")) {
        return Response.json(server.draft);
      }
      return Response.json(
        { code: "api.not_found", messageKey: "errors.fallback" },
        { status: 404 },
      );
    }),
  );
  return { posts, reads };
}

const draftOf = (format: string, status: string) => ({
  ...leagueDraft,
  competition: { ...leagueDraft.competition, format, status, timeZone: "America/Lima" },
});

function renderRoute() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
      <QueryClientProvider client={client}>
        <CompetitionFixtureRoute competitionId="competition-1" organizationId="org-1" />
      </QueryClientProvider>
    </I18nProvider>,
  );
  return client;
}

beforeEach(() => {
  permissions.manage = true;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("CompetitionFixtureRoute", () => {
  it("offers generation for any published competition, sized by its approved Teams", async () => {
    serve({ fixture: null, draft: draftOf("league", "published"), approved: 4, standings: null });
    renderRoute();

    expect(await screen.findByRole("button", { name: "Ver vista previa" })).toBeTruthy();
    expect(screen.getByText("Todos contra todos entre los 4 equipos aprobados.")).toBeTruthy();
    expect(screen.getByText("Horarios en America/Lima")).toBeTruthy();
  });

  it("previews through the BFF, then posts the generation and shows the fixture it reads back", async () => {
    const server = serve({
      fixture: null,
      draft: draftOf("swiss", "published"),
      approved: 5,
      standings: null,
    });
    const client = renderRoute();
    // A pending task the sidebar cached; generating can void the selection behind it.
    const pending = queryKeys.activities.organization("org-1", { status: "open" });
    client.setQueryData(pending, { items: [] });

    fireEvent.change(await screen.findByLabelText("Inicio de la ronda 1"), {
      target: { value: "2030-01-15T20:00" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Ver vista previa" }));
    const body = {
      generationVersion: 1,
      startsAt: "2030-01-16T01:00:00.000Z",
      roundIntervalDays: 7,
      homeAndAway: false,
      swiss: { rounds: 3 },
    };
    await screen.findByRole("region", { name: "Calendario de la vista previa" });
    expect(server.posts).toEqual([{ path: `${API}/fixture/preview`, body }]);

    fireEvent.click(screen.getByRole("button", { name: "Generar calendario" }));

    await waitFor(() => expect(server.posts).toHaveLength(2));
    expect(server.posts[1]).toEqual({
      path: `${API}/fixture`,
      body: { ...body, seed: compactSwissFixture.fixture!.seed },
    });
    expect(await screen.findByRole("heading", { name: "Fase suiza" })).toBeTruthy();
    expect(client.getQueryState(pending)?.isInvalidated).toBe(true);
    expect(screen.getByText("Calendario generado.")).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Regenerar calendario" })).toBeTruthy();
  });

  it.each([
    ["an unpublished competition", "draft", "Publica la competición para generar su calendario."],
  ])("explains why %s cannot generate", async (_name, status, copy) => {
    const server = serve({
      fixture: null,
      draft: draftOf("league", status),
      approved: 5,
      standings: null,
    });
    renderRoute();

    expect(await screen.findByText(copy)).toBeTruthy();
    await waitFor(() => expect(server.reads).toContain(`${API}/participants`));
    expect(screen.queryByRole("button", { name: "Ver vista previa" })).toBeNull();
  });

  it("does not read the draft for an actor who cannot manage the schedule", async () => {
    permissions.manage = false;
    const server = serve({
      fixture: null,
      draft: draftOf("swiss", "published"),
      approved: 5,
      standings: null,
    });
    renderRoute();

    expect(await screen.findByText("Aún no hay calendario")).toBeTruthy();
    expect(server.reads).toEqual([`${API}/fixture`]);
  });

  it("offers the organizer actions until the standings say the competition is over", async () => {
    serve({
      fixture: compactSwissFixture.fixture,
      draft: draftOf("swiss", "published"),
      approved: 5,
      standings: null,
    });
    renderRoute();

    expect(await screen.findByRole("button", { name: "Retirar equipo" })).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Regenerar calendario" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Acciones de Cuervos FC contra Sur United" }),
    ).toBeTruthy();
  });

  it("hides the organizer actions once the Swiss table is final", async () => {
    const server = serve({
      fixture: compactSwissFixture.fixture,
      draft: draftOf("swiss", "published"),
      approved: 5,
      standings: {
        competitionId: "competition-1",
        organizationId: "org-1",
        formulaVersion: "swiss-points-buchholz-gd-gf-v1",
        rows: [],
        sourceRevisionMax: 1,
        updatedAt: "2026-10-12T01:00:00.000Z",
        playoffSpots: null,
        swiss: { roundsTotal: 4, roundsCompleted: 4, currentRound: null, isFinal: true },
      },
    });
    renderRoute();

    expect(await screen.findByRole("heading", { name: "Fase suiza" })).toBeTruthy();
    await waitFor(() => expect(server.reads).toContain(`${API}/standings`));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Retirar equipo" })).toBeNull(),
    );
  });

  it("offers no actions to an actor who cannot manage the schedule", async () => {
    permissions.manage = false;
    const server = serve({
      fixture: compactSwissFixture.fixture,
      draft: draftOf("swiss", "published"),
      approved: 5,
      standings: null,
    });
    renderRoute();

    expect(await screen.findByRole("heading", { name: "Fase suiza" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retirar equipo" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Regenerar calendario" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Acciones de / })).toBeNull();
    expect(server.reads).toEqual([`${API}/fixture`]);
  });
});
