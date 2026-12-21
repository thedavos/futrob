// @vitest-environment jsdom
import {
  createRootRoute,
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type {
  ChangeOrganizationRoleRequest,
  ListAccessGrantsResponse,
  ListOrganizationMembersResponse,
  OrganizationRoleAssignmentDto,
} from "@futrob/api-contracts";
import { futrobApiError } from "@futrob/sdk/testing";
import { PresentationTestProvider } from "@/shared/presentation/presentation-test-provider.tsx";
import { QueryTestProvider } from "@/shared/presentation/query/query-test-utils.tsx";
import { OrganizationMembersPage } from "./organization-members-page.tsx";
import { OrganizationMembersSections } from "./organization-members-sections.tsx";
import { MEMBERS_FIXTURE } from "./organization-members-page.fixtures.ts";
import type { MemberAccessManagement } from "./organization-members-model.ts";

const mocks = vi.hoisted(() => ({
  changeMemberRole:
    vi.fn<
      (
        organizationId: string,
        actorId: string,
        input: ChangeOrganizationRoleRequest,
      ) => Promise<OrganizationRoleAssignmentDto>
    >(),
  listMemberGrants:
    vi.fn<(organizationId: string, actorId: string) => Promise<ListAccessGrantsResponse>>(),
  listMembers: vi.fn<(organizationId: string) => Promise<ListOrganizationMembersResponse>>(),
}));

vi.mock("@/shared/presentation/permissions/index.ts", () => ({
  useCapabilities: (_scope: unknown, capabilities: Record<string, unknown>) => ({
    // Audit and invitations have their own suites; these tests cover member access controls.
    ...Object.fromEntries(
      Object.keys(capabilities).map((key) => [key, !["grants", "audit", "invite"].includes(key)]),
    ),
    loading: false,
    unavailable: false,
  }),
}));

vi.mock("./organizations-browser-client.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./organizations-browser-client.ts")>();
  return {
    ...actual,
    organizationsBrowserClient: {
      ...actual.organizationsBrowserClient,
      changeMemberRole: (
        organizationId: string,
        actorId: string,
        input: ChangeOrganizationRoleRequest,
      ) => mocks.changeMemberRole(organizationId, actorId, input),
      listMemberGrants: (organizationId: string, actorId: string) =>
        mocks.listMemberGrants(organizationId, actorId),
      listMembers: (organizationId: string) => mocks.listMembers(organizationId),
    },
  };
});

afterEach(() => {
  cleanup();
  for (const mock of Object.values(mocks)) mock.mockReset();
});

const ready = { kind: "data" as const, items: MEMBERS_FIXTURE, refresh: { kind: "idle" as const } };

function renderSections(manage: MemberAccessManagement) {
  render(
    <PresentationTestProvider initialLocale="es" persistLocale={async () => undefined}>
      <QueryTestProvider>
        <OrganizationMembersSections manage={manage} members={ready} />
      </QueryTestProvider>
    </PresentationTestProvider>,
  );
}

async function selectLucia(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: /Lucía Pérez/ }));
  return within(screen.getByRole("region", { name: "Detalle del miembro" }));
}

describe("member role management", () => {
  it("keeps the detail read-only without role or grant capabilities", async () => {
    const user = userEvent.setup();
    renderSections({ organizationId: "org-1", roles: false, grants: false });
    const detail = await selectLucia(user);

    expect(detail.queryByRole("button", { name: "Cambiar rol" })).toBeNull();
    expect(detail.queryByRole("combobox", { name: "Cambiar rol" })).toBeNull();
    expect(detail.queryByText("Permisos específicos")).toBeNull();
    expect(mocks.listMemberGrants).not.toHaveBeenCalled();
  });

  it("changes the selected member's role through the product API", async () => {
    const user = userEvent.setup();
    mocks.changeMemberRole.mockResolvedValue({
      organizationId: "org-1",
      actorId: "member-lucia",
      role: "staff",
      createdAt: "2026-09-18T12:00:00.000Z",
    });
    renderSections({ organizationId: "org-1", roles: true, grants: false });
    const detail = await selectLucia(user);
    await user.click(detail.getByRole("button", { name: "Cambiar rol" }));
    const save = detail.getByRole("button", { name: "Guardar rol" });
    expect(save).toBeDisabled();

    await user.click(detail.getByRole("combobox", { name: "Cambiar rol" }));
    await user.click(await screen.findByRole("option", { name: "Staff" }));
    await user.click(save);

    expect(await screen.findByText("Rol actualizado")).toBeVisible();
    expect(mocks.changeMemberRole).toHaveBeenCalledWith("org-1", "member-lucia", {
      role: "staff",
    });
  });

  it("explains the last-organizer protection", async () => {
    const user = userEvent.setup();
    mocks.changeMemberRole.mockRejectedValue(futrobApiError(409, "authorization.last_organizer"));
    renderSections({ organizationId: "org-1", roles: true, grants: false });
    await user.click(screen.getByRole("button", { name: /Ana Torres/ }));
    const detail = within(screen.getByRole("region", { name: "Detalle del miembro" }));

    await user.click(detail.getByRole("button", { name: "Cambiar rol" }));
    await user.click(detail.getByRole("combobox", { name: "Cambiar rol" }));
    await user.click(await screen.findByRole("option", { name: "Miembro" }));
    await user.click(detail.getByRole("button", { name: "Guardar rol" }));

    expect(
      await detail.findByText(/La organización necesita al menos un organizador/),
    ).toBeVisible();
  });

  it("explains when the role sits outside the actor's authority", async () => {
    const user = userEvent.setup();
    mocks.changeMemberRole.mockRejectedValue(futrobApiError(403, "authorization.forbidden"));
    renderSections({ organizationId: "org-1", roles: true, grants: false });
    const detail = await selectLucia(user);

    await user.click(detail.getByRole("button", { name: "Cambiar rol" }));
    await user.click(detail.getByRole("combobox", { name: "Cambiar rol" }));
    await user.click(await screen.findByRole("option", { name: "Organizador" }));
    await user.click(detail.getByRole("button", { name: "Guardar rol" }));

    expect(
      await detail.findByText("No tienes autoridad para asignar o retirar este rol."),
    ).toBeVisible();
    expect(detail.getByRole("button", { name: "Guardar rol" })).toBeEnabled();
  });

  it("keeps the confirmed role as reference when the members refresh fails", async () => {
    const user = userEvent.setup();
    mocks.listMembers.mockResolvedValueOnce({
      members: [
        {
          actorId: "member-lucia",
          displayName: "Lucía Pérez",
          email: "lucia@example.com",
          role: "member",
          joinedAt: "2026-09-18T12:00:00.000Z",
          access: { kind: "none" },
        },
      ],
    });
    mocks.listMembers.mockRejectedValue(futrobApiError(503, "api.unavailable"));
    mocks.changeMemberRole.mockImplementation(async (organizationId, actorId, input) => ({
      organizationId,
      actorId,
      role: input.role,
      createdAt: "2026-09-18T12:00:00.000Z",
    }));
    render(
      <PresentationTestProvider initialLocale="es" persistLocale={async () => undefined}>
        <QueryTestProvider>
          <RouterProvider
            router={createRouter({
              routeTree: createRootRoute({
                component: () => <OrganizationMembersPage organizationId="org-1" />,
              }),
              history: createMemoryHistory(),
            })}
          />
        </QueryTestProvider>
      </PresentationTestProvider>,
    );
    await user.click(await screen.findByRole("button", { name: /Lucía Pérez/ }));
    const detail = within(screen.getByRole("region", { name: "Detalle del miembro" }));
    await user.click(detail.getByRole("button", { name: "Cambiar rol" }));
    const role = detail.getByRole("combobox", { name: "Cambiar rol" });

    await user.click(role);
    await user.click(await screen.findByRole("option", { name: "Staff" }));
    await user.click(detail.getByRole("button", { name: "Guardar rol" }));

    expect(await screen.findByText("Rol actualizado")).toBeVisible();
    await waitFor(() => expect(mocks.listMembers).toHaveBeenCalledTimes(2));
    expect(role).toHaveTextContent("Staff");

    await user.click(role);
    await user.click(await screen.findByRole("option", { name: "Miembro" }));
    const save = detail.getByRole("button", { name: "Guardar rol" });
    expect(save).toBeEnabled();
    await user.click(save);

    await waitFor(() =>
      expect(mocks.changeMemberRole).toHaveBeenLastCalledWith("org-1", "member-lucia", {
        role: "member",
      }),
    );
  });
});
