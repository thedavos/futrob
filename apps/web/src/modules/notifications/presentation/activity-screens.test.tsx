// @vitest-environment jsdom

import type { ComponentType, ReactNode } from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { ActivityEntryDto, ListActivitiesResponse } from "@futrob/api-contracts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  createTestQueryClient,
  QueryTestProvider,
} from "@/shared/presentation/query/query-test-utils.tsx";
import { FutrobApiError } from "@futrob/sdk";
import type { ActivityListQuery } from "./activity-browser-client.ts";

const apiError = (status: number, code: string) =>
  new FutrobApiError({ status, body: { code, messageKey: `errors.${code}` } });
import { EmailUnsubscribePage } from "./email-unsubscribe-page.tsx";
import { OrganizationActivityPage, PlayerActivityPage } from "./organization-activity-page.tsx";
import {
  OrganizationRecentActivity,
  PlayerRecentActivity,
} from "./organization-recent-activity.tsx";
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
    children,
    ...props
  }: {
    to: string;
    params?: Readonly<Record<string, string>>;
    children?: ReactNode;
  }) => (
    <a href={href(to, params)} {...props}>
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

describe("activity screens", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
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
    expect(within(recent).getAllByRole("listitem")).toHaveLength(10);
    expect(screen.getByRole("link", { name: "Ver toda la actividad" }).getAttribute("href")).toBe(
      "/orgs/org-a/activity",
    );

    cleanup();
    listForOrganization.mockResolvedValue(page([]));
    renderWith(<OrganizationRecentActivity organizationId={ORG} />);
    expect(await screen.findByText(/Todavía no hay actividad/)).toBeTruthy();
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
    const first = many(25, "first");
    const second = many(5, "second");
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
    renderWith(<PlayerActivityPage />);
    const feed = await screen.findByRole("list", { name: "Actividad" });
    expect(within(feed).getAllByRole("listitem")).toHaveLength(25);
    expect(
      screen.getByText("Tus invitaciones y la actividad de tus equipos, lo más reciente primero."),
    ).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Cargar más" }));
    expect(await within(feed).findByText("Personal final match · Liga A")).toBeTruthy();
    expect(within(feed).getAllByRole("listitem")).toHaveLength(26);
    expect(screen.queryByRole("button", { name: "Cargar más" })).toBeNull();
  });

  it("gives an empty player feed personal guidance and no full-feed CTA", async () => {
    listMine.mockResolvedValue(page([]));
    renderWith(<PlayerRecentActivity />);
    expect(
      await screen.findByText(
        "Aquí verás tus invitaciones y la actividad de los equipos que representas.",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Ver toda la actividad" })).toBeNull();
    cleanup();
    renderWith(<PlayerActivityPage />);
    expect(await screen.findByText("Sin actividad todavía")).toBeTruthy();
    expect(
      screen.getByText(
        "Aquí verás tus invitaciones y la actividad de los equipos que representas.",
      ),
    ).toBeTruthy();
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
    renderWith(<PlayerActivityPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo cargar la actividad.");
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Recovered match · Liga A")).toBeTruthy();
  });

  it("tells a member without access that the feed is not theirs", async () => {
    listForOrganization.mockRejectedValue(apiError(403, "authorization.forbidden"));
    renderWith(<OrganizationActivityPage organizationId={ORG} />);
    expect(await screen.findByText("No puedes ver esta actividad")).toBeTruthy();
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

  it("lists the invitee's own invitation in the personal space", async () => {
    listMine.mockResolvedValue(
      page([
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
      ]),
    );
    renderWith(
      <ShellPendingQueue allowedPermissions={new Set()} selection={{ kind: "personal" }} />,
    );
    const link = (await screen.findByText("Responder invitación")).closest("a");
    expect(link?.getAttribute("href")).toBe("/invitations");
    expect(screen.getByText("Cuervos · Liga A")).toBeTruthy();
    expect(listForOrganization).not.toHaveBeenCalled();
  });
});

describe("email unsubscribe page", () => {
  it("turns non-critical email off only after the person confirms", async () => {
    const unsubscribe = vi.fn(async () => ({ nonCriticalEmail: false as const }));
    renderWith(<EmailUnsubscribePage token="tok-1" unsubscribe={unsubscribe} />);

    expect(unsubscribe).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Dejar de recibirlos" }));

    expect((await screen.findByRole("status")).textContent).toContain("Configuración");
    expect(unsubscribe).toHaveBeenCalledWith("tok-1");
    expect(screen.getByText("Ir a Futrob").closest("a")?.getAttribute("href")).toBe("/");
  });

  it("explains an unknown or missing link, and keeps the button after a failure", async () => {
    const unknown = vi.fn(async () => {
      throw apiError(404, "notifications.unknown_unsubscribe_token");
    });
    renderWith(<EmailUnsubscribePage token="forged" unsubscribe={unknown} />);
    await userEvent.click(screen.getByRole("button", { name: "Dejar de recibirlos" }));
    expect((await screen.findByRole("alert")).textContent).toContain("no es válido");
    cleanup();

    renderWith(<EmailUnsubscribePage token={null} />);
    expect(screen.getByRole("alert").textContent).toContain("no es válido");
    cleanup();

    const offline = vi.fn(async () => {
      throw apiError(503, "api.unavailable");
    });
    renderWith(<EmailUnsubscribePage token="tok-1" unsubscribe={offline} />);
    await userEvent.click(screen.getByRole("button", { name: "Dejar de recibirlos" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Vuelve a intentarlo");
    expect(screen.getByRole("button", { name: "Dejar de recibirlos" })).toBeTruthy();
  });
});
