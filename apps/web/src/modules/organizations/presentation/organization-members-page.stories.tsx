import { useMemo, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { OrganizationInvitationStatusDto } from "@futrob/api-contracts";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, userEvent, waitFor, within } from "storybook/test";
import * as stylex from "@stylexjs/stylex";
import { applyStyles } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { PresentationTestProvider } from "@/shared/presentation/presentation-test-provider.tsx";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { OrganizationMembersView } from "./organization-members-page.tsx";
import { futrobApiError } from "@futrob/sdk/testing";
import { configureCompetitionsStory } from "@/modules/competitions/presentation/competitions-story-client.ts";
import { overviewCompetition } from "@/modules/competitions/presentation/overview/competition-overview.fixtures.ts";
import {
  configureOrganizationsStory,
  type OrganizationsStoryState,
} from "./organizations-story-client.ts";
import {
  INVITATIONS_FIXTURE,
  MEMBERS_FIXTURE,
  MEMBERS_ACCESS_FIXTURE,
} from "./organization-members-page.fixtures.ts";
import type { MembersSectionState } from "./organization-members-model.ts";

type SectionScenario = MembersSectionState<never>["kind"] | "empty" | "refreshError" | "refreshing";

function sectionState<T>(
  scenario: SectionScenario,
  items: readonly T[],
  retry: () => void,
): MembersSectionState<T> {
  switch (scenario) {
    case "loading":
      return { kind: "loading" };
    case "error":
      return { kind: "error", retry };
    case "denied":
      return { kind: "denied" };
    case "unavailable":
      return { kind: "unavailable" };
    case "empty":
      return { kind: "data", items: [], refresh: { kind: "idle" } };
    case "data":
      return { kind: "data", items, refresh: { kind: "idle" } };
    case "refreshError":
      return { kind: "data", items, refresh: { kind: "error", retry } };
    case "refreshing":
      return { kind: "data", items, refresh: { kind: "pending" } };
  }
}

const ORG = "org-story";
const STORY_LEAGUE = { ...overviewCompetition, id: "competition-league", name: "Liga Apertura" };
const STORY_CUP = { ...overviewCompetition, id: "competition-cup", name: "Copa Futrob" };

function storyGrant(
  id: string,
  permission: string,
  scopeType: "organization" | "competition",
  scopeId: string,
  reason: string | null = null,
) {
  return {
    id,
    competitionId: scopeType === "competition" ? scopeId : null,
    organizationId: ORG,
    actorId: "member-lucia",
    permission,
    effect: "allow" as const,
    scopeType,
    scopeId,
    grantedByActorId: "member-ana",
    reason,
    createdAt: "2026-09-18T12:00:00.000Z",
    updatedAt: "2026-09-18T12:00:00.000Z",
  };
}

const STORY_GRANTS = [
  storyGrant(
    "grant-profile",
    "organizations.update",
    "organization",
    ORG,
    "Cubre la edición del perfil durante la pretemporada",
  ),
  storyGrant("grant-results", "encounters.results.approve", "competition", STORY_LEAGUE.id),
  storyGrant("grant-sanctions", "competitions.sanctions.manage", "competition", STORY_CUP.id),
];
const styles = stylex.create({
  frame: { padding: "1.5rem", backgroundColor: colors.background, minWidth: 0 },
  narrow: { maxWidth: "22.5rem" },
});

type StoryArgs = {
  readonly locale: Locale;
  readonly canInvite: boolean;
  readonly accessLoading: boolean;
  readonly creation: "success" | "pending" | "error";
  readonly narrow: boolean;
  readonly restrictedAccess: boolean;
  readonly membersState: SectionScenario;
  readonly invitationsState: SectionScenario | "hidden";
  readonly revoke: "success" | "alreadyDecided";
  readonly canReadAudit: boolean;
  readonly canManageRoles: boolean;
  readonly canManageGrants: boolean;
  readonly roleChange: "success" | "pending" | "lastOrganizer";
  readonly grants: "data" | "empty";
  readonly grantsLoad: OrganizationsStoryState["grantsLoad"];
  readonly grantWrite: OrganizationsStoryState["grantWrite"];
};

function MembersStoryView(args: StoryArgs) {
  const [membersRecovered, setMembersRecovered] = useState(false);
  const [invitationsRecovered, setInvitationsRecovered] = useState(false);
  const [status, setStatus] = useState<OrganizationInvitationStatusDto>("pending");
  const [revokedIds, setRevokedIds] = useState<readonly string[]>([]);
  const invitations = INVITATIONS_FIXTURE.map((invitation) =>
    revokedIds.includes(invitation.id) ? { ...invitation, status: "revoked" as const } : invitation,
  );
  const invitationItems = invitations.filter((invitation) => invitation.status === status);
  const pending = invitations.filter((invitation) => invitation.status === "pending").length;
  return (
    <OrganizationMembersView
      pendingCount={pending && args.invitationsState !== "empty" ? String(pending) : undefined}
      auditAllowed={args.canReadAudit}
      invitations={
        args.invitationsState === "hidden"
          ? undefined
          : {
              state: sectionState(
                invitationsRecovered ? "data" : args.invitationsState,
                invitationItems,
                () => setInvitationsRecovered(true),
              ),
              status,
              onStatusChange: setStatus,
              onRevoke: async (invitationId) => {
                if (args.revoke === "alreadyDecided")
                  throw futrobApiError(409, "organizations.invitation_already_decided");
                setRevokedIds((current) => [...current, invitationId]);
              },
            }
      }
      invite={{
        allowed: args.canInvite && !args.accessLoading,
        loading: args.accessLoading,
        unavailable: false,
      }}
      manage={{
        organizationId: ORG,
        roles: args.canManageRoles,
        grants: args.canManageGrants,
      }}
      organizationName="Liga Andina"
      organizationId={ORG}
      members={sectionState(
        membersRecovered ? "data" : args.membersState,
        args.restrictedAccess ? MEMBERS_ACCESS_FIXTURE : MEMBERS_FIXTURE,
        () => setMembersRecovered(true),
      )}
    />
  );
}

function MembersStoryShell(args: StoryArgs) {
  const client = useMemo(() => {
    configureOrganizationsStory({
      createInvitation: args.creation,
      changeRole: args.roleChange,
      grants: args.grants === "data" ? STORY_GRANTS : [],
      grantsLoad: args.grantsLoad,
      grantWrite: args.grantWrite,
    });
    configureCompetitionsStory({
      organizationCompetitions: { competitions: [STORY_LEAGUE, STORY_CUP] },
    });
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
          staleTime: Infinity,
        },
        mutations: { retry: false },
      },
    });
    return queryClient;
  }, [
    args.accessLoading,
    args.canInvite,
    args.creation,
    args.roleChange,
    args.grants,
    args.grantsLoad,
    args.grantWrite,
  ]);
  const router = useMemo(() => {
    const rootRoute = createRootRoute({ component: Outlet });
    const page = createRoute({
      getParentRoute: () => rootRoute,
      path: "/orgs/$orgId/settings/members",
      component: () => <MembersStoryView {...args} />,
    });
    const audit = createRoute({
      getParentRoute: () => rootRoute,
      path: "/orgs/$orgId/settings/audit",
      component: () => <p>Auditoría</p>,
    });
    return createRouter({
      routeTree: rootRoute.addChildren([page, audit]),
      history: createMemoryHistory({ initialEntries: [`/orgs/${ORG}/settings/members`] }),
    });
  }, [args]);
  return (
    <QueryClientProvider client={client}>
      <PresentationTestProvider initialLocale={args.locale} persistLocale={async () => undefined}>
        <div {...applyStyles(styles.frame, args.narrow && styles.narrow)}>
          <RouterProvider router={router} />
        </div>
      </PresentationTestProvider>
    </QueryClientProvider>
  );
}

const meta = {
  title: "Product/Organizer/Organization/Members and roles",
  parameters: { layout: "fullscreen" },
  args: {
    locale: "es",
    canInvite: true,
    accessLoading: false,
    creation: "success",
    narrow: false,
    restrictedAccess: false,
    membersState: "data",
    invitationsState: "data",
    revoke: "success",
    canReadAudit: true,
    canManageRoles: false,
    canManageGrants: false,
    roleChange: "success",
    grants: "data",
    grantsLoad: "success",
    grantWrite: "success",
  },
  render: (args) => <MembersStoryShell key={JSON.stringify(args)} {...args} />,
} satisfies Meta<StoryArgs>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

export const Ready: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("heading", { name: "Miembros y roles", level: 1 }),
    ).toBeVisible();
    await expect(canvas.getByText("Liga Andina")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Invitar miembro" })).toBeEnabled();
  },
};

export const English: Story = {
  args: { locale: "en" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("heading", { name: "Members and roles" })).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Invite member" })).toBeEnabled();
  },
};

export const Narrow: Story = {
  args: { narrow: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await selectMember(canvasElement, /Lucía Pérez/);
    const main = canvas.getByRole("main");
    await expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth);
  },
};

async function selectMember(canvasElement: HTMLElement, name: RegExp) {
  const canvas = within(canvasElement);
  const members = within(await canvas.findByRole("region", { name: "Miembros" }));
  const trigger = await members.findByRole("button", { name });
  if (trigger.getAttribute("aria-expanded") !== "true") await userEvent.click(trigger);
  return within(await canvas.findByRole("region", { name: "Detalle del miembro" }));
}

export const ManageRoles: Story = {
  args: { canManageRoles: true, canManageGrants: true },
  play: async ({ canvasElement }) => {
    const detail = await selectMember(canvasElement, /Lucía Pérez/);
    await expect(await detail.findByText("Editar la organización")).toBeVisible();
    await expect(detail.queryByText("organizations.update")).toBeNull();
    await userEvent.click(detail.getByRole("button", { name: "Cambiar rol" }));
    await userEvent.click(detail.getByRole("combobox", { name: "Cambiar rol" }));
    await userEvent.click(
      await within(canvasElement.ownerDocument.body).findByRole("option", { name: "Staff" }),
    );
    await userEvent.click(detail.getByRole("button", { name: "Guardar rol" }));
    await waitFor(() =>
      expect(within(canvasElement.ownerDocument.body).getByText("Rol actualizado")).toBeVisible(),
    );
  },
};

async function openGrants(canvasElement: HTMLElement) {
  const detail = await selectMember(canvasElement, /Lucía Pérez/);
  return within(await detail.findByRole("region", { name: "Permisos específicos" }));
}

async function grantDisputeResolution(canvasElement: HTMLElement) {
  const grants = await openGrants(canvasElement);
  await userEvent.click(grants.getByRole("button", { name: "Otorgar permiso" }));
  await userEvent.click(await grants.findByRole("combobox", { name: "Permiso" }));
  await userEvent.click(
    await within(canvasElement.ownerDocument.body).findByRole("option", {
      name: "Aprobar resultados y resolver disputas",
    }),
  );
  await userEvent.click(grants.getByRole("button", { name: "Otorgar permiso" }));
  return grants;
}

export const GrantsByScope: Story = {
  args: { canManageGrants: true },
  play: async ({ canvasElement }) => {
    const grants = await openGrants(canvasElement);
    await expect(await grants.findByRole("heading", { name: "Liga Apertura" })).toBeVisible();
    await expect(grants.getByRole("heading", { name: "Organización" })).toBeVisible();
    await expect(grants.getByText("Aprobar resultados y resolver disputas")).toBeVisible();
    await userEvent.click(grants.getByRole("button", { name: "Otorgar permiso" }));
    await expect(grants.getByRole("combobox", { name: "Ámbito" })).toHaveTextContent(
      "Liga Apertura",
    );
  },
};

export const GrantsByScopeEnglish: Story = {
  args: { canManageGrants: true, locale: "en" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const members = within(await canvas.findByRole("region", { name: "Members" }));
    await userEvent.click(await members.findByRole("button", { name: /Lucía Pérez/ }));
    await expect(await canvas.findByText("Approve results and resolve disputes")).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "Organization" })).toBeVisible();
  },
};

export const GrantPermission: Story = {
  args: { canManageGrants: true, grants: "empty" },
  play: async ({ canvasElement }) => {
    const grants = await openGrants(canvasElement);
    await expect(await grants.findByText("Sin permisos delegados")).toBeVisible();
    await grantDisputeResolution(canvasElement);
    await waitFor(() =>
      expect(within(canvasElement.ownerDocument.body).getByText("Permiso otorgado")).toBeVisible(),
    );
    await expect(
      await grants.findByRole("button", {
        name: "Revocar «Aprobar resultados y resolver disputas» en Liga Apertura",
      }),
    ).toBeVisible();
  },
};

export const GrantPending: Story = {
  args: { canManageGrants: true, grantWrite: "pending" },
  play: async ({ canvasElement }) => {
    const grants = await grantDisputeResolution(canvasElement);
    await expect(await grants.findByRole("button", { name: "Otorgando…" })).toBeDisabled();
  },
};

export const GrantForbidden: Story = {
  args: { canManageGrants: true, grantWrite: "forbidden" },
  play: async ({ canvasElement }) => {
    const grants = await grantDisputeResolution(canvasElement);
    await expect(
      await grants.findByText("No tienes autoridad para delegar este permiso en este ámbito."),
    ).toBeVisible();
  },
};

export const GrantStaffLimit: Story = {
  args: { canManageGrants: true, grantWrite: "staffLimit" },
  play: async ({ canvasElement }) => {
    const grants = await grantDisputeResolution(canvasElement);
    await expect(await grants.findByText(/Tu plan no admite más staff/)).toBeVisible();
  },
};

export const RevokeGrant: Story = {
  args: { canManageGrants: true },
  play: async ({ canvasElement }) => {
    const grants = await openGrants(canvasElement);
    await userEvent.click(
      await grants.findByRole("button", {
        name: "Revocar «Aprobar resultados y resolver disputas» en Liga Apertura",
      }),
    );
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole("alertdialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Revocar permiso" }));
    await waitFor(() =>
      expect(within(canvasElement.ownerDocument.body).getByText("Permiso revocado")).toBeVisible(),
    );
  },
};

export const GrantsLoading: Story = {
  args: { canManageGrants: true, grantsLoad: "pending" },
  play: async ({ canvasElement }) => {
    const grants = await openGrants(canvasElement);
    await expect(await grants.findByText("Cargando permisos específicos…")).toBeVisible();
  },
};

export const GrantsError: Story = {
  args: { canManageGrants: true, grantsLoad: "error" },
  play: async ({ canvasElement }) => {
    const grants = await openGrants(canvasElement);
    await expect(
      await grants.findByText("No pudimos cargar los permisos específicos."),
    ).toBeVisible();
    await expect(grants.getByRole("button", { name: "Reintentar" })).toBeVisible();
  },
};

export const LastOrganizerProtected: Story = {
  args: { canManageRoles: true, roleChange: "lastOrganizer" },
  play: async ({ canvasElement }) => {
    const detail = await selectMember(canvasElement, /Ana Torres/);
    await userEvent.click(detail.getByRole("button", { name: "Cambiar rol" }));
    await userEvent.click(detail.getByRole("combobox", { name: "Cambiar rol" }));
    await userEvent.click(
      await within(canvasElement.ownerDocument.body).findByRole("option", { name: "Miembro" }),
    );
    await userEvent.click(detail.getByRole("button", { name: "Guardar rol" }));
    await expect(
      await detail.findByText(/La organización necesita al menos un organizador/),
    ).toBeVisible();
  },
};

export const LoadingAccess: Story = {
  args: { accessLoading: true },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByRole("button", { name: "Invitar miembro" }),
    ).toBeDisabled();
  },
};

export const WithoutInvitationPermission: Story = {
  args: { canInvite: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("heading", { name: "Miembros y roles" })).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Invitar miembro" })).toBeNull();
  },
};

async function openInvitation(canvasElement: HTMLElement) {
  await userEvent.click(
    await within(canvasElement).findByRole("button", { name: "Invitar miembro" }),
  );
  const dialog = await within(canvasElement.ownerDocument.body).findByRole("dialog");
  await waitFor(() => expect(dialog).toBeVisible());
  return within(dialog);
}

export const CreateInvitation: Story = {
  play: async ({ canvasElement }) => {
    const dialog = await openInvitation(canvasElement);
    await waitFor(() =>
      expect(dialog.getByRole("combobox", { name: "Rol en la organización" })).toBeVisible(),
    );
    await userEvent.click(dialog.getByRole("button", { name: "Generar enlace" }));
    await expect(
      await dialog.findByText(
        "Invitación #2C9F41 creada. La verás con esa referencia en Invitaciones.",
      ),
    ).toBeVisible();
    await expect(dialog.getByRole("textbox", { name: "Enlace de invitación" })).toHaveValue(
      `${window.location.origin}/invitations/accept/organization-story-token`,
    );
    await expect(dialog.getByRole("button", { name: "Copiar enlace" })).toBeEnabled();
    await userEvent.click(dialog.getByRole("button", { name: "Listo" }));
    await waitFor(() =>
      expect(within(canvasElement).getByRole("button", { name: "Invitar miembro" })).toHaveFocus(),
    );
  },
};

export const CreatingInvitation: Story = {
  args: { creation: "pending" },
  play: async ({ canvasElement }) => {
    const dialog = await openInvitation(canvasElement);
    await userEvent.click(dialog.getByRole("button", { name: "Generar enlace" }));
    await expect(await dialog.findByRole("button", { name: "Generando enlace…" })).toBeDisabled();
  },
};

export const InvitationFailed: Story = {
  args: { creation: "error" },
  play: async ({ canvasElement }) => {
    const dialog = await openInvitation(canvasElement);
    await userEvent.click(dialog.getByRole("button", { name: "Generar enlace" }));
    await expect(
      await dialog.findByText("No pudimos crear la invitación. Inténtalo de nuevo."),
    ).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Generar enlace" })).toBeEnabled();
  },
};

export const SelectMember: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("region", { name: "Detalle del miembro" })).toBeNull();
    const member = within(await canvas.findByRole("region", { name: "Miembros" })).getByRole(
      "button",
      {
        name: /Lucía Pérez/,
      },
    );
    await userEvent.click(member);
    const detail = within(await canvas.findByRole("region", { name: "Detalle del miembro" }));
    await expect(member).toHaveAttribute("aria-expanded", "true");
    await expect(detail.getByRole("heading", { name: "Accesos a competiciones" })).toBeVisible();
    await expect(within(member).getByText("lucia@example.com")).toBeVisible();
    await expect(detail.getByText("Liga Apertura")).toBeVisible();
    await expect(detail.getByText("Capitán")).toBeVisible();
    await expect(detail.getByText("Copa Futrob")).toBeVisible();
    await expect(detail.getByText("Jugador")).toBeVisible();
  },
};

export const SelectWithKeyboard: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const members = within(await canvas.findByRole("region", { name: "Miembros" }));
    const row = members.getByRole("button", { name: /Lucía Pérez/ });
    row.focus();
    await userEvent.keyboard("{Enter}");
    await expect(row).toHaveAttribute("aria-expanded", "true");
    const detail = within(await canvas.findByRole("region", { name: "Detalle del miembro" }));
    await expect(detail.getByRole("heading", { name: "Accesos a competiciones" })).toBeVisible();
  },
};

export const SearchAndClear: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const members = within(await canvas.findByRole("region", { name: "Miembros" }));
    const search = members.getByRole("searchbox", { name: "Buscar miembros" });
    await userEvent.type(search, "lucia");
    await expect(members.getByRole("button", { name: /Lucía Pérez/ })).toBeVisible();
    await expect(members.queryByRole("button", { name: /Ana Torres/ })).toBeNull();
    await userEvent.clear(search);
    await userEvent.type(search, "Sin coincidencias");
    await expect(members.getByRole("heading", { name: "No hay coincidencias" })).toBeVisible();
    await expect(members.getByRole("combobox", { name: "Rol" })).toBeVisible();
    await userEvent.click(members.getByRole("button", { name: "Limpiar filtros" }));
    await expect(search).toHaveValue("");
    await expect(members.getByRole("button", { name: /Ana Torres/ })).toBeVisible();
    await expect(members.getAllByRole("heading", { level: 2 })).toHaveLength(3);
  },
};

export const FilterRoles: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const members = within(await canvas.findByRole("region", { name: "Miembros" }));
    await userEvent.click(members.getByRole("combobox", { name: "Rol" }));
    await userEvent.click(
      await within(canvasElement.ownerDocument.body).findByRole("option", {
        name: "Staff",
      }),
    );
    await expect(members.getByRole("button", { name: /Marcos Díaz/ })).toBeVisible();
    await expect(members.queryByRole("button", { name: /Ana Torres/ })).toBeNull();
    await expect(members.getAllByRole("heading", { level: 2 })).toHaveLength(1);
  },
};

export const MemberWithoutEmail: Story = {
  play: async ({ canvasElement }) => {
    const detail = await selectMember(canvasElement, /Diego Rojas/);
    await expect(
      within(canvasElement).getByRole("button", { name: /Diego Rojas/ }),
    ).toHaveTextContent("Correo no disponible");
    await expect(detail.getByText("Sin accesos asignados")).toBeVisible();

    await expect(detail.getByText(/Fecha no disponible/)).toBeVisible();
  },
};

export const LoadingSections: Story = {
  args: { membersState: "loading", invitationsState: "loading" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByText("Cargando miembros…")).toBeVisible());
    await userEvent.click(canvas.getByRole("tab", { name: "Invitaciones" }));
    await waitFor(() => expect(canvas.getByText("Cargando invitaciones…")).toBeVisible());
    await expect(canvas.queryByText("No hay miembros para mostrar")).toBeNull();
  },
};

export const EmptySections: Story = { args: { membersState: "empty", invitationsState: "empty" } };
export const AccessDenied: Story = {
  args: {
    canInvite: false,
    canReadAudit: false,
    membersState: "denied",
    invitationsState: "denied",
  },
};
export const DataUnavailable: Story = {
  args: { membersState: "unavailable", invitationsState: "unavailable" },
};

export const MembersError: Story = {
  args: { membersState: "error" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const members = within(await canvas.findByRole("region", { name: "Miembros" }));
    await expect(members.getByText("No se pudo cargar el listado de miembros.")).toBeVisible();

    await userEvent.click(members.getByRole("button", { name: "Reintentar" }));
    await expect(members.getByRole("button", { name: /Ana Torres/ })).toBeVisible();
    await userEvent.click(canvas.getByRole("tab", { name: "Invitaciones" }));
    await expect(canvas.getByRole("cell", { name: /sofia@example.com/ })).toBeVisible();
  },
};
export const InvitationsError: Story = {
  args: { invitationsState: "error" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(
      within(await canvas.findByRole("region", { name: "Miembros" })).getByRole("button", {
        name: /Ana Torres/,
      }),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("tab", { name: "Invitaciones" }));
    const invitations = within(await canvas.findByRole("region", { name: "Invitaciones" }));
    await userEvent.click(invitations.getByRole("button", { name: "Reintentar" }));
    await expect(invitations.getByRole("row", { name: /sofia@example.com/ })).toBeVisible();
  },
};

export const InvitationsFilteredEmpty: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByRole("tab", { name: "Invitaciones" }));
    const invitations = within(
      await within(canvasElement).findByRole("region", { name: "Invitaciones" }),
    );
    await userEvent.click(invitations.getByRole("radio", { name: "Aceptadas" }));
    await expect(
      invitations.getByRole("heading", { name: "No hay invitaciones en «Aceptadas»" }),
    ).toBeVisible();
    await userEvent.click(invitations.getByRole("button", { name: "Ver pendientes" }));
    await expect(invitations.getByRole("radio", { name: "Pendientes" })).toBeChecked();
  },
};

export const RevokeInvitation: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByRole("tab", { name: "Invitaciones" }));
    const invitations = within(
      await within(canvasElement).findByRole("region", { name: "Invitaciones" }),
    );
    await userEvent.click(
      invitations.getByRole("button", {
        name: /^Revocar la invitación #\w+ de sofia@example.com$/,
      }),
    );
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole("alertdialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Revocar invitación" }));
    await expect(await invitations.findByText("Invitación revocada.")).toBeVisible();
    await expect(invitations.queryByRole("row", { name: /sofia@example.com/ })).toBeNull();
    await userEvent.click(invitations.getByRole("radio", { name: "Revocadas" }));
    await expect(invitations.getByRole("row", { name: /sofia@example.com/ })).toBeVisible();
  },
};

export const RevokeAlreadyDecided: Story = {
  args: { revoke: "alreadyDecided" },
  play: async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByRole("tab", { name: "Invitaciones" }));
    const invitations = within(
      await within(canvasElement).findByRole("region", { name: "Invitaciones" }),
    );
    await userEvent.click(
      invitations.getByRole("button", { name: /^Revocar la invitación #\w+ de Enlace$/ }),
    );
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole("alertdialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Revocar invitación" }));
    const failure = await dialog.findByText(/ya se aceptó o caducó/);
    await waitFor(() => expect(failure).toBeVisible());
  },
};

export const WithoutInvitationManagement: Story = {
  args: { canInvite: false, invitationsState: "hidden", canReadAudit: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("region", { name: "Miembros" })).toBeVisible();
    await expect(canvas.queryByRole("region", { name: "Invitaciones" })).toBeNull();
    await expect(canvas.queryByText("Ver auditoría")).toBeNull();
  },
};

export const RefreshErrorWithData: Story = {
  args: { membersState: "refreshError" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const members = within(await canvas.findByRole("region", { name: "Miembros" }));
    await expect(members.getByRole("button", { name: /Lucía Pérez/ })).toBeVisible();
    const warning = members.getByRole("alert");
    await expect(warning).toHaveAttribute("data-variant", "warning");
    await expect(warning).toHaveTextContent("Se muestran los últimos datos disponibles.");
    await userEvent.click(within(warning).getByRole("button", { name: "Reintentar" }));
    await expect(
      members.queryByText(
        "No se pudo actualizar esta sección. Se muestran los últimos datos disponibles.",
      ),
    ).toBeNull();
    await expect(members.getByRole("button", { name: /Lucía Pérez/ })).toBeVisible();
  },
};

export const RefreshingWithData: Story = { args: { membersState: "refreshing" } };

export const RestrictedAccess: Story = {
  args: { restrictedAccess: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const members = within(await canvas.findByRole("region", { name: "Miembros" }));
    await userEvent.click(members.getByRole("button", { name: /Marcos Díaz/ }));
    const detail = within(await canvas.findByRole("region", { name: "Detalle del miembro" }));
    await expect(detail.getByText("Acceso heredado con restricciones")).toBeVisible();
    await expect(detail.getByText("Sin permiso de lectura")).toBeVisible();
    await expect(detail.getByText("Acceso autorizado")).toBeVisible();
    await expect(detail.getByText("Subcapitán")).toBeVisible();
    await expect(detail.queryByText("Todas las competiciones")).toBeNull();
  },
};
