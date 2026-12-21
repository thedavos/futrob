// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type {
  MemberAccessGrantDto,
  CompetitionDto,
  OrganizationInvitationDto,
  OrganizationMemberDto,
} from "@futrob/api-contracts";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import { overviewCompetition } from "@/modules/competitions/presentation/overview/competition-overview.fixtures.ts";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { PresentationTestProvider } from "@/shared/presentation/presentation-test-provider.tsx";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import {
  createTestQueryClient,
  QueryTestProvider,
} from "@/shared/presentation/query/query-test-utils.tsx";
import { OrganizationInvitationsRedirect } from "./organization-invitations-redirect.tsx";
import { OrganizationMembersPage } from "./organization-members-page.tsx";

const ORG = "org-1";
const pending: OrganizationInvitationDto = {
  id: "invitation-sofia",
  role: "staff",
  email: "sofia@example.com",
  status: "pending",
  redeemPolicy: "single",
  maxRedemptions: 1,
  redeemedCount: 0,
  createdAt: "2026-10-10T12:00:00.000Z",
  expiresAt: "2026-10-24T12:00:00.000Z",
};

type InvitationsAnswer =
  | readonly OrganizationInvitationDto[]
  | { readonly invitations: readonly OrganizationInvitationDto[]; readonly nextCursor: string }
  | Response;

type RecordedRequest = {
  readonly method: string;
  readonly path: string;
  readonly search: string;
  readonly body: unknown;
};

/** Answers the web BFF the page talks to and records every request it makes. */
function stubBff({
  allowed,
  invitations = () => [pending],
  revoke = () => new Response(null, { status: 204 }),
  members = [],
  competitions = [],
  grants = () => [],
  writeGrant = () => new Response(null, { status: 204 }),
}: {
  readonly allowed: readonly string[];
  readonly members?: readonly OrganizationMemberDto[] | (() => Response);
  readonly competitions?: readonly CompetitionDto[];
  /** The member's grants at every scope, read on each request so writes can change them. */
  readonly grants?: () => readonly MemberAccessGrantDto[];
  /** Answers `PUT /authorization/grants` and `DELETE /authorization/grants/:id`. */
  readonly writeGrant?: (request: RecordedRequest) => Response;
  /** One page per status and cursor; return `nextCursor` to offer «Ver más». */
  readonly invitations?: (
    status: string,
    cursor: string | null,
  ) => InvitationsAnswer | Promise<InvitationsAnswer>;
  readonly revoke?: () => Response;
}) {
  const requests: RecordedRequest[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input), "https://web.test");
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      const request = { method, path: url.pathname, search: url.search, body };
      requests.push(request);
      if (url.pathname === "/api/v1/authorization/effective-access")
        return Response.json({
          actorId: "viewer",
          scope: { organizationId: ORG },
          roles: [],
          permissions: Object.values(ORGANIZATION_PERMISSION).map((permission) => ({
            permission,
            allowed: allowed.includes(permission),
            decidedAt: "organization",
          })),
        });
      if (url.pathname === `/api/v1/organizations/${ORG}/members`)
        return typeof members === "function" ? members() : Response.json({ members });
      if (url.pathname === `/api/v1/organizations/${ORG}/competitions`)
        return Response.json({ competitions });
      if (/^\/api\/v1\/organizations\/[^/]+\/members\/[^/]+\/grants$/.test(url.pathname))
        return Response.json({ grants: grants() });
      if (url.pathname.startsWith("/api/v1/authorization/grants")) return writeGrant(request);
      if (url.pathname === `/api/v1/organizations/${ORG}/invitations` && method === "GET") {
        const page = await invitations(
          url.searchParams.get("status") ?? "",
          url.searchParams.get("cursor"),
        );
        if (page instanceof Response) return page;
        return Response.json("nextCursor" in page ? page : { invitations: page, nextCursor: null });
      }
      if (url.pathname.startsWith(`/api/v1/organizations/${ORG}/invitations/`)) return revoke();
      return Response.json(
        { code: "api.not_found", messageKey: "errors.api.not_found" },
        {
          status: 404,
        },
      );
    }),
  );
  return requests;
}

function renderAt(path: string, locale: Locale = "es", client = createTestQueryClient()) {
  const root = createRootRoute({ component: Outlet });
  const members = createRoute({
    getParentRoute: () => root,
    path: "/orgs/$orgId/settings/members",
    component: () => <OrganizationMembersPage organizationId={ORG} />,
  });
  const audit = createRoute({
    getParentRoute: () => root,
    path: "/orgs/$orgId/settings/audit",
    component: () => <p>Visor de auditoría</p>,
  });
  const oldInvitations = createRoute({
    getParentRoute: () => root,
    path: "/orgs/$orgId/invitations",
    component: () => <OrganizationInvitationsRedirect organizationId={ORG} />,
  });
  const router = createRouter({
    routeTree: root.addChildren([members, audit, oldInvitations]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  render(
    <PresentationTestProvider initialLocale={locale} persistLocale={async () => undefined}>
      <QueryTestProvider client={client}>
        <RouterProvider router={router} />
      </QueryTestProvider>
    </PresentationTestProvider>,
  );
  return router;
}

const invitationRequests = (requests: readonly RecordedRequest[]) =>
  requests.filter((request) => request.path.includes("/invitations"));

beforeEach(() => {
  vi.stubGlobal("PointerEvent", MouseEvent);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("invitations in members and roles", () => {
  it("restores the member filter after visiting the invitations tab and clears the hash", async () => {
    const user = userEvent.setup();
    stubBff({
      allowed: [ORGANIZATION_PERMISSION.membershipsRead, ORGANIZATION_PERMISSION.invitationsManage],
      members: [STAFF],
    });
    const router = renderAt(`/orgs/${ORG}/settings/members`);
    const search = await screen.findByRole("searchbox", { name: "Buscar miembros" });
    await user.type(search, "Marcos");
    await user.click(screen.getByRole("tab", { name: "Invitaciones" }));
    expect(await screen.findByRole("region", { name: "Invitaciones" })).toBeVisible();
    expect(router.state.location.hash).toBe("invitations");
    await user.click(screen.getByRole("tab", { name: "Miembros" }));
    expect(await screen.findByRole("searchbox", { name: "Buscar miembros" })).toHaveValue("Marcos");
    expect(router.state.location.hash).toBe("");
  });

  it("lists pending invitations first and requests the status the manager picks", async () => {
    const user = userEvent.setup();
    const requests = stubBff({
      allowed: [ORGANIZATION_PERMISSION.membershipsRead, ORGANIZATION_PERMISSION.invitationsManage],
      invitations: (status) =>
        status === "accepted" ? [{ ...pending, id: "accepted", status: "accepted" }] : [pending],
    });
    renderAt(`/orgs/${ORG}/settings/members`);

    await user.click(await screen.findByRole("tab", { name: "Invitaciones" }));
    const section = within(await screen.findByRole("region", { name: "Invitaciones" }));
    expect(await section.findByRole("row", { name: /sofia@example.com/ })).toBeVisible();
    await user.click(section.getByRole("radio", { name: "Aceptadas" }));

    await waitFor(() =>
      expect(invitationRequests(requests).map((request) => request.search)).toEqual([
        "?status=pending",
        "?status=accepted",
      ]),
    );
    expect(await section.findByRole("row", { name: /sofia@example.com/ })).toBeVisible();
    expect(section.queryByRole("button", { name: /Revocar/ })).toBeNull();
  });

  it("revokes the confirmed invitation and shows the refreshed list", async () => {
    const user = userEvent.setup();
    let revoked = false;
    const requests = stubBff({
      allowed: [ORGANIZATION_PERMISSION.invitationsManage],
      invitations: (status) => (status === "pending" && !revoked ? [pending] : []),
      revoke: () => {
        revoked = true;
        return new Response(null, { status: 204 });
      },
    });
    renderAt(`/orgs/${ORG}/settings/members`);

    await user.click(await screen.findByRole("tab", { name: "Invitaciones" }));
    const section = within(await screen.findByRole("region", { name: "Invitaciones" }));
    await user.click(
      await section.findByRole("button", {
        name: /^Revocar la invitación #\w+ de sofia@example.com$/,
      }),
    );
    const dialog = within(await screen.findByRole("alertdialog"));
    await user.click(dialog.getByRole("button", { name: "Revocar invitación" }));

    expect(await section.findByText("Invitación revocada.")).toBeVisible();
    expect(
      await section.findByRole("heading", { name: "No hay invitaciones pendientes" }),
    ).toBeVisible();
    expect(
      requests.filter((request) => request.method === "DELETE").map((request) => request.path),
    ).toEqual([`/api/v1/organizations/${ORG}/invitations/invitation-sofia`]);
  });

  it("explains a conflict when the invitation was decided first and refreshes the list", async () => {
    const user = userEvent.setup();
    let decided = false;
    stubBff({
      allowed: [ORGANIZATION_PERMISSION.invitationsManage],
      invitations: (status) => (status === "pending" && !decided ? [pending] : []),
      revoke: () => {
        decided = true;
        return Response.json(
          {
            code: "organizations.invitation_already_decided",
            messageKey: "errors.organizations.invitation_already_decided",
          },
          { status: 409 },
        );
      },
    });
    renderAt(`/orgs/${ORG}/settings/members`);

    await user.click(await screen.findByRole("tab", { name: "Invitaciones" }));
    const section = within(await screen.findByRole("region", { name: "Invitaciones" }));
    await user.click(
      await section.findByRole("button", {
        name: /^Revocar la invitación #\w+ de sofia@example.com$/,
      }),
    );
    const dialog = within(await screen.findByRole("alertdialog"));
    await user.click(dialog.getByRole("button", { name: "Revocar invitación" }));

    expect(await dialog.findByText(/ya se aceptó o caducó/)).toBeVisible();
    // The open dialog hides the page from the accessibility tree, so match the text.
    expect(await section.findByText("No hay invitaciones pendientes")).toBeVisible();
    expect(section.queryByText("Invitación revocada.")).toBeNull();
  });

  it("tells same-day links apart and revokes the one whose reference the dialog named", async () => {
    const user = userEvent.setup();
    const link = { ...pending, email: null, role: "member" as const };
    const morning = { ...link, id: "invitation-a1b2c3", createdAt: "2026-10-10T09:15:00.000Z" };
    const evening = { ...link, id: "invitation-d4e5f6", createdAt: "2026-10-10T17:40:00.000Z" };
    const requests = stubBff({
      allowed: [ORGANIZATION_PERMISSION.invitationsManage],
      invitations: (status) => (status === "pending" ? [evening, morning] : []),
    });
    renderAt(`/orgs/${ORG}/settings/members`);

    await user.click(await screen.findByRole("tab", { name: "Invitaciones" }));
    const section = within(await screen.findByRole("region", { name: "Invitaciones" }));
    const morningRow = await section.findByRole("row", { name: /#A1B2C3/ });
    const eveningRow = section.getByRole("row", { name: /#D4E5F6/ });
    expect(morningRow).toHaveTextContent(/9:15/);
    expect(eveningRow).toHaveTextContent(/17:40/);
    await user.click(
      within(eveningRow).getByRole("button", { name: "Revocar la invitación #D4E5F6 de Enlace" }),
    );
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("#D4E5F6");
    expect(dialog).not.toHaveTextContent("#A1B2C3");
    await user.click(within(dialog).getByRole("button", { name: "Revocar invitación" }));

    await waitFor(() =>
      expect(
        requests.filter((request) => request.method === "DELETE").map((request) => request.path),
      ).toEqual([`/api/v1/organizations/${ORG}/invitations/invitation-d4e5f6`]),
    );
  });

  it("shows older invitations with «Ver más» and revokes one of them", async () => {
    const user = userEvent.setup();
    const older = { ...pending, id: "invitation-older", email: "older@example.com" };
    const requests = stubBff({
      allowed: [ORGANIZATION_PERMISSION.invitationsManage],
      invitations: (status, cursor) => {
        if (status !== "pending") return [];
        return cursor === "page-2" ? [older] : { invitations: [pending], nextCursor: "page-2" };
      },
    });
    renderAt(`/orgs/${ORG}/settings/members`);

    await user.click(await screen.findByRole("tab", { name: "Invitaciones" }));
    const section = within(await screen.findByRole("region", { name: "Invitaciones" }));
    expect(await section.findByRole("row", { name: /sofia@example.com/ })).toBeVisible();
    expect(section.queryByRole("row", { name: /older@example.com/ })).toBeNull();
    await user.click(section.getByRole("button", { name: "Ver más" }));

    const olderRow = await section.findByRole("row", { name: /older@example.com/ });
    expect(section.getByRole("row", { name: /sofia@example.com/ })).toBeVisible();
    expect(section.queryByRole("button", { name: "Ver más" })).toBeNull();
    expect(invitationRequests(requests).map((request) => request.search)).toEqual([
      "?status=pending",
      "?status=pending&cursor=page-2",
    ]);
    await user.click(within(olderRow).getByRole("button", { name: /^Revocar la invitación/ }));
    const dialog = within(await screen.findByRole("alertdialog"));
    await user.click(dialog.getByRole("button", { name: "Revocar invitación" }));

    await waitFor(() =>
      expect(
        requests.filter((request) => request.method === "DELETE").map((request) => request.path),
      ).toEqual([`/api/v1/organizations/${ORG}/invitations/invitation-older`]),
    );
  });

  it("drops every loaded invitation when a later page is refused", async () => {
    const user = userEvent.setup();
    stubBff({
      allowed: [ORGANIZATION_PERMISSION.invitationsManage],
      invitations: (status, cursor) => {
        if (status !== "pending") return [];
        return cursor === "page-2"
          ? Response.json(
              { code: "authorization.forbidden", messageKey: "errors.authorization.forbidden" },
              { status: 403 },
            )
          : { invitations: [pending], nextCursor: "page-2" };
      },
    });
    renderAt(`/orgs/${ORG}/settings/members`);

    await user.click(await screen.findByRole("tab", { name: "Invitaciones" }));
    const section = within(await screen.findByRole("region", { name: "Invitaciones" }));
    expect(await section.findByRole("row", { name: /sofia@example.com/ })).toBeVisible();
    await user.click(section.getByRole("button", { name: "Ver más" }));

    expect(
      await section.findByText(
        "No tienes permiso para gestionar las invitaciones de esta organización.",
      ),
    ).toBeVisible();
    expect(section.queryByRole("row", { name: /sofia@example.com/ })).toBeNull();
    expect(section.queryByRole("button", { name: /^Revocar/ })).toBeNull();
  });

  it("holds «Ver más» while the list is refreshing", async () => {
    const user = userEvent.setup();
    let refresh: ((answer: InvitationsAnswer) => void) | null = null;
    let firstPages = 0;
    stubBff({
      allowed: [ORGANIZATION_PERMISSION.invitationsManage],
      invitations: (status, cursor) => {
        if (status !== "pending" || cursor !== null) return [];
        firstPages += 1;
        if (firstPages === 1) return { invitations: [pending], nextCursor: "page-2" };
        return new Promise<InvitationsAnswer>((resolve) => {
          refresh = resolve;
        });
      },
    });
    renderAt(`/orgs/${ORG}/settings/members`);

    await user.click(await screen.findByRole("tab", { name: "Invitaciones" }));
    const section = within(await screen.findByRole("region", { name: "Invitaciones" }));
    const row = await section.findByRole("row", { name: /sofia@example.com/ });
    await user.click(within(row).getByRole("button", { name: /^Revocar la invitación/ }));
    const dialog = within(await screen.findByRole("alertdialog"));
    await user.click(dialog.getByRole("button", { name: "Revocar invitación" }));

    await waitFor(() => expect(refresh).not.toBeNull());
    // The confirm dialog stays open until the refresh lands and hides the page from the tree.
    // An aria-hidden control has no accessible name while the dialog owns focus.
    const loading = section.getByRole("button", { hidden: true });
    expect(loading).toHaveTextContent("Cargando…");
    expect(loading).toBeDisabled();
    refresh!({ invitations: [], nextCursor: "page-2" });
    await waitFor(() =>
      expect(section.queryByRole("row", { name: /sofia@example.com/ })).toBeNull(),
    );
    expect(await section.findByRole("button", { name: "Ver más" })).toBeEnabled();
  });

  it("offers no paging control while a single-page list refreshes", async () => {
    const user = userEvent.setup();
    let refresh: ((answer: InvitationsAnswer) => void) | null = null;
    let firstPages = 0;
    stubBff({
      allowed: [ORGANIZATION_PERMISSION.invitationsManage],
      invitations: (status) => {
        if (status !== "pending") return [];
        firstPages += 1;
        if (firstPages === 1) return [pending];
        return new Promise<InvitationsAnswer>((resolve) => {
          refresh = resolve;
        });
      },
    });
    renderAt(`/orgs/${ORG}/settings/members`);

    await user.click(await screen.findByRole("tab", { name: "Invitaciones" }));
    const section = within(await screen.findByRole("region", { name: "Invitaciones" }));
    const row = await section.findByRole("row", { name: /sofia@example.com/ });
    await user.click(within(row).getByRole("button", { name: /^Revocar la invitación/ }));
    const dialog = within(await screen.findByRole("alertdialog"));
    await user.click(dialog.getByRole("button", { name: "Revocar invitación" }));

    await waitFor(() => expect(refresh).not.toBeNull());
    expect(section.queryByText("Cargando…")).toBeNull();
    refresh!([]);
    await waitFor(() =>
      expect(section.queryByRole("row", { name: /sofia@example.com/ })).toBeNull(),
    );
    expect(section.queryByRole("button", { name: /Ver más|Cargando…/ })).toBeNull();
  });

  it("never asks for invitations when the viewer cannot manage them", async () => {
    const requests = stubBff({ allowed: [ORGANIZATION_PERMISSION.membershipsRead] });
    renderAt(`/orgs/${ORG}/settings/members`);

    expect(
      await screen.findByRole("heading", { name: "No hay miembros para mostrar" }),
    ).toBeVisible();
    expect(screen.queryByRole("region", { name: "Invitaciones" })).toBeNull();
    expect(invitationRequests(requests)).toEqual([]);
  });

  it.each([
    [[ORGANIZATION_PERMISSION.membershipsRead, ORGANIZATION_PERMISSION.auditTrailRead], true],
    [[ORGANIZATION_PERMISSION.membershipsRead, ORGANIZATION_PERMISSION.auditRead], false],
  ])(
    "links to the audit viewer only with organizations.audit.read (%o)",
    async (allowed, shown) => {
      const user = userEvent.setup();
      stubBff({ allowed });
      const router = renderAt(`/orgs/${ORG}/settings/members`);

      expect(
        await screen.findByRole("heading", { name: "No hay miembros para mostrar" }),
      ).toBeVisible();
      const link = screen.queryByRole("link", { name: "Ver auditoría" });
      expect(link !== null).toBe(shown);
      if (!link) return;
      await user.click(link);
      expect(await screen.findByText("Visor de auditoría")).toBeVisible();
      expect(router.state.location.pathname).toBe(`/orgs/${ORG}/settings/audit`);
    },
  );
});

const STAFF: OrganizationMemberDto = {
  actorId: "member-marcos",
  displayName: "Marcos Díaz",
  email: "marcos@example.com",
  role: "staff",
  joinedAt: "2026-09-12T12:00:00.000Z",
  access: { kind: "inherited" },
};

it("retries a failed members refresh with the previous list still visible", async () => {
  const user = userEvent.setup();
  const client = createTestQueryClient();
  client.setQueryData(queryKeys.organizations.members(ORG), { kind: "data", members: [STAFF] });
  const read = vi
    .fn()
    .mockReturnValueOnce(new Response(null, { status: 500 }))
    .mockReturnValueOnce(Response.json({ members: [{ ...STAFF, displayName: "Marcos López" }] }));
  stubBff({ allowed: [ORGANIZATION_PERMISSION.membershipsRead], members: read });
  renderAt(`/orgs/${ORG}/settings/members`, "es", client);

  const members = within(await screen.findByRole("region", { name: "Miembros" }));
  const alert = await members.findByRole("alert");
  expect(alert).toHaveTextContent("Se muestran los últimos datos disponibles.");
  expect(members.getByRole("button", { name: /Marcos Díaz/ })).toBeVisible();
  expect(read).toHaveBeenCalledOnce();
  await user.click(within(alert).getByRole("button", { name: "Reintentar" }));

  expect(await members.findByRole("button", { name: /Marcos López/ })).toBeVisible();
  expect(members.queryByRole("alert")).toBeNull();
  expect(read).toHaveBeenCalledTimes(2);
});

const LEAGUE: CompetitionDto = { ...overviewCompetition, id: "comp-a", name: "Liga Apertura" };
const CUP: CompetitionDto = { ...overviewCompetition, id: "comp-b", name: "Copa Futrob" };
const MANAGER = [ORGANIZATION_PERMISSION.membershipsRead, ORGANIZATION_PERMISSION.grantsManage];

function grant(
  id: string,
  permission: string,
  scopeType: MemberAccessGrantDto["scopeType"],
  scopeId: string,
  competitionId: string | null = scopeType === "competition" ? scopeId : null,
): MemberAccessGrantDto {
  return {
    id,
    competitionId,
    organizationId: ORG,
    actorId: STAFF.actorId,
    permission,
    effect: "allow",
    scopeType,
    scopeId,
    grantedByActorId: "viewer",
    reason: null,
    createdAt: "2026-10-01T12:00:00.000Z",
    updatedAt: "2026-10-01T12:00:00.000Z",
  };
}

const DOTTED_KEY = /[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*/;

async function openGrants(name = "Permisos específicos") {
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: /Marcos Díaz/ }));
  return { user, section: within(await screen.findByRole("region", { name })) };
}

const grantRequests = (requests: readonly RecordedRequest[]) =>
  requests.filter((request) => request.path.includes("/grants"));

describe("delegated permissions in member detail", () => {
  it.each([
    [
      "es" as const,
      "Permisos específicos",
      ["Organización", "Liga Apertura", "Competición sin nombre", "Otro ámbito"],
      [
        "Gestionar el calendario",
        "Aprobar resultados y resolver disputas",
        "Gestionar sanciones",
        "Permiso avanzado",
      ],
    ],
    [
      "en" as const,
      "Specific permissions",
      ["Organization", "Liga Apertura", "Unnamed competition", "Other scope"],
      [
        "Manage the schedule",
        "Approve results and resolve disputes",
        "Manage sanctions",
        "Advanced permission",
      ],
    ],
  ])(
    "groups the member's grants by scope with readable names (%s)",
    async (locale, title, scopes, labels) => {
      stubBff({
        allowed: MANAGER,
        members: [STAFF],
        competitions: [LEAGUE, CUP],
        grants: () => [
          grant("g-team", "teams.roster.manage", "team", "team-1"),
          grant("g-a", "encounters.results.approve", "competition", "comp-a"),
          grant("g-org", "encounters.schedule.manage", "organization", ORG),
          grant("g-gone", "competitions.sanctions.manage", "competition", "comp-archived"),
          grant("g-new", "tournaments.brackets.reseed", "organization", ORG),
        ],
      });
      renderAt(`/orgs/${ORG}/settings/members`, locale);
      const { section } = await openGrants(title);

      await section.findByText(labels[1]!);
      expect(section.getAllByRole("heading", { level: 4 }).map((h) => h.textContent)).toEqual([
        ...scopes,
      ]);
      const league = section.getByRole("heading", { name: "Liga Apertura" }).parentElement!;
      expect(within(league).getByText(labels[1]!)).toBeVisible();
      for (const label of labels) expect(section.getByText(label)).toBeVisible();
      const listed = section
        .getAllByRole("listitem")
        .map((item) => item.textContent ?? "")
        .join(" ");
      expect(listed).not.toMatch(DOTTED_KEY);
    },
  );

  it("offers a competition first and grants there, then shows the refreshed list", async () => {
    let grants: MemberAccessGrantDto[] = [];
    const requests = stubBff({
      allowed: MANAGER,
      members: [STAFF],
      competitions: [LEAGUE, CUP],
      grants: () => grants,
      writeGrant: () => {
        const created = grant("g-a", "encounters.results.approve", "competition", "comp-a");
        grants = [created];
        return Response.json(created);
      },
    });
    renderAt(`/orgs/${ORG}/settings/members`);
    const { user, section } = await openGrants();

    expect(await section.findByText("Sin permisos delegados")).toBeVisible();
    await user.click(await section.findByRole("button", { name: "Otorgar permiso" }));
    expect(section.getByRole("combobox", { name: "Ámbito" })).toHaveTextContent("Liga Apertura");
    await user.click(section.getByRole("combobox", { name: "Permiso" }));
    // Answering for a team belongs to its representatives, never to delegated staff.
    expect(screen.queryByRole("option", { name: "Responder por el equipo" })).toBeNull();
    await user.click(
      await screen.findByRole("option", { name: "Aprobar resultados y resolver disputas" }),
    );
    await user.click(section.getByRole("button", { name: "Otorgar permiso" }));

    expect(await screen.findByText("Permiso otorgado")).toBeVisible();
    expect(requests.filter((request) => request.method === "PUT")).toEqual([
      {
        method: "PUT",
        path: "/api/v1/authorization/grants",
        search: "",
        body: {
          organizationId: ORG,
          competitionId: "comp-a",
          targetActorId: STAFF.actorId,
          permission: "encounters.results.approve",
          effect: "allow",
          scopeType: "competition",
          scopeId: "comp-a",
        },
      },
    ]);
    const league = (await section.findByRole("heading", { name: "Liga Apertura" })).parentElement!;
    expect(within(league).getByText("Aprobar resultados y resolver disputas")).toBeVisible();
  });

  it.each([
    {
      kind: "competition",
      granted: grant("g-a", "encounters.results.approve", "competition", "comp-a"),
      revoke: "Revocar «Aprobar resultados y resolver disputas» en Liga Apertura",
      scope: { organizationId: ORG, competitionId: "comp-a" },
    },
    {
      kind: "encounter",
      granted: grant("g-a", "encounters.schedule.manage", "encounter", "enc-1", "comp-a"),
      revoke: "Revocar «Gestionar el calendario» en Otro ámbito",
      scope: { organizationId: ORG, competitionId: "comp-a", encounterId: "enc-1" },
    },
  ])(
    "revokes $kind grant after confirming, with the scope the API resolves",
    async ({ granted, revoke, scope }) => {
      let grants = [granted];
      const requests = stubBff({
        allowed: MANAGER,
        members: [STAFF],
        competitions: [LEAGUE, CUP],
        grants: () => grants,
        writeGrant: () => {
          grants = [];
          return new Response(null, { status: 204 });
        },
      });
      renderAt(`/orgs/${ORG}/settings/members`);
      const { user, section } = await openGrants();

      await user.click(await section.findByRole("button", { name: revoke }));
      const dialog = within(await screen.findByRole("alertdialog"));
      expect(requests.some((request) => request.method === "DELETE")).toBe(false);
      await user.click(dialog.getByRole("button", { name: "Revocar permiso" }));

      expect(await screen.findByText("Permiso revocado")).toBeVisible();
      expect(await section.findByText("Sin permisos delegados")).toBeVisible();
      const deletes = requests.filter((request) => request.method === "DELETE");
      expect(deletes.map((request) => request.path)).toEqual(["/api/v1/authorization/grants/g-a"]);
      expect(Object.fromEntries(new URLSearchParams(deletes[0]!.search))).toEqual(scope);
    },
  );

  it.each([
    [
      403,
      "authorization.forbidden",
      "No tienes autoridad para delegar este permiso en este ámbito.",
    ],
    [402, "organizations.staff_limit_reached", "Tu plan no admite más staff."],
    [409, "authorization.last_organizer", "La organización necesita al menos un organizador"],
  ])("explains a %i answer when granting", async (status, code, message) => {
    stubBff({
      allowed: MANAGER,
      members: [STAFF],
      competitions: [LEAGUE],
      writeGrant: () => Response.json({ code, messageKey: `errors.${code}` }, { status }),
    });
    renderAt(`/orgs/${ORG}/settings/members`);
    const { user, section } = await openGrants();

    await user.click(await section.findByRole("button", { name: "Otorgar permiso" }));
    await user.click(await section.findByRole("combobox", { name: "Permiso" }));
    await user.click(await screen.findByRole("option", { name: "Gestionar sanciones" }));
    await user.click(section.getByRole("button", { name: "Otorgar permiso" }));

    expect(await section.findByText(new RegExp(message))).toBeVisible();
    expect(section.queryByText("Permiso otorgado")).toBeNull();
    expect(section.queryByRole("button", { name: "Reintentar" })).toBeNull();
  });

  it("shows neither grants nor their controls without authorization.grants.manage", async () => {
    const requests = stubBff({
      allowed: [ORGANIZATION_PERMISSION.membershipsRead, ORGANIZATION_PERMISSION.rolesManage],
      members: [STAFF],
      competitions: [LEAGUE],
      grants: () => [grant("g-a", "encounters.results.approve", "competition", "comp-a")],
    });
    renderAt(`/orgs/${ORG}/settings/members`);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Marcos Díaz/ }));

    const detail = within(screen.getByRole("region", { name: "Detalle del miembro" }));
    await user.click(detail.getByRole("button", { name: "Cambiar rol" }));
    expect(await detail.findByRole("combobox", { name: "Cambiar rol" })).toBeVisible();
    expect(detail.queryByRole("region", { name: "Permisos específicos" })).toBeNull();
    expect(detail.queryByRole("button", { name: /Revocar|Otorgar permiso/ })).toBeNull();
    expect(grantRequests(requests)).toEqual([]);
  });
});

describe("retired invitations URL", () => {
  it("sends a manager to the invitations section of members and roles", async () => {
    stubBff({ allowed: [ORGANIZATION_PERMISSION.invitationsManage] });
    const router = renderAt(`/orgs/${ORG}/invitations`);

    expect(await screen.findByRole("region", { name: "Invitaciones" })).toHaveAttribute(
      "id",
      "invitations",
    );
    expect(router.state.location.pathname).toBe(`/orgs/${ORG}/settings/members`);
    expect(router.state.location.hash).toBe("invitations");
  });

  it("refuses a viewer without the permission and fetches no invitation data", async () => {
    const requests = stubBff({ allowed: [ORGANIZATION_PERMISSION.read] });
    const router = renderAt(`/orgs/${ORG}/invitations`);

    expect(
      await screen.findByText(
        "No tienes permiso para gestionar las invitaciones de esta organización.",
      ),
    ).toBeVisible();
    expect(router.state.location.pathname).toBe(`/orgs/${ORG}/invitations`);
    expect(invitationRequests(requests)).toEqual([]);
  });
});
