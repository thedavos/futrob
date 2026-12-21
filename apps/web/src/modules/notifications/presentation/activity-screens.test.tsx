import { PlayerPendingAction, usePlayerPendingAction } from "./player-pending-action.tsx";
// @vitest-environment jsdom

import { useState, type ComponentType, type ReactNode } from "react";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { onlineManager } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { ActivityEntryDto, ListActivitiesResponse } from "@futrob/api-contracts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  createTestQueryClient,
  QueryTestProvider,
} from "@/shared/presentation/query/query-test-utils.tsx";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { FutrobApiError } from "@futrob/sdk";
import type { ActivityListQuery } from "./activity-browser-client.ts";

const apiError = (status: number, code: string) =>
  new FutrobApiError({ status, body: { code, messageKey: `errors.${code}` } });
import { EmailUnsubscribePage } from "./email-unsubscribe-page.tsx";
import { OrganizationActivityPage } from "./organization-activity-page.tsx";
import { PlayerActivityPageView, PlayerActivityPage } from "./player-activity-page.tsx";
import {
  OrganizationRecentActivity,
  PlayerRecentActivity,
} from "./organization-recent-activity.tsx";
import { CompetitionActivityPage } from "./competition-activity-page.tsx";
import type { CompetitionActivitySearch } from "./activity-filters.ts";
import { useActivityFeedQuery } from "./activity-queries.ts";
import { ShellPendingQueue } from "./shell-pending-queue.tsx";

const listForOrganization =
  vi.fn<(organizationId: string, query?: ActivityListQuery) => Promise<ListActivitiesResponse>>();
const listMine = vi.fn<(query?: ActivityListQuery) => Promise<ListActivitiesResponse>>();

vi.mock("@/modules/notifications/presentation/activity-browser-client.ts", async (original) => ({
  ...(await original<typeof import("./activity-browser-client.ts")>()),
  activityBrowserClient: {
    listForOrganization: (organizationId: string, query?: ActivityListQuery) =>
      listForOrganization(organizationId, query),
    listMine: (query?: ActivityListQuery) => listMine(query),
  },
}));

function href(to: string, params?: Readonly<Record<string, string>>): string {
  return Object.entries(params ?? {}).reduce(
    (path, [key, value]) => path.replace(`$${key}`, value),
    to,
  );
}

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    params,
    search,
    children,
    ...props
  }: {
    to: string;
    params?: Readonly<Record<string, string>>;
    search?: Record<string, string>;
    children?: ReactNode;
  }) => (
    <a href={href(to, params) + (search ? "?" + new URLSearchParams(search) : "")} {...props}>
      {children}
    </a>
  ),
  createLink:
    (Component: ComponentType<{ href: string }>) =>
    ({ to, params, ...props }: { to: string; params?: Readonly<Record<string, string>> }) => (
      <Component href={href(to, params)} {...props} />
    ),
}));

const ORG = "org-a";

function entry(
  overrides: Partial<ActivityEntryDto> & Pick<ActivityEntryDto, "id">,
): ActivityEntryDto {
  return {
    organizationId: ORG,
    competitionId: "cmp-a",
    audience: "organization",
    kind: "match_dispute",
    status: "open",
    requiresAction: true,
    resourceType: "encounter",
    resourceId: "enc-1",
    subject: {
      competitionName: "Liga A",
      encounterLabel: "Cuervos vs Halcones",
      teamName: null,
      outcome: null,
    },
    openedAt: "2026-10-07T10:00:00.000Z",
    closedAt: null,
    expiresAt: null,
    lastEventAt: "2026-10-07T10:00:00.000Z",
    ...overrides,
  };
}

const dispute = entry({ id: "dispute" });
const resolvedDispute = entry({
  id: "dispute",
  status: "closed",
  closedAt: "2026-10-07T12:00:00.000Z",
  lastEventAt: "2026-10-07T12:00:00.000Z",
});
const publication = entry({
  id: "publication",
  kind: "competition_published",
  status: "closed",
  requiresAction: false,
  resourceType: "competition",
  resourceId: "cmp-a",
  subject: { competitionName: "Liga A", encounterLabel: null, teamName: null, outcome: null },
  openedAt: "2026-10-07T11:00:00.000Z",
  closedAt: "2026-10-07T11:00:00.000Z",
  lastEventAt: "2026-10-07T11:00:00.000Z",
});

function page(activities: readonly ActivityEntryDto[], nextCursor: string | null = null) {
  return { activities: [...activities], nextCursor };
}

function many(count: number, prefix: string): ActivityEntryDto[] {
  return Array.from({ length: count }, (_, index) =>
    entry({
      id: `${prefix}-${index}`,
      subject: { ...dispute.subject, encounterLabel: `Match ${prefix}-${index}` },
    }),
  );
}

function renderWith(ui: ReactNode, client = createTestQueryClient()) {
  return {
    client,
    ...render(
      <I18nProvider initialLocale="es">
        <QueryTestProvider client={client}>{ui}</QueryTestProvider>
      </I18nProvider>,
    ),
  };
}

function CompetitionFeed({
  access = "allowed",
}: {
  readonly access?: "allowed" | "forbidden" | "pending";
}) {
  const [search, onChange] = useState<CompetitionActivitySearch>({});
  return (
    <CompetitionActivityPage
      organizationId={ORG}
      competitionId="cmp-a"
      name="Liga A"
      access={access}
      search={search}
      onChange={onChange}
    />
  );
}

function PlayerFeed() {
  const [filter, setFilter] = useState<"all" | "pending" | "matches" | "invitations">("all");
  return <PlayerActivityPage filter={filter} onFilterChange={setFilter} />;
}

function operatorQueue() {
  return (
    <>
      <nav aria-label="Pendientes">
        <ShellPendingQueue
          allowedPermissions={new Set(["encounters.results.approve"])}
          selection={{ kind: "organization", organizationId: ORG }}
        />
      </nav>
      <OrganizationRecentActivity organizationId={ORG} />
    </>
  );
}

function PendingAction() {
  const pending = usePlayerPendingAction();
  return pending ? <PlayerPendingAction pending={pending} /> : null;
}

describe("activity screens", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    listMine.mockReset();
  });

  it("keeps competition priorities separate from history and links to each selected case", async () => {
    const user = userEvent.setup();
    const second = entry({
      id: "second",
      resourceId: "enc-2",
      subject: { ...dispute.subject, encounterLabel: "Norte vs Sur" },
    });
    const unrelated = entry({
      id: "other",
      competitionId: "cmp-b",
      subject: { ...dispute.subject, encounterLabel: "Otros vs Visitantes" },
    });
    const closed = { ...resolvedDispute, id: "closed", resourceId: "enc-3" };
    listForOrganization.mockImplementation(async (_, q) =>
      q?.requiresAction
        ? page([dispute, second, unrelated])
        : page([closed, publication, dispute, unrelated]),
    );
    renderWith(<CompetitionFeed />);
    const tasks = within(await screen.findByRole("region", { name: "Pendientes" }));
    expect(screen.queryByText(/Otros vs Visitantes/)).toBeNull();
    expect(tasks.getByRole("link", { name: "Ver disputa" }).getAttribute("href")).toBe(
      "/orgs/org-a/competitions/cmp-a/disputes?focus=enc-1",
    );
    await user.click(tasks.getByRole("button", { name: /Norte vs Sur/ }));
    expect(tasks.getByRole("link", { name: "Ver disputa" }).getAttribute("href")).toBe(
      "/orgs/org-a/competitions/cmp-a/disputes?focus=enc-2",
    );
    const timeline = within(screen.getByRole("list", { name: "Actividad" }));
    expect(timeline.queryByText("Resolver disputa")).toBeNull();
    await user.click(timeline.getByRole("button", { name: /Disputa resuelta/ }));
    expect(
      timeline.getByRole("link", { name: /Ver enfrentamiento/ }).getAttribute("href"),
    ).toContain("/orgs/org-a/competitions/cmp-a/encounters/enc-3");
    await user.click(screen.getByRole("button", { name: "Más recientes primero" }));
    expect(timeline.getAllByRole("button")[0]?.textContent).toContain("Competición publicada");
    await user.click(screen.getByRole("tab", { name: "Inscripciones" }));
    expect(screen.queryByRole("region", { name: "Pendientes" })).toBeNull();
    expect(screen.getByText("Competición publicada")).toBeTruthy();
    await user.click(screen.getByRole("tab", { name: /Pendientes/ }));
    expect(screen.queryByText("Competición publicada")).toBeNull();
    expect(screen.getByRole("region", { name: "Pendientes" })).toBeTruthy();
  });

  it("keeps pending registrations from loaded history visible beyond the first page of tasks", async () => {
    const registration = entry({
      id: "application",
      kind: "competition_entry",
      resourceType: "competition",
      resourceId: "cmp-a",
      subject: { ...dispute.subject, encounterLabel: null, teamName: "Atlas" },
    });
    listForOrganization.mockImplementation(async (_, q) =>
      q?.requiresAction ? page([dispute], "next") : page([dispute, registration]),
    );
    renderWith(<CompetitionFeed />);
    await userEvent.click(await screen.findByRole("tab", { name: "Inscripciones" }));
    expect(await screen.findByText("Atlas")).toBeTruthy();
  });

  it("shows history without a priority panel and lets operators reset an empty filter", async () => {
    const user = userEvent.setup();
    listForOrganization.mockImplementation(async (_, q) =>
      q?.requiresAction ? page([]) : page([publication]),
    );
    renderWith(<CompetitionFeed />);
    await screen.findByText("Competición publicada");
    expect(screen.queryByRole("region", { name: "Pendientes" })).toBeNull();
    await user.click(screen.getByRole("tab", { name: "Partidos" }));
    expect(screen.getByText("Sin actividad con este filtro")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Ver toda la actividad" }));
    expect(screen.getByText("Competición publicada")).toBeTruthy();
  });

  it("shows authorized history while pending actions are still loading", async () => {
    listForOrganization.mockImplementation(async (_, q) =>
      q?.requiresAction ? new Promise<never>(() => undefined) : page([publication]),
    );
    renderWith(<CompetitionFeed />);
    expect(await screen.findByText("Competición publicada")).toBeTruthy();
    expect(screen.getByText("Cargando actividad")).toBeTruthy();
  });

  it("shows pending actions while history is still loading", async () => {
    listForOrganization.mockImplementation(async (_, q) =>
      q?.requiresAction ? page([dispute]) : new Promise<never>(() => undefined),
    );
    renderWith(<CompetitionFeed />);
    expect(await screen.findByRole("region", { name: "Pendientes" })).toBeTruthy();
    expect(screen.getByText("Cargando actividad")).toBeTruthy();
  });

  it("waits for competition permission without reading either feed and offers a way back on denial", () => {
    const { rerender } = renderWith(<CompetitionFeed access="pending" />);
    expect(screen.getByText("Cargando actividad")).toBeTruthy();
    rerender(
      <I18nProvider initialLocale="es">
        <QueryTestProvider client={createTestQueryClient()}>
          <CompetitionFeed access="forbidden" />
        </QueryTestProvider>
      </I18nProvider>,
    );
    expect(listForOrganization).not.toHaveBeenCalled();
    expect(screen.getByText("No puedes ver esta actividad")).toBeTruthy();
    expect(screen.getByRole("link").getAttribute("href")).toBe("/orgs/org-a/competitions/cmp-a");
  });

  it("hides the entire competition feed if pending access is revoked", async () => {
    listForOrganization.mockImplementation(async (_, q) => {
      if (q?.requiresAction) throw apiError(403, "forbidden");
      return page([publication]);
    });
    renderWith(<CompetitionFeed />);
    await screen.findByText("No puedes ver esta actividad");
    expect(screen.queryByText("Competición publicada")).toBeNull();
  });

  it("puts the open dispute in Pendientes and both facts in Actividad reciente, newest first", async () => {
    listForOrganization.mockImplementation(async (_organizationId, query) =>
      query?.requiresAction ? page([dispute]) : page([publication, dispute]),
    );
    const { client } = renderWith(operatorQueue());

    const pending = screen.getByRole("navigation", { name: "Pendientes" });
    expect(await within(pending).findByText("Resolver disputa")).toBeTruthy();
    expect(within(pending).queryByText("Competición publicada")).toBeNull();
    expect(listForOrganization).toHaveBeenCalledWith(ORG, {
      status: "open",
      requiresAction: true,
      limit: 50,
    });
    expect(listForOrganization).toHaveBeenCalledWith(ORG, { limit: 10 });

    const recent = await screen.findByRole("list", { name: "Actividad reciente" });
    const titles = within(recent)
      .getAllByRole("listitem")
      .map((item) => item.querySelector("span span")?.textContent);
    expect(titles).toEqual(["Competición publicada", "Resolver disputa"]);
    expect(within(recent).getByText("Resolver disputa").closest("a")?.getAttribute("href")).toBe(
      "/orgs/org-a/competitions/cmp-a/disputes",
    );

    listForOrganization.mockImplementation(async (_organizationId, query) =>
      query?.requiresAction ? page([]) : page([resolvedDispute, publication]),
    );
    await client.invalidateQueries();
    expect(await within(pending).findByText("Nada por ahora")).toBeTruthy();
    expect(await within(recent).findByText("Disputa resuelta")).toBeTruthy();
  });

  it("lists a schedule change, an entry and the organizer's decision, and queues what awaits the organizer", async () => {
    const reschedule = entry({
      id: "reschedule",
      kind: "schedule_change",
      openedAt: "2026-10-07T09:00:00.000Z",
      lastEventAt: "2026-10-07T09:00:00.000Z",
    });
    const application = entry({
      id: "application",
      kind: "competition_entry",
      resourceType: "competition",
      resourceId: "cmp-a",
      subject: {
        competitionName: "Liga A",
        encounterLabel: null,
        teamName: "Cuervos",
        outcome: null,
      },
      openedAt: "2026-10-07T10:00:00.000Z",
      lastEventAt: "2026-10-07T10:00:00.000Z",
    });
    const decision = entry({
      id: "decision",
      kind: "organizer_decision",
      status: "closed",
      requiresAction: false,
      resourceType: "competition",
      resourceId: "cmp-a",
      subject: {
        competitionName: "Liga A",
        encounterLabel: null,
        teamName: "Halcones",
        outcome: "entry_rejected",
      },
      openedAt: "2026-10-07T11:00:00.000Z",
      closedAt: "2026-10-07T11:00:00.000Z",
      lastEventAt: "2026-10-07T11:00:00.000Z",
    });
    listForOrganization.mockImplementation(async (_organizationId, query) =>
      query?.requiresAction
        ? page([application, reschedule])
        : page([decision, application, reschedule]),
    );
    renderWith(operatorQueue());

    const pending = screen.getByRole("navigation", { name: "Pendientes" });
    expect(await within(pending).findByText("Revisar inscripción")).toBeTruthy();
    expect(within(pending).getByText("Decidir reprogramación")).toBeTruthy();
    expect(within(pending).queryByText("Inscripción rechazada")).toBeNull();

    const recent = await screen.findByRole("list", { name: "Actividad reciente" });
    const titles = within(recent)
      .getAllByRole("listitem")
      .map((item) => item.querySelector("span span")?.textContent);
    expect(titles).toEqual([
      "Inscripción rechazada",
      "Revisar inscripción",
      "Decidir reprogramación",
    ]);
    expect(
      within(recent).getByText("Inscripción rechazada").closest("a")?.getAttribute("href"),
    ).toBe("/orgs/org-a/competitions/cmp-a/teams");
    expect(
      within(recent).getByText("Decidir reprogramación").closest("a")?.getAttribute("href"),
    ).toBe("/orgs/org-a/competitions/cmp-a/encounters");
  });

  it("shows at most ten rows with a link to the full feed, and no link when empty", async () => {
    listForOrganization.mockResolvedValue(page(many(12, "row"), "cursor"));
    renderWith(<OrganizationRecentActivity organizationId={ORG} />);
    const recent = await screen.findByRole("list", { name: "Actividad reciente" });
    expect(within(recent).getAllByRole("listitem")).toHaveLength(4);
    await userEvent.click(screen.getByRole("button", { name: "Mostrar 6 más" }));
    expect(within(recent).getAllByRole("listitem")).toHaveLength(10);
    await userEvent.click(screen.getByRole("button", { name: "Mostrar menos" }));
    expect(within(recent).getAllByRole("listitem")).toHaveLength(4);
    expect(screen.getByRole("link", { name: "Ver toda la actividad" }).getAttribute("href")).toBe(
      "/orgs/org-a/activity",
    );

    cleanup();
    listForOrganization.mockResolvedValue(page([]));
    renderWith(<OrganizationRecentActivity organizationId={ORG} />);
    expect(await screen.findByText(/Sin novedades/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Ver toda la actividad" })).toBeNull();
  });

  it("shows the player's own recent activity with a capped list and personal full-feed link", async () => {
    listForOrganization.mockResolvedValue(page([]));
    listMine.mockResolvedValue(
      page(
        many(12, "personal").map((row) => ({ ...row, audience: "team" })),
        "next",
      ),
    );
    renderWith(<PlayerRecentActivity />);
    const recent = await screen.findByRole("list", { name: "Actividad reciente" });
    expect(within(recent).getAllByRole("listitem")).toHaveLength(10);
    expect(within(recent).getByText("Match personal-0 · Liga A")).toBeTruthy();
    expect(within(recent).queryByText("Match personal-10 · Liga A")).toBeNull();
    expect(screen.getByRole("link", { name: "Ver toda la actividad" }).getAttribute("href")).toBe(
      "/player/activity",
    );
  });

  it("pages the full feed with «Cargar más» until the last page", async () => {
    const first = many(25, "first").map((row) => ({ ...row, status: "closed" as const }));
    const second = many(5, "second").map((row) => ({ ...row, status: "closed" as const }));
    listForOrganization.mockImplementation(async (_organizationId, query) =>
      query?.cursor === "next" ? page(second) : page(first, "next"),
    );
    renderWith(<OrganizationActivityPage organizationId={ORG} />);

    const feed = await screen.findByRole("list", { name: "Actividad" });
    expect(within(feed).getAllByRole("listitem")).toHaveLength(25);
    await userEvent.click(screen.getByRole("button", { name: "Cargar más" }));
    await waitFor(() => expect(within(feed).getAllByRole("listitem")).toHaveLength(30));
    expect(screen.queryByRole("button", { name: "Cargar más" })).toBeNull();
    expect(listForOrganization).toHaveBeenLastCalledWith(ORG, { limit: 25, cursor: "next" });
  });

  it("pages the player's full feed and keeps its copy personal", async () => {
    listMine.mockImplementation(async (query) =>
      query?.cursor === "personal-next"
        ? page([
            entry({
              id: "last-personal",
              audience: "team",
              subject: { ...dispute.subject, encounterLabel: "Personal final match" },
            }),
          ])
        : page(
            many(25, "personal-page").map((row) => ({ ...row, audience: "team" })),
            "personal-next",
          ),
    );
    renderWith(<PlayerFeed />);
    const feed = await screen.findByRole("list", { name: "Actividad" });
    expect(within(feed).getAllByRole("listitem")).toHaveLength(25);
    expect(screen.getByRole("heading", { name: "Actividad" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Todas" })).toHaveAttribute("aria-selected", "true");
    await userEvent.click(screen.getByRole("button", { name: "Cargar más" }));
    expect(await within(feed).findByText("Personal final match · Liga A")).toBeTruthy();
    expect(within(feed).getAllByRole("listitem")).toHaveLength(26);
    expect(screen.queryByRole("button", { name: "Cargar más" })).toBeNull();
  });

  it("hides empty recent activity on Home but keeps guidance in the full feed", async () => {
    listMine.mockResolvedValue(page([]));
    renderWith(<PlayerRecentActivity />);
    await waitFor(() => expect(screen.queryByText("Actividad reciente")).toBeNull());
    expect(
      screen.queryByText(
        "Aquí verás tus invitaciones y la actividad de los equipos que representas.",
      ),
    ).toBeNull();
    expect(screen.queryByRole("link", { name: "Ver toda la actividad" })).toBeNull();
    cleanup();
    renderWith(<PlayerFeed />);
    expect(await screen.findByText("Sin actividad todavía")).toBeTruthy();
    expect(
      screen.getByText(
        "Aquí verás tus invitaciones y la actividad de los equipos que representas.",
      ),
    ).toBeTruthy();
  });

  it("groups personal events by local date and only expands one destination at a time", async () => {
    const now = new Date(2026, 9, 7, 12);
    const selection = entry({
      id: "select",
      kind: "selection_confirmation",
      audience: "team",
      lastEventAt: now.toISOString(),
      expiresAt: new Date(2026, 9, 7, 18, 30).toISOString(),
    });
    const invitation = entry({
      id: "invite",
      kind: "roster_invitation",
      resourceType: "roster_invitation",
      audience: "actor",
      lastEventAt: new Date(2026, 9, 6, 22).toISOString(),
      expiresAt: new Date(2026, 9, 8, 9).toISOString(),
    });
    const expired = { ...invitation, id: "expired", expiresAt: now.toISOString() };
    renderWith(
      <PlayerActivityPageView
        now={now}
        player={{ filter: "all", onFilterChange: vi.fn() }}
        state={{
          status: "success",
          activities: [selection, invitation, expired],
          hasMore: false,
          loadingMore: false,
          loadMore: vi.fn(),
        }}
      />,
    );
    expect(screen.getByRole("heading", { name: "Hoy" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Ayer" })).toBeTruthy();
    expect(screen.getAllByText("Pendiente")).toHaveLength(2);
    expect(screen.getByRole("button", { name: /Invitación vencida/ })).toBeTruthy();
    const first = screen.getByRole("button", { name: /Confirmar selección.*Vence hoy, 18:30/ });
    const second = screen.getByRole("button", {
      name: /Invitación de equipo.*Vence mañana, 09:00/,
    });
    first.focus();
    await userEvent.keyboard("{Enter}");
    expect(first).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: "Revisar selección" })).toBeTruthy();
    await userEvent.click(second);
    expect(first).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("link", { name: "Revisar selección" })).toBeNull();
    expect(screen.getByRole("link", { name: "Ver invitación" })).toHaveAttribute(
      "href",
      "/invitations",
    );
    await userEvent.click(second);
    expect(second).toHaveAttribute("aria-expanded", "false");
  });

  it("retires a pending action when its deadline passes while the page stays open", async () => {
    const client = createTestQueryClient();
    const invitation = entry({
      id: "expiring",
      audience: "actor",
      kind: "roster_invitation",
      resourceType: "roster_invitation",
      expiresAt: "2026-10-07T12:01:00Z",
    });
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-10-07T12:00:00Z"));
      const result = page([invitation]);
      listMine.mockResolvedValue(result);
      client.setQueryData(queryKeys.activities.mineFeed({ status: "open", requiresAction: true }), {
        pages: [result],
        pageParams: [undefined],
      });
      renderWith(<PlayerActivityPage filter="pending" onFilterChange={vi.fn()} />, client);
      expect(screen.getByText("Invitación de equipo")).toBeTruthy();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
      });
      expect(screen.queryByText("Invitación de equipo")).toBeNull();
      expect(screen.getByText("Sin actividad con este filtro")).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("warms pending activity on intent without replacing the selected feed or fetching twice", async () => {
    const request = entry({ id: "answer", audience: "team", kind: "schedule_change" });
    listMine.mockImplementation(async (query) =>
      query?.requiresAction ? page([request]) : page([{ ...publication, audience: "team" }]),
    );
    const client = createTestQueryClient();
    client.setDefaultOptions({ queries: { staleTime: 30_000 } });
    renderWith(<PlayerFeed />, client);
    await screen.findByText("Competición publicada");
    const pending = screen.getByRole("tab", { name: "Pendientes" });
    expect(listMine).toHaveBeenCalledTimes(1);
    await userEvent.hover(pending);
    expect(listMine).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Competición publicada")).toBeTruthy();
    expect(screen.queryByText("Propuesta de cambio de horario")).toBeNull();
    await userEvent.click(pending);
    await screen.findByRole("button", { name: /Propuesta de cambio de horario/ });
    expect(screen.queryByText("Competición publicada")).toBeNull();
    expect(listMine).toHaveBeenCalledTimes(2);
  });

  it("filters pending on the server on every page and keeps the all feed separate", async () => {
    const request = entry({ id: "answer", audience: "team", kind: "schedule_change" });
    listMine.mockImplementation(async (query) =>
      query?.requiresAction
        ? query.cursor
          ? page([])
          : page([request], "more")
        : page([{ ...publication, audience: "team" }]),
    );
    renderWith(<PlayerFeed />);
    await screen.findByText("Competición publicada");
    await userEvent.click(screen.getByRole("tab", { name: "Pendientes" }));
    await userEvent.click(
      await screen.findByRole("button", { name: /Propuesta de cambio de horario/ }),
    );
    const link = screen.getByRole("link", { name: "Revisar propuesta" });
    expect(link).toHaveAttribute(
      "href",
      "/orgs/org-a/competitions/cmp-a/encounters/enc-1?from=player-matches",
    );
    expect(screen.queryByText("Competición publicada")).toBeNull();
    const filters = { limit: 25, status: "open", requiresAction: true };
    expect(listMine).toHaveBeenCalledWith({ ...filters, cursor: undefined });
    await userEvent.click(screen.getByRole("button", { name: "Cargar más" }));
    await waitFor(() => expect(listMine).toHaveBeenCalledWith({ ...filters, cursor: "more" }));
    await userEvent.click(screen.getByRole("tab", { name: "Todas" }));
    expect(await screen.findByText("Competición publicada")).toBeTruthy();
  });

  it("leaves category pagination available until a matching row or the end", async () => {
    const invitation = entry({
      id: "inv",
      audience: "actor",
      kind: "entry_invitation",
      resourceType: "entry_invitation",
      resourceId: "inv-2",
    });
    listMine.mockImplementation(async (query) =>
      query?.cursor ? page([invitation]) : page([publication], "next"),
    );
    renderWith(<PlayerFeed />);
    await screen.findByText("Competición publicada");
    await userEvent.click(screen.getByRole("tab", { name: "Invitaciones" }));
    expect(screen.queryByText("Competición publicada")).toBeNull();
    expect(screen.queryByText("Ver toda la actividad")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Cargar más" }));
    await userEvent.click(
      await screen.findByRole("button", { name: /Invitación a una competición/ }),
    );
    expect(screen.getByRole("link", { name: "Ver invitación" })).toHaveAttribute(
      "href",
      "/entry-invitations/inv-2",
    );
    await userEvent.click(screen.getByRole("tab", { name: "Partidos" }));
    await userEvent.click(screen.getByRole("button", { name: "Ver toda la actividad" }));
    expect(screen.getByRole("tab", { name: "Todas" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Competición publicada")).toBeTruthy();
  });

  it("keeps loaded activity on a page failure and retries that cursor", async () => {
    listMine
      .mockResolvedValueOnce(page([publication], "more"))
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(page([dispute]));
    renderWith(<PlayerFeed />);
    await userEvent.click(await screen.findByRole("button", { name: "Cargar más" }));
    await screen.findByRole("alert");
    expect(screen.getByText("Competición publicada")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Resolver disputa")).toBeTruthy();
    expect(listMine).toHaveBeenLastCalledWith({ limit: 25, cursor: "more" });
  });

  it("keeps the last read time with a failed refresh and retries without duplicating the alert", async () => {
    listMine
      .mockResolvedValueOnce(page([publication]))
      .mockRejectedValueOnce(new Error("unavailable"))
      .mockResolvedValueOnce(page([dispute]));
    const { client } = renderWith(<PlayerFeed />);
    await screen.findByText("Competición publicada");
    await client.invalidateQueries();
    expect(await screen.findByRole("alert")).toHaveTextContent("Consultado");
    expect(screen.getByText("Competición publicada")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Resolver disputa")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("drops previously visible activity when access is revoked", async () => {
    listMine
      .mockResolvedValueOnce(page([publication]))
      .mockRejectedValueOnce(apiError(403, "authorization.forbidden"));
    const { client } = renderWith(<PlayerFeed />);
    await screen.findByText("Competición publicada");
    await client.invalidateQueries();
    await screen.findByText("No puedes ver esta actividad");
    expect(screen.queryByText("Competición publicada")).toBeNull();
    expect(screen.getByRole("link", { name: "Volver al inicio" })).toHaveAttribute(
      "href",
      "/player",
    );
  });

  it("retries a failed personal activity read and shows the recovered row", async () => {
    listMine.mockRejectedValueOnce(new Error("unavailable")).mockResolvedValue(
      page([
        entry({
          id: "recovered-personal",
          audience: "team",
          subject: { ...dispute.subject, encounterLabel: "Recovered match" },
        }),
      ]),
    );
    renderWith(<PlayerFeed />);
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo cargar la actividad.");
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Recovered match · Liga A")).toBeTruthy();
  });

  it("tells a member without access that the feed is not theirs", async () => {
    listForOrganization.mockRejectedValue(apiError(403, "authorization.forbidden"));
    renderWith(<OrganizationActivityPage organizationId={ORG} />);
    expect(await screen.findByText("No puedes ver esta actividad")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Volver a la organización" }).getAttribute("href"),
    ).toBe(`/orgs/${ORG}`);
  });

  it("scopes every activity page, pending query and cache entry to its competition", async () => {
    function Feed({ competitionId, pending }: { competitionId: string; pending: boolean }) {
      const query = useActivityFeedQuery(
        { kind: "organization", organizationId: ORG, competitionId },
        pending,
      );
      return (
        <button
          type="button"
          disabled={!query.hasNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {competitionId}
        </button>
      );
    }
    listForOrganization.mockImplementation(async (_, query) =>
      page([], query?.cursor ? null : "next"),
    );
    renderWith(
      <>
        <Feed competitionId="cmp-a" pending={false} />
        <Feed competitionId="cmp-b" pending={false} />
        <Feed competitionId="cmp-a" pending />
      </>,
    );
    await waitFor(() =>
      expect(listForOrganization).toHaveBeenCalledWith(ORG, {
        competitionId: "cmp-b",
        limit: 25,
        cursor: undefined,
      }),
    );
    const [all, pending] = screen.getAllByRole("button", { name: "cmp-a" });
    await userEvent.click(all!);
    await userEvent.click(pending!);
    for (const cursor of [undefined, "next"]) {
      const filters = { competitionId: "cmp-a", limit: 25, cursor };
      expect(listForOrganization).toHaveBeenCalledWith(ORG, filters);
      expect(listForOrganization).toHaveBeenCalledWith(ORG, {
        ...filters,
        status: "open",
        requiresAction: true,
      });
    }
  });

  it("keeps priorities out of history and groups loaded events by competition ID, including unassigned rows", async () => {
    const other = {
      ...publication,
      id: "other",
      competitionId: "cmp-b",
      kind: "official_result" as const,
      resourceType: "encounter" as const,
    };
    const standalone = {
      ...publication,
      id: "unassigned",
      competitionId: null,
      subject: { ...publication.subject, competitionName: null },
    };
    listForOrganization.mockImplementation(async (_, query) =>
      page(query?.requiresAction ? [dispute] : [dispute, publication, other, standalone]),
    );
    renderWith(<OrganizationActivityPage organizationId={ORG} />);
    const user = userEvent.setup();
    expect(await screen.findByRole("link", { name: "Ver disputa" })).toBeTruthy();
    expect(screen.getAllByText("Resolver disputa")).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Por competición" }));
    const groups = screen.getAllByRole("button", { name: /^Liga A/ });
    expect(groups).toHaveLength(2);
    expect(screen.getByRole("button", { name: /Sin competición/ })).toBeTruthy();
    await user.click(groups[1]!);
    expect(groups[0]).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Competición publicada")).toBeNull();
    await user.click(screen.getByRole("button", { name: /Resultado oficial/ }));
    expect(screen.getByRole("link", { name: "Ver enfrentamiento" }).getAttribute("href")).toContain(
      "/cmp-b/encounters/",
    );
    await user.click(screen.getByRole("button", { name: "Ver pendientes" }));
    expect(screen.getByRole("button", { name: "Por competición" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getAllByText("Resolver disputa")).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Cronología" }));
    expect(screen.getByRole("button", { name: "Cronología" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("scopes both requests to the selected competition and excludes unrelated events", async () => {
    listForOrganization.mockResolvedValue(
      page([
        dispute,
        publication,
        { ...publication, id: "wrong", competitionId: "cmp-b", kind: "official_result" },
      ]),
    );
    renderWith(<OrganizationActivityPage organizationId={ORG} search={{ competition: "cmp-a" }} />);
    expect(await screen.findByText("Competición publicada")).toBeTruthy();
    expect(screen.queryByText("Resultado oficial")).toBeNull();
    expect(listForOrganization).toHaveBeenCalledWith(ORG, {
      limit: 25,
      competitionId: "cmp-a",
      cursor: undefined,
    });
    expect(listForOrganization).toHaveBeenCalledWith(ORG, {
      limit: 25,
      competitionId: "cmp-a",
      cursor: undefined,
      status: "open",
      requiresAction: true,
    });
  });

  it("filters Pendientes on the server before pagination and keeps Cargar más on categories", async () => {
    const entryRow = entry({
      id: "entry-pending",
      kind: "competition_entry",
      resourceType: "competition",
      resourceId: "cmp-a",
      subject: {
        competitionName: "Liga A",
        encounterLabel: null,
        teamName: "Cuervos",
        outcome: null,
      },
    });
    listForOrganization.mockImplementation(async (_organizationId, query) => {
      if (query?.requiresAction) {
        return query.cursor === "pending-page-2"
          ? page([entryRow])
          : page([dispute], "pending-page-2");
      }
      return query?.cursor === "all-page-2" ? page([entryRow]) : page([publication], "all-page-2");
    });
    renderWith(<OrganizationActivityPage organizationId={ORG} />);

    expect(await screen.findByText("Competición publicada")).toBeTruthy();
    await userEvent.click(screen.getByRole("tab", { name: /^Pendientes/ }));
    expect(await screen.findByText("Resolver disputa")).toBeTruthy();
    expect(screen.queryByText("Competición publicada")).toBeNull();
    expect(listForOrganization).toHaveBeenCalledWith(ORG, {
      limit: 25,
      cursor: undefined,
      status: "open",
      requiresAction: true,
    });

    await userEvent.click(screen.getByRole("button", { name: "Cargar más" }));
    expect(await screen.findByText("Revisar inscripción")).toBeTruthy();
    expect(listForOrganization).toHaveBeenCalledWith(ORG, {
      limit: 25,
      cursor: "pending-page-2",
      status: "open",
      requiresAction: true,
    });

    // Switching to a category tab keeps «Cargar más» visible while more pages exist.
    await userEvent.click(screen.getByRole("tab", { name: "Inscripciones" }));
    expect(screen.getByText("Competición publicada")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Cargar más" }));
    expect(await screen.findByText("Revisar inscripción")).toBeTruthy();
    expect(listForOrganization).toHaveBeenLastCalledWith(ORG, {
      limit: 25,
      cursor: "all-page-2",
    });
  });

  it("retries an organization feed failure with RetryAlert", async () => {
    listForOrganization
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(page([dispute]));
    renderWith(<OrganizationActivityPage organizationId={ORG} />);

    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo cargar la actividad.");
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Resolver disputa")).toBeTruthy();
  });

  it("asks the server for the active space so the limit never hides its rows", async () => {
    listForOrganization.mockResolvedValue(page([dispute]));
    listMine.mockResolvedValue(page([]));
    renderWith(
      <>
        <ShellPendingQueue
          allowedPermissions={new Set(["encounters.results.approve"])}
          selection={{ kind: "competition", competitionId: "cmp-a", organizationId: ORG }}
        />
        <ShellPendingQueue
          allowedPermissions={new Set()}
          selection={{ kind: "organization", organizationId: "org-b" }}
        />
      </>,
    );
    expect(await screen.findByText("Resolver disputa")).toBeTruthy();
    expect(listForOrganization).toHaveBeenCalledWith(ORG, {
      status: "open",
      requiresAction: true,
      limit: 50,
      competitionId: "cmp-a",
    });
    expect(listMine).toHaveBeenCalledWith({
      status: "open",
      requiresAction: true,
      limit: 50,
      competitionId: undefined,
      organizationId: "org-b",
    });
  });

  it("shares the shell pending read and prioritizes one unexpired match over invitations", async () => {
    const request = entry({ id: "next", audience: "team", kind: "schedule_change" });
    listMine.mockResolvedValue(
      page([
        entry({
          id: "invite",
          audience: "actor",
          kind: "roster_invitation",
          resourceType: "roster_invitation",
        }),
        {
          ...request,
          id: "expired",
          kind: "selection_confirmation",
          expiresAt: "2000-01-01T00:00:00Z",
        },
        {
          ...request,
          id: "another",
          kind: "selection_confirmation",
          expiresAt: "2099-05-02T00:00:00Z",
        },
        { ...request, expiresAt: "2099-05-01T00:00:00Z" },
      ]),
    );
    renderWith(
      <>
        <ShellPendingQueue allowedPermissions={new Set()} selection={{ kind: "personal" }} />
        <section aria-label="Home">
          <PendingAction />
        </section>
      </>,
    );
    const home = within(screen.getByRole("region", { name: "Home" }));
    expect(await home.findByRole("link", { name: /Responder reprogramación/ })).toHaveAttribute(
      "href",
      "/orgs/org-a/competitions/cmp-a/encounters/enc-1?from=player-matches",
    );
    expect(home.getByRole("link", { name: "Ver pendientes" })).toHaveAttribute(
      "href",
      "/player/activity?filter=pending",
    );
    expect(home.getAllByRole("link")).toHaveLength(2);
    expect(screen.getByText("4")).toBeVisible();
    expect(listMine).toHaveBeenCalledTimes(1);
  });

  it("lists the invitee's own invitation in the personal space", async () => {
    const onNavigate = vi.fn();
    listMine.mockResolvedValue(
      page(
        [
          entry({
            id: "invitation",
            audience: "actor",
            kind: "roster_invitation",
            resourceType: "roster_invitation",
            resourceId: "inv-1",
            subject: {
              competitionName: "Liga A",
              encounterLabel: null,
              teamName: "Cuervos",
              outcome: null,
            },
          }),
        ],
        "another-page",
      ),
    );
    renderWith(
      <>
        <PendingAction />
        <ShellPendingQueue
          onNavigate={onNavigate}
          allowedPermissions={new Set()}
          selection={{ kind: "personal" }}
        />
      </>,
    );
    const link = (await screen.findByText("Responder invitación")).closest("a");
    expect(link?.getAttribute("href")).toBe("/invitations");
    expect(screen.queryByText("Ver pendientes")).toBeNull();
    expect(screen.getByText("Cuervos · Liga A")).toBeTruthy();
    expect(listForOrganization).not.toHaveBeenCalled();
    expect(screen.getByText("1+")).toBeVisible();
    await userEvent.click(screen.getByRole("link", { name: /Responder invitación/ }));
    expect(onNavigate).toHaveBeenCalledOnce();
  });
});

describe("email unsubscribe page", () => {
  afterEach(cleanup);

  it("lets the visitor check which emails are affected before confirming once", async () => {
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const unsubscribe = vi.fn(async () => {
      await pending;
      return { nonCriticalEmail: false as const };
    });
    renderWith(<EmailUnsubscribePage token="tok-1" unsubscribe={unsubscribe} />);

    expect(screen.getByRole("link", { name: "Salir sin cambios" })).toHaveAttribute("href", "/");
    await userEvent.click(screen.getByText("¿Qué correos incluye?"));
    expect(screen.getByText(/recordatorios de partidos/)).toBeVisible();
    expect(screen.getByText(/decisiones del organizador y sanciones/)).toBeVisible();
    expect(unsubscribe).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Desactivar avisos" }));
    expect(await screen.findByRole("button", { name: "Guardando…" })).toBeDisabled();
    expect(unsubscribe).toHaveBeenCalledOnce();
    expect(unsubscribe).toHaveBeenCalledWith("tok-1");
    finish();
    expect(await screen.findByRole("status")).toHaveTextContent("Cuenta → Preferencias");
    expect(screen.getByRole("link", { name: "Ir a Futrob" })).toHaveAttribute("href", "/");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it.each([400, 404])("explains an invalid link (%i) without offering a retry", async (status) => {
    const unknown = vi.fn(async () => {
      throw apiError(status, "notifications.unknown_unsubscribe_token");
    });
    renderWith(<EmailUnsubscribePage token="forged" unsubscribe={unknown} />);
    await userEvent.click(screen.getByRole("button", { name: "Desactivar avisos" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("no es válido");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("offers a way out when the link has no token", () => {
    renderWith(<EmailUnsubscribePage token={null} />);
    expect(screen.getByRole("alert")).toHaveTextContent("no es válido");
    expect(screen.getByRole("link", { name: "Ir a Futrob" })).toHaveAttribute("href", "/");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("offers a manual retry when offline without queuing a later unsubscribe", async () => {
    const unsubscribe = vi
      .fn(async () => ({ nonCriticalEmail: false as const }))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"));
    renderWith(<EmailUnsubscribePage token="tok-1" unsubscribe={unsubscribe} />);
    const wasOnline = onlineManager.isOnline();
    onlineManager.setOnline(false);
    try {
      await userEvent.click(screen.getByRole("button", { name: "Desactivar avisos" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Vuelve a intentarlo");
    } finally {
      onlineManager.setOnline(wasOnline);
    }
    expect(unsubscribe).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Avisos informativos desactivados");
    expect(unsubscribe).toHaveBeenCalledTimes(2);
  });
});
