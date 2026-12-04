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
import type { OrganizationInvitationDto } from "@futrob/api-contracts";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { QueryTestProvider } from "@/shared/presentation/query/query-test-utils.tsx";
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

type RecordedRequest = { readonly method: string; readonly path: string; readonly search: string };

/** Answers the web BFF the page talks to and records every request it makes. */
function stubBff({
  allowed,
  invitations = () => [pending],
  revoke = () => new Response(null, { status: 204 }),
}: {
  readonly allowed: readonly string[];
  readonly invitations?: (status: string) => readonly OrganizationInvitationDto[];
  readonly revoke?: () => Response;
}) {
  const requests: RecordedRequest[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input), "https://web.test");
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      requests.push({ method, path: url.pathname, search: url.search });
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
        return Response.json({ members: [] });
      if (url.pathname === `/api/v1/organizations/${ORG}/invitations` && method === "GET")
        return Response.json({
          invitations: invitations(url.searchParams.get("status") ?? ""),
        });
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

function renderAt(path: string) {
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
    <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
      <QueryTestProvider>
        <RouterProvider router={router} />
      </QueryTestProvider>
    </I18nProvider>,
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
  it("lists pending invitations first and requests the status the manager picks", async () => {
    const user = userEvent.setup();
    const requests = stubBff({
      allowed: [ORGANIZATION_PERMISSION.membershipsRead, ORGANIZATION_PERMISSION.invitationsManage],
      invitations: (status) =>
        status === "accepted" ? [{ ...pending, id: "accepted", status: "accepted" }] : [pending],
    });
    renderAt(`/orgs/${ORG}/settings/members`);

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

    const section = within(await screen.findByRole("region", { name: "Invitaciones" }));
    await user.click(
      await section.findByRole("button", { name: "Revocar la invitación de sofia@example.com" }),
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

    const section = within(await screen.findByRole("region", { name: "Invitaciones" }));
    await user.click(
      await section.findByRole("button", { name: "Revocar la invitación de sofia@example.com" }),
    );
    const dialog = within(await screen.findByRole("alertdialog"));
    await user.click(dialog.getByRole("button", { name: "Revocar invitación" }));

    expect(await dialog.findByText(/ya se aceptó o caducó/)).toBeVisible();
    // The open dialog hides the page from the accessibility tree, so match the text.
    expect(await section.findByText("No hay invitaciones pendientes")).toBeVisible();
    expect(section.queryByText("Invitación revocada.")).toBeNull();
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
