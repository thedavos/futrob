import { createContext, useContext, useState, type ComponentProps, type ReactNode } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { Button, applyStyles } from "@futrob/ui";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { LiveStatusRegion } from "@/shared/presentation/live-status-region.tsx";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { ProfileEditor } from "./profile-editor.tsx";
import { SettingsDialog } from "./settings-dialog.tsx";
import { PlayerProfilePageView } from "./player-profile-page.tsx";
import { readyPlayerProfileFixture } from "@/modules/teams/presentation/player-story-fixtures.ts";
import { PlayerStoryShell } from "@/modules/teams/presentation/player-story-shell.tsx";
import type { AccountDeletionStatusDto } from "@futrob/api-contracts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import type { AccountAuth } from "./account-auth.ts";
import type { AccountSection } from "./settings-dialog.tsx";
import type { ProfileStates } from "./profile-content.tsx";
import { styles } from "./account.styles.ts";

const READY_DELETION: AccountDeletionStatusDto = {
  deletion: { status: "active" },
  blockers: [],
};

const BLOCKED_DELETION: AccountDeletionStatusDto = {
  deletion: { status: "active" },
  blockers: [
    { kind: "player-subscription" },
    {
      kind: "sole-organizer",
      organizationId: "org-norte",
      organizationName: "Liga Norte",
    },
    {
      kind: "active-captain",
      competitionId: "comp-apertura",
      competitionName: "Apertura 2026",
      teamId: "team-halcones",
      teamName: "Halcones FC",
    },
  ],
};

/** Better Auth stand-in: this browser and a phone, so the sessions panel has both rows. */
const storyAuth: Partial<AccountAuth> = {
  getSession: async () => ({
    data: { session: { id: "s-this" }, user: { email: "alex@example.test" } },
    error: null,
  }),
  listSessions: async () => ({
    data: [
      {
        id: "s-this",
        token: "t-this",
        createdAt: "2026-11-01T10:00:00.000Z",
        updatedAt: "2026-11-09T10:00:00.000Z",
        expiresAt: "2026-12-01T10:00:00.000Z",
        userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/130.0 Safari/537.36",
      },
      {
        id: "s-phone",
        token: "t-phone",
        createdAt: "2026-11-02T10:00:00.000Z",
        updatedAt: "2026-11-08T10:00:00.000Z",
        expiresAt: "2026-12-02T10:00:00.000Z",
        userAgent: "okhttp/4.12.0",
      },
    ],
    error: null,
  }),
  revokeSession: async () => ({ error: null }),
  revokeOtherSessions: async () => ({ error: null }),
  changeEmail: async () => ({ error: null }),
  changePassword: async () => ({ error: { message: "Story password rejected" } }),
};

type EmailPreferencesState = "ready" | "loading" | "error";

function Frame({
  children,
  locale = "es",
  deletion = READY_DELETION,
  emailPreferences = "ready",
}: {
  children: ReactNode;
  locale?: Locale;
  deletion?: AccountDeletionStatusDto;
  emailPreferences?: EmailPreferencesState;
}) {
  const [client] = useState(() => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { staleTime: Infinity, retry: false },
        mutations: { retry: false },
      },
    });
    queryClient.setQueryData(queryKeys.identity.accountDeletion(), deletion);
    queryClient.setQueryData(queryKeys.identity.preferences(), { sidebarLayout: "navigation" });
    // Otherwise the query asks the API, which the story stubs as pending or failing.
    if (emailPreferences === "ready") {
      queryClient.setQueryData(queryKeys.notifications.emailPreferences(), {
        locale,
        nonCriticalEmail: true,
      });
    }
    return queryClient;
  });
  return (
    <QueryClientProvider client={client}>
      <I18nProvider initialLocale={locale} persistLocale={async () => undefined}>
        <div {...applyStyles(styles.page)}>{children}</div>
      </I18nProvider>
    </QueryClientProvider>
  );
}

/** Profile links need a router; its root renders the story whatever the path. */
const StoryContent = createContext<ReactNode>(null);

function StoryRoot() {
  return <>{useContext(StoryContent)}</>;
}

function StoryRouter({ children }: { children: ReactNode }) {
  const [router] = useState(() =>
    createRouter({
      routeTree: createRootRoute({ component: StoryRoot }),
      history: createMemoryHistory({ initialEntries: ["/player/matches?tab=all"] }),
    }),
  );
  return (
    <StoryContent value={children}>
      <RouterProvider router={router} />
    </StoryContent>
  );
}

const readyIdentity = {
  status: "ready" as const,
  user: { name: "Alex García", email: "alex@example.test" },
  save: async () => undefined,
};

const readyAccounts = {
  status: "ready" as const,
  items: readyPlayerProfileFixture().gameAccounts,
};

const readyProfile: ProfileStates = { identity: readyIdentity, accounts: readyAccounts };

function SettingsExample({
  locale = "es",
  deletion,
  emailPreferences,
  initialSection,
  profile = readyProfile,
}: {
  locale?: Locale;
  deletion?: AccountDeletionStatusDto;
  emailPreferences?: EmailPreferencesState;
  initialSection?: AccountSection;
  profile?: ProfileStates;
}) {
  return (
    <Frame deletion={deletion} emailPreferences={emailPreferences} locale={locale}>
      <LiveStatusRegion />
      <StoryRouter>
        <SettingsStage initialSection={initialSection} profile={profile} />
      </StoryRouter>
    </Frame>
  );
}

function SettingsStage({
  initialSection,
  profile,
}: {
  initialSection?: AccountSection;
  profile: ProfileStates;
}) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Cuenta</Button>
      <SettingsDialog
        auth={storyAuth}
        contextLabel="Espacio personal"
        initialSection={initialSection}
        onOpenChange={setOpen}
        open={open}
        profile={profile}
      />
    </>
  );
}

const meta = {
  title: "Product/Account",
  parameters: { layout: "padded" },
  render: () => (
    <Frame>
      <ProfileEditor
        identity={{ name: "Alex García", email: "alex@example.test" }}
        save={async () => undefined}
      />
    </Frame>
  ),
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Playground: Story = {};
export const SaveError: Story = {
  render: () => (
    <Frame>
      <ProfileEditor
        identity={{ name: "Alex García", email: "alex@example.test" }}
        save={async () => {
          throw new Error("Unavailable");
        }}
      />
    </Frame>
  ),
};
const PROFILE_STORY_STATE = {
  profile: readyPlayerProfileFixture(),
  teams: { teams: [], activeRosterMembershipId: null },
  rosterInvitations: { invitations: [] },
  addGameAccount: "success" as const,
  setActiveTeam: "success" as const,
  acceptRosterInvitation: "success" as const,
  respondToRosterInvitation: "success" as const,
};

function ProfilePageExample({
  identity,
  accounts,
}: {
  identity: ComponentProps<typeof PlayerProfilePageView>["identity"];
  accounts: ComponentProps<typeof PlayerProfilePageView>["accounts"];
}) {
  return (
    <>
      <LiveStatusRegion />
      <PlayerStoryShell
        initialPath="/player/profile"
        routes={[
          {
            path: "/player/profile",
            component: () => <PlayerProfilePageView accounts={accounts} identity={identity} />,
          },
          { path: "/player/game-accounts", component: () => <p>Datos de juego</p> },
          { path: "/player/statistics", component: () => <p>Mis estadísticas</p> },
        ]}
        state={PROFILE_STORY_STATE}
      />
    </>
  );
}

async function expectProfileChrome(canvas: ReturnType<typeof within>) {
  await expect(canvas.findByRole("heading", { name: "Mi perfil" })).resolves.toBeVisible();
  await expect(
    canvas.findByRole("heading", { name: "Cuentas EA vinculadas" }),
  ).resolves.toBeVisible();
  await expect(canvas.getByRole("link", { name: "Gestionar datos de juego" })).toBeVisible();
  await expect(canvas.getByRole("link", { name: "Ver mis estadísticas" })).toBeVisible();
}

async function expectLoadingAnnouncement(
  canvas: ReturnType<typeof within>,
  canvasElement: HTMLElement,
  busyCount: number,
) {
  const status = await canvas.findByRole("status", { name: "Cargando tu perfil…" });
  await expect(status.closest("[aria-busy='true']")).toBeNull();
  await expect(canvasElement.querySelectorAll("[aria-busy='true']")).toHaveLength(busyCount);
}

function expectNoHorizontalOverflow(canvasElement: HTMLElement) {
  const { documentElement } = canvasElement.ownerDocument;
  expect(documentElement.scrollWidth).toBeLessThanOrEqual(documentElement.clientWidth);
}

function expectViewportWidth(canvasElement: HTMLElement, width: number) {
  expect(canvasElement.ownerDocument.defaultView?.innerWidth).toBe(width);
}

const phone390 = {
  viewport: {
    options: {
      iphone12: {
        name: "iPhone 12",
        styles: { width: "390px", height: "844px" },
        type: "mobile",
      },
    },
  },
};

const phone320 = {
  viewport: {
    options: {
      iphone5: {
        name: "iPhone 5/SE",
        styles: { width: "320px", height: "568px" },
        type: "mobile",
      },
    },
  },
};

function expectSkeletonBones(canvasElement: HTMLElement) {
  const bones = canvasElement.querySelectorAll("[data-slot='skeleton']");
  expect(bones.length).toBeGreaterThan(0);
  for (const bone of bones) {
    expect(bone).toHaveAttribute("aria-hidden", "true");
  }
}

export const ProfilePage: Story = {
  name: "Profile",
  parameters: { layout: "fullscreen" },
  render: () => <ProfilePageExample accounts={readyAccounts} identity={readyIdentity} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expectProfileChrome(canvas);
    await expect(canvas.findByRole("heading", { name: "Alex García" })).resolves.toBeVisible();
    await expect(canvas.getByText("alex@example.test")).toBeVisible();
    await expect(canvas.getByText("davos282")).toBeVisible();
    await expect(canvas.getByText("davos.pc")).toBeVisible();
    await expect(canvas.queryByRole("status", { name: "Cargando tu perfil…" })).toBeNull();
  },
};

export const ProfilePageMobile: Story = {
  name: "Profile · 390",
  parameters: { layout: "fullscreen", ...phone390 },
  globals: { viewport: { value: "iphone12", isRotated: false } },
  render: () => <ProfilePageExample accounts={readyAccounts} identity={readyIdentity} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expectViewportWidth(canvasElement, 390);
    await expectProfileChrome(canvas);
    await expect(canvas.findByRole("button", { name: "Editar nombre" })).resolves.toBeVisible();
    await expect(canvas.getByText("davos282")).toBeVisible();
    expectNoHorizontalOverflow(canvasElement);
  },
};

export const Loading: Story = {
  name: "Cargando",
  parameters: { layout: "fullscreen" },
  render: () => (
    <ProfilePageExample accounts={{ status: "pending" }} identity={{ status: "pending" }} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expectProfileChrome(canvas);
    await expectLoadingAnnouncement(canvas, canvasElement, 2);
    expectSkeletonBones(canvasElement);
    await expect(canvas.queryByLabelText("Nombre visible")).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Guardar" })).toBeNull();
    await expect(canvas.queryByText("davos282")).toBeNull();
    await userEvent.tab();
    await expect(canvasElement.ownerDocument.activeElement).not.toHaveAttribute(
      "data-slot",
      "skeleton",
    );
  },
};

export const LoadingMobile: Story = {
  name: "Cargando · 390",
  parameters: { layout: "fullscreen", ...phone390 },
  globals: { viewport: { value: "iphone12", isRotated: false } },
  render: () => (
    <ProfilePageExample accounts={{ status: "pending" }} identity={{ status: "pending" }} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expectViewportWidth(canvasElement, 390);
    await expectProfileChrome(canvas);
    await expectLoadingAnnouncement(canvas, canvasElement, 2);
    expectSkeletonBones(canvasElement);
    expectNoHorizontalOverflow(canvasElement);
  },
};

export const LoadingNarrow: Story = {
  name: "Cargando · 320",
  parameters: { layout: "fullscreen", ...phone320 },
  globals: { viewport: { value: "iphone5", isRotated: false } },
  render: () => (
    <ProfilePageExample accounts={{ status: "pending" }} identity={{ status: "pending" }} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expectViewportWidth(canvasElement, 320);
    await expectProfileChrome(canvas);
    await expectLoadingAnnouncement(canvas, canvasElement, 2);
    expectSkeletonBones(canvasElement);
    expectNoHorizontalOverflow(canvasElement);
  },
};

export const IdentityLoading: Story = {
  name: "Identidad cargando, cuentas listas",
  parameters: { layout: "fullscreen" },
  render: () => <ProfilePageExample accounts={readyAccounts} identity={{ status: "pending" }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expectProfileChrome(canvas);
    await expectLoadingAnnouncement(canvas, canvasElement, 1);
    expectSkeletonBones(canvasElement);
    await expect(canvas.queryByLabelText("Nombre visible")).toBeNull();
    await expect(canvas.findByText("davos282")).resolves.toBeVisible();
    await expect(canvas.getByText("davos.pc")).toBeVisible();
  },
};

export const AccountsLoading: Story = {
  name: "Cuentas cargando, identidad lista",
  parameters: { layout: "fullscreen" },
  render: () => <ProfilePageExample accounts={{ status: "pending" }} identity={readyIdentity} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expectProfileChrome(canvas);
    await expectLoadingAnnouncement(canvas, canvasElement, 1);
    expectSkeletonBones(canvasElement);
    await expect(canvas.findByRole("heading", { name: "Alex García" })).resolves.toBeVisible();
    await expect(canvas.queryByText("davos282")).toBeNull();
  },
};

/* Account dialog: a rail beside the section from md, a bottom sheet with scrolling tabs below. */

const SECTION_TABS = ["Perfil", "Preferencias", "Seguridad", "Sesiones", "Eliminar cuenta"];

const phone360 = {
  viewport: {
    options: {
      galaxyS20: {
        name: "Galaxy S20",
        styles: { width: "360px", height: "800px" },
        type: "mobile",
      },
    },
  },
};

async function accountDialog(canvasElement: HTMLElement, name = "Cuenta") {
  const dialog = await within(canvasElement.ownerDocument.body).findByRole("dialog", { name });
  // Visibility checks wait for the opening transition to finish.
  const view = canvasElement.ownerDocument.defaultView!;
  await waitFor(() => expect(view.getComputedStyle(dialog).opacity).toBe("1"));
  return { dialog, scope: within(dialog) };
}

/** Five tabs, the popup without a border and one close control: the corner ×. */
async function expectAccountChrome(canvasElement: HTMLElement, section: string) {
  const { dialog, scope } = await accountDialog(canvasElement);
  await expect(scope.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(SECTION_TABS);
  await expect(scope.getByRole("tab", { name: section })).toHaveAttribute("aria-selected", "true");
  await expect(scope.getAllByRole("button", { name: "Cerrar" })).toHaveLength(1);
  await expect(
    canvasElement.ownerDocument.defaultView?.getComputedStyle(dialog).borderTopWidth,
  ).toBe("0px");
  return { dialog, scope };
}

function expectBottomSheet(dialog: HTMLElement, width: number) {
  const view = dialog.ownerDocument.defaultView!;
  expect(view.innerWidth).toBe(width);
  const rect = dialog.getBoundingClientRect();
  expect(Math.round(rect.width)).toBe(width);
  expect(Math.round(rect.bottom)).toBe(view.innerHeight);
  expect(rect.height).toBeLessThanOrEqual(view.innerHeight * 0.85 + 1);
}

function expectTouchTabs(scope: ReturnType<typeof within>) {
  for (const tab of scope.getAllByRole("tab")) {
    expect(tab.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  }
}

/** Answers one API request the story makes; everything else goes to the real fetch. */
function stubApi(
  method: "GET" | "PUT",
  path: string,
  answer: (body: unknown) => Promise<Response>,
) {
  return () => {
    const original = window.fetch;
    window.fetch = async (input, init) => {
      if ((init?.method ?? "GET") === method && String(input).includes(path)) {
        return answer(init?.body ? JSON.parse(String(init.body)) : undefined);
      }
      return original(input, init);
    };
    return () => {
      window.fetch = original;
    };
  };
}

const EMAIL_PREFERENCES_PATH = "/notifications/email-preferences";

export const Settings: Story = {
  name: "Account · Preferencias",
  parameters: { layout: "fullscreen" },
  render: () => <SettingsExample />,
  play: async ({ canvasElement }) => {
    const { scope } = await expectAccountChrome(canvasElement, "Preferencias");
    await expect(scope.getByText("Personal")).toBeVisible();
    await expect(scope.getByText("Espacio personal")).toBeVisible();
    await expect(scope.getByRole("combobox", { name: "Idioma" })).toHaveTextContent("Español");
    const layout = scope.getByRole("radiogroup", { name: "Barra lateral" });
    await expect(within(layout).getByRole("radio", { name: "Navegación" })).toBeChecked();
    await expect(
      scope.getByRole("switch", { name: "Avisos informativos por email" }),
    ).toBeChecked();
    await expect(scope.getByText(/Los avisos críticos y las acciones pendientes/)).toBeVisible();
  },
};

export const SettingsFocus: Story = {
  name: "Account · foco al cambiar de sección",
  parameters: { layout: "fullscreen" },
  render: () => <SettingsExample />,
  play: async ({ canvasElement }) => {
    const { scope } = await expectAccountChrome(canvasElement, "Preferencias");
    const preferences = scope.getByRole("tab", { name: "Preferencias" });
    const security = scope.getByRole("tab", { name: "Seguridad" });
    preferences.focus();
    await userEvent.keyboard("{ArrowDown}");
    await expect(security).toHaveFocus();
    await expect(preferences).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{Enter}");
    await expect(scope.getByRole("tabpanel", { name: "Seguridad" })).toHaveFocus();

    await userEvent.click(preferences);
    await userEvent.click(security);
    await expect(scope.getByRole("tabpanel", { name: "Seguridad" })).toHaveFocus();
  },
};

export const SettingsProfile: Story = {
  name: "Account · Perfil",
  parameters: { layout: "fullscreen" },
  render: () => <SettingsExample initialSection="profile" />,
  play: async ({ canvasElement }) => {
    const { scope } = await expectAccountChrome(canvasElement, "Perfil");
    await expect(scope.getByRole("heading", { name: "Alex García" })).toBeVisible();
    await expect(scope.getByRole("heading", { name: "Cuentas EA vinculadas" })).toBeVisible();
    await expect(scope.getByText("davos282")).toBeVisible();
    for (const name of ["Gestionar datos de juego", "Ver mis estadísticas"]) {
      const link = scope.getByRole("link", { name });
      await expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    }
  },
};

export const SettingsProfileLoading: Story = {
  name: "Account · Perfil cargando",
  parameters: { layout: "fullscreen" },
  beforeEach: stubApi("GET", EMAIL_PREFERENCES_PATH, () => new Promise<Response>(() => undefined)),
  render: () => (
    <SettingsExample
      emailPreferences="loading"
      initialSection="profile"
      profile={{ identity: { status: "pending" }, accounts: { status: "pending" } }}
    />
  ),
  play: async ({ canvasElement }) => {
    const { scope } = await expectAccountChrome(canvasElement, "Perfil");
    await expect(scope.queryByLabelText("Nombre visible")).toBeNull();
    await expect(
      within(canvasElement.ownerDocument.body).findByRole("status", {
        name: "Cargando tu perfil…",
      }),
    ).resolves.toBeInTheDocument();
    await userEvent.click(scope.getByRole("tab", { name: "Preferencias" }));
    await expect(
      scope.getByRole("switch", { name: "Avisos informativos por email" }),
    ).toHaveAttribute("data-disabled");
    await waitFor(() => expect(scope.getByText(/Cargando…/)).toBeVisible());
  },
};

export const SettingsProfileError: Story = {
  name: "Account · Perfil con error",
  parameters: { layout: "fullscreen" },
  render: () => (
    <SettingsExample
      initialSection="profile"
      profile={{
        identity: { status: "error" },
        accounts: { status: "error", retry: () => undefined },
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    const { scope } = await expectAccountChrome(canvasElement, "Perfil");
    await expect(scope.getByText("No pudimos cargar tus cuentas de juego.")).toBeVisible();
    await expect(scope.getByRole("button", { name: "Reintentar" })).toBeVisible();
    await expect(
      scope.getByText("No pudimos cargar tu cuenta. Vuelve a intentarlo."),
    ).toBeVisible();
  },
};

export const SettingsProfileEmpty: Story = {
  name: "Account · Perfil sin cuentas",
  parameters: { layout: "fullscreen" },
  render: () => (
    <SettingsExample
      initialSection="profile"
      profile={{ identity: readyIdentity, accounts: { status: "ready", items: [] } }}
    />
  ),
  play: async ({ canvasElement }) => {
    const { scope } = await expectAccountChrome(canvasElement, "Perfil");
    await expect(scope.getByRole("link", { name: "Añadir cuenta" })).toHaveAttribute(
      "href",
      "/player/game-accounts",
    );
    await expect(scope.getByText("Todavía no has añadido una cuenta de juego.")).toBeVisible();
  },
};

export const SettingsSaved: Story = {
  name: "Account · avisos guardados",
  parameters: { layout: "fullscreen" },
  beforeEach: stubApi("PUT", EMAIL_PREFERENCES_PATH, async (body) => Response.json(body)),
  render: () => <SettingsExample />,
  play: async ({ canvasElement }) => {
    const { scope } = await expectAccountChrome(canvasElement, "Preferencias");
    const notices = scope.getByRole("switch", { name: "Avisos informativos por email" });
    await userEvent.click(notices);
    await expect(await scope.findByText("Guardado.")).toBeVisible();
    await expect(notices).not.toBeChecked();
    await expect(notices).toHaveFocus();
  },
};

export const SettingsSaveError: Story = {
  name: "Account · barra lateral sin guardar",
  parameters: { layout: "fullscreen" },
  beforeEach: stubApi("PUT", "/identity/preferences", async () =>
    Response.json({ code: "api.internal" }, { status: 500 }),
  ),
  render: () => <SettingsExample />,
  play: async ({ canvasElement }) => {
    const { scope } = await expectAccountChrome(canvasElement, "Preferencias");
    await userEvent.click(scope.getByRole("radio", { name: "Con pendientes" }));
    await expect(await scope.findByRole("alert")).toHaveTextContent("Sigue la anterior");
    await expect(scope.getByRole("radio", { name: "Navegación" })).toBeChecked();
  },
};

export const SettingsNoticesUnavailable: Story = {
  name: "Account · avisos no disponibles",
  parameters: { layout: "fullscreen" },
  beforeEach: stubApi("GET", EMAIL_PREFERENCES_PATH, async () =>
    Response.json({ code: "api.internal" }, { status: 500 }),
  ),
  render: () => <SettingsExample emailPreferences="error" />,
  play: async ({ canvasElement }) => {
    const { scope } = await expectAccountChrome(canvasElement, "Preferencias");
    await expect(await scope.findByText(/No disponible ahora/)).toBeVisible();
    await expect(
      scope.getByRole("switch", { name: "Avisos informativos por email" }),
    ).toHaveAttribute("data-disabled");
  },
};

export const SettingsSecurity: Story = {
  name: "Account · Seguridad",
  parameters: { layout: "fullscreen" },
  render: () => <SettingsExample initialSection="security" />,
  play: async ({ canvasElement }) => {
    const { scope } = await expectAccountChrome(canvasElement, "Seguridad");
    await expect(scope.getByRole("heading", { name: "Acceso a tu cuenta" })).toBeVisible();
    await expect(scope.getByRole("radio", { name: "Contraseña" })).toBeChecked();
    await expect(scope.getByRole("button", { name: "Cambiar contraseña" })).toBeDisabled();
    await userEvent.type(scope.getByLabelText("Nueva contraseña"), "example-pass");
    await userEvent.type(scope.getByLabelText("Repetir nueva contraseña"), "example-pass");
    await expect(scope.getByText("Las contraseñas coinciden")).toBeVisible();
    await userEvent.click(scope.getByRole("radio", { name: "Correo de acceso" }));
    await expect(await scope.findByText("Entras con alex@example.test.")).toBeVisible();
    await expect(scope.getByLabelText("Correo nuevo")).toBeVisible();
  },
};

export const SettingsSessions: Story = {
  name: "Account · Sesiones",
  parameters: { layout: "fullscreen" },
  render: () => <SettingsExample initialSection="sessions" />,
  play: async ({ canvasElement }) => {
    const { scope } = await expectAccountChrome(canvasElement, "Sesiones");
    await expect(scope.getByRole("heading", { name: "Sesiones activas" })).toBeVisible();
    await expect(
      await scope.findByRole("button", { name: "Cerrar la sesión de App de Futrob" }),
    ).toBeVisible();
    await expect(scope.getByText("Esta sesión")).toBeVisible();
    await userEvent.click(scope.getByRole("button", { name: "Cerrar la sesión de App de Futrob" }));
    await expect(scope.getByText("¿Cerrar la sesión de App de Futrob?")).toBeVisible();
    await userEvent.click(scope.getByRole("button", { name: "Cancelar" }));
    await expect(
      scope.getByRole("button", { name: "Cerrar la sesión de App de Futrob" }),
    ).toHaveFocus();
  },
};

export const SettingsDeletion: Story = {
  name: "Account · Eliminar cuenta",
  parameters: { layout: "fullscreen" },
  render: () => <SettingsExample initialSection="delete" />,
  play: async ({ canvasElement }) => {
    const { scope } = await expectAccountChrome(canvasElement, "Eliminar cuenta");
    await expect(
      scope.getByRole("heading", { name: "Tienes 30 días para cancelar" }),
    ).toBeVisible();
    await expect(scope.getByRole("button", { name: "Revisar eliminación" })).toBeVisible();
  },
};

export const SettingsDeletionBlocked: Story = {
  name: "Account · Eliminar cuenta con bloqueos",
  parameters: { layout: "fullscreen" },
  render: () => <SettingsExample deletion={BLOCKED_DELETION} initialSection="delete" />,
  play: async ({ canvasElement }) => {
    const { scope } = await expectAccountChrome(canvasElement, "Eliminar cuenta");
    await expect(scope.getByText(/Liga Norte/)).toBeVisible();
    await expect(scope.getByText(/Halcones FC/)).toBeVisible();
    await expect(scope.getByText(/renovación de Player Plus/)).toBeVisible();
    await expect(scope.queryByRole("button", { name: "Revisar eliminación" })).toBeNull();
  },
};

export const SettingsEnglish: Story = {
  name: "Account · EN",
  parameters: { layout: "fullscreen" },
  render: () => <SettingsExample initialSection="profile" locale="en" />,
  play: async ({ canvasElement }) => {
    const { scope } = await accountDialog(canvasElement, "Account");
    await expect(scope.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Profile",
      "Preferences",
      "Security",
      "Sessions",
      "Delete account",
    ]);
    await expect(scope.getByRole("heading", { name: "Linked EA accounts" })).toBeVisible();
    await userEvent.click(scope.getByRole("tab", { name: "Preferences" }));
    // Base UI reveals the chosen panel on its next render, not within the click.
    await waitFor(() =>
      expect(scope.getByRole("switch", { name: "Informational emails" })).toBeVisible(),
    );
  },
};

function expectTouchLayoutChoices(scope: ReturnType<typeof within>) {
  for (const name of ["Navegación", "Con pendientes"]) {
    const choice = scope.getByRole("radio", { name });
    expect(choice.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  }
}

export const SettingsTablet: Story = {
  name: "Account · Preferencias · 700",
  parameters: {
    layout: "fullscreen",
    viewport: {
      options: {
        tablet700: {
          name: "Tablet 700",
          styles: { width: "700px", height: "960px" },
          type: "tablet",
        },
      },
    },
  },
  globals: { viewport: { value: "tablet700", isRotated: false } },
  render: () => <SettingsExample />,
  play: async ({ canvasElement }) => {
    const { dialog, scope } = await expectAccountChrome(canvasElement, "Preferencias");
    expectBottomSheet(dialog, 700);
    expectTouchLayoutChoices(scope);
  },
};

export const SettingsMobile: Story = {
  name: "Account · Preferencias · 390",
  parameters: { layout: "fullscreen", ...phone390 },
  globals: { viewport: { value: "iphone12", isRotated: false } },
  render: () => <SettingsExample />,
  play: async ({ canvasElement }) => {
    const { dialog, scope } = await expectAccountChrome(canvasElement, "Preferencias");
    expectBottomSheet(dialog, 390);
    expectTouchLayoutChoices(scope);
    expectTouchTabs(scope);
    // The rail's group labels and account chip are desktop-only.
    await expect(scope.getByText("Personal")).not.toBeVisible();
    await expect(scope.getByText("Espacio personal")).not.toBeVisible();
    const notices = scope.getByRole("switch", { name: "Avisos informativos por email" });
    await expect(notices.getBoundingClientRect().right).toBeLessThanOrEqual(390);
    expectNoHorizontalOverflow(canvasElement);
  },
};

export const SettingsProfileNarrow: Story = {
  name: "Account · Perfil · 360",
  parameters: { layout: "fullscreen", ...phone360 },
  globals: { viewport: { value: "galaxyS20", isRotated: false } },
  render: () => <SettingsExample initialSection="profile" />,
  play: async ({ canvasElement }) => {
    const { dialog, scope } = await expectAccountChrome(canvasElement, "Perfil");
    expectBottomSheet(dialog, 360);
    expectTouchTabs(scope);
    await userEvent.click(scope.getByRole("button", { name: "Editar nombre" }));
    const field = scope.getByLabelText("Nombre visible");
    await expect(field).toHaveValue("Alex García");
    await userEvent.type(field, " FC");
    await expect(scope.getByRole("button", { name: "Guardar" })).toBeEnabled();
    await userEvent.click(scope.getByRole("button", { name: "Cancelar" }));
    await expect(scope.getByRole("heading", { name: "Alex García" })).toBeVisible();
    expectNoHorizontalOverflow(canvasElement);
  },
};
