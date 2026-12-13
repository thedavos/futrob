// @vitest-environment jsdom
import userEvent from "@testing-library/user-event";
import { useState, type ReactNode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { I18nProvider, useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  LiveStatusRegion,
  resetLiveStatus,
  useLiveStatus,
} from "@/shared/presentation/live-status-region.tsx";
import { PageScaffold } from "@/shared/presentation/page-scaffold.tsx";
import { StubRouterProvider } from "@/shared/presentation/stub-router.tsx";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import {
  createTestQueryClient,
  QueryTestProvider,
} from "@/shared/presentation/query/query-test-utils.tsx";
import { DirtyFormGuard } from "@/shared/presentation/forms/dirty-form-guard.tsx";
import { ProfileEditor } from "./profile-editor.tsx";
import { SettingsDialog, type AccountSection } from "./settings-dialog.tsx";
import { ProfileContent, type ProfileStates } from "./profile-content.tsx";
import {
  PlayerProfileAccountsSkeleton,
  PlayerProfileIdentitySkeleton,
} from "./player-profile-skeleton.tsx";
import type { AccountAuth } from "./account-auth.ts";
import { useMeBootstrapQuery } from "../identity-queries.ts";
import { AccountDeletionGate } from "../account-deletion-gate.tsx";
import {
  ensureIdentityEpoch,
  readIdentityEpoch,
} from "@/shared/presentation/query/identity-change.ts";

/** jsdom lacks matchMedia: one switchable `(min-width: 48rem)` answer, wide by default. */
const viewport = {
  wide: true,
  listeners: new Set<() => void>(),
  cross(wide: boolean) {
    viewport.wide = wide;
    for (const listener of viewport.listeners) listener();
  },
};

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("PointerEvent", MouseEvent);
  viewport.wide = true;
  viewport.listeners.clear();
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({
      get matches() {
        return viewport.wide;
      },
      addEventListener: (_: string, listener: () => void) => viewport.listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => viewport.listeners.delete(listener),
    })),
  );
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  resetLiveStatus();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
function frame(
  children: ReactNode,
  persistLocale: (locale: string) => Promise<void> = async () => undefined,
) {
  const client = createTestQueryClient();
  const view = render(
    <I18nProvider initialLocale="es" persistLocale={persistLocale}>
      <QueryTestProvider client={client}>{children}</QueryTestProvider>
    </I18nProvider>,
  );
  return { ...view, client };
}

describe("personal account", () => {
  it("saves a trimmed display name and retains edits after failure", async () => {
    const save = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(undefined);
    frame(<ProfileEditor identity={{ name: "Alex", email: "alex@example.test" }} save={save} />);
    fireEvent.change(screen.getByLabelText("Nombre visible"), {
      target: { value: "  Alex García  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar perfil" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Tus cambios siguen aquí");
    expect(screen.getByLabelText("Nombre visible")).toHaveValue("  Alex García  ");
    fireEvent.click(screen.getByRole("button", { name: "Guardar perfil" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Perfil guardado");
    expect(save.mock.calls.at(-1)?.[0]).toBe("Alex García");
    expect(screen.getByLabelText("Correo de la cuenta")).toHaveAttribute("readonly");
  });
});

describe("account dialog with an unsaved profile name", () => {
  /** `pageForm`: the page under the overlay also holds an unsaved form. */
  function renderOverlay(pageForm?: { readonly onDiscard: () => void }) {
    const root = createRootRoute({ component: Outlet });
    const matches = createRoute({
      getParentRoute: () => root,
      path: "/player/matches",
      component: function Harness() {
        const [open, setOpen] = useState(true);
        return (
          <>
            {pageForm ? <DirtyFormGuard dirty onDiscard={pageForm.onDiscard} /> : null}
            <SettingsDialog
              auth={fakeAuth()}
              initialSection="profile"
              onOpenChange={setOpen}
              open={open}
              profile={PROFILE}
            />
          </>
        );
      },
    });
    const gameAccounts = createRoute({
      getParentRoute: () => root,
      path: "/player/game-accounts",
      component: () => <h1>Datos de juego</h1>,
    });
    const router = createRouter({
      routeTree: root.addChildren([matches, gameAccounts]),
      history: createMemoryHistory({ initialEntries: ["/player/matches"] }),
    });
    stubApi({
      "/api/v1/identity/preferences": () => Response.json({ sidebarLayout: "navigation" }),
    });
    frame(<RouterProvider router={router} />);
    return router;
  }

  async function typeName(name: string) {
    fireEvent.change(await screen.findByLabelText("Nombre visible"), { target: { value: name } });
  }

  it("asks before closing, and closing again after discarding lets it go", async () => {
    renderOverlay();
    await typeName("Alex García");

    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    const prompt = await screen.findByRole("alertdialog", {
      name: "¿Descartar los cambios sin guardar?",
    });
    fireEvent.click(within(prompt).getByRole("button", { name: "Seguir editando" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(screen.getByRole("dialog", { name: "Cuenta" })).toBeTruthy();
    expect(screen.getByLabelText("Nombre visible")).toHaveValue("Alex García");

    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    fireEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Descartar cambios",
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Cuenta" })).toBeNull());
  });

  it("follows a shortcut only after the edit is discarded", async () => {
    const router = renderOverlay();
    await typeName("Alex García");

    fireEvent.click(screen.getByRole("link", { name: "Gestionar datos de juego" }));
    const prompt = await screen.findByRole("alertdialog");
    expect(router.state.location.pathname).toBe("/player/matches");

    fireEvent.click(within(prompt).getByRole("button", { name: "Descartar cambios" }));

    expect(await screen.findByRole("heading", { name: "Datos de juego" })).toBeTruthy();
    expect(router.state.location.pathname).toBe("/player/game-accounts");
    expect(screen.queryByRole("dialog", { name: "Cuenta" })).toBeNull();
  });

  it("asks once for the page's form and the overlay's when a shortcut leaves the page", async () => {
    const onDiscard = vi.fn<() => void>();
    const router = renderOverlay({ onDiscard });
    await typeName("Alex García");
    const shortcut = () => screen.getByRole("link", { name: "Gestionar datos de juego" });

    fireEvent.click(shortcut());
    fireEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Seguir editando",
      }),
    );
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(router.state.location.pathname).toBe("/player/matches");
    expect(screen.getByLabelText("Nombre visible")).toHaveValue("Alex García");
    expect(onDiscard).not.toHaveBeenCalled();

    fireEvent.click(shortcut());
    expect(screen.getAllByRole("alertdialog")).toHaveLength(1);
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Descartar cambios" }),
    );

    expect(await screen.findByRole("heading", { name: "Datos de juego" })).toBeTruthy();
    expect(onDiscard).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("closes without asking when nothing changed", async () => {
    renderOverlay();
    await screen.findByLabelText("Nombre visible");

    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Cuenta" })).toBeNull());
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

type FetchRoute = (init: RequestInit) => Response | Promise<Response>;

/** Answers the BFF the dialog talks to; unknown paths fail loudly. */
function stubApi(routes: Record<string, FetchRoute>) {
  const calls: { path: string; method: string; body: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: unknown, init: RequestInit = {}) => {
      const path = String(url);
      const method = init.method ?? "GET";
      calls.push({ path, method, body: init.body ? JSON.parse(String(init.body)) : undefined });
      const route = routes[`${method} ${path}`] ?? routes[path];
      if (!route) return Response.json({ code: "test.unrouted" }, { status: 500 });
      return route(init);
    }),
  );
  return calls;
}

const ACTIVE = { deletion: { status: "active" }, blockers: [] };
const SCHEDULED = {
  deletion: {
    status: "scheduled",
    requestedAt: "2026-11-10T09:00:00.000Z",
    scheduledFor: "2026-12-10T09:00:00.000Z",
  },
  blockers: [],
};

function fakeAuth(overrides: Partial<AccountAuth> = {}): AccountAuth {
  return {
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
    changePassword: async () => ({ error: null }),
    changeEmail: async () => ({ error: null }),
    signOut: async () => undefined,
    ...overrides,
  };
}

const PROFILE: ProfileStates = {
  identity: {
    status: "ready",
    user: { name: "Alex", email: "alex@example.test" },
    save: async () => undefined,
  },
  accounts: { status: "ready", items: [] },
};

/** Profile shortcuts are router links; the root renders the dialog whatever the path. */
async function openAccount(
  auth: AccountAuth,
  persistLocale?: (locale: string) => Promise<void>,
  initialSection?: AccountSection,
  withDeletionGate = false,
) {
  const dialog = (
    <SettingsDialog
      auth={auth}
      contextLabel="Espacio personal"
      initialSection={initialSection}
      onOpenChange={() => undefined}
      open
      profile={PROFILE}
    />
  );
  const router = createRouter({
    routeTree: createRootRoute({
      component: () =>
        withDeletionGate ? <AccountDeletionGate>{dialog}</AccountDeletionGate> : dialog,
    }),
    history: createMemoryHistory({ initialEntries: ["/player"] }),
  });
  const view = frame(<RouterProvider router={router} />, persistLocale);
  await screen.findByRole("dialog", { name: "Cuenta" });
  return view;
}

describe("account dialog", () => {
  it("offers five grouped sections, keeps what was typed when switching and has no global save", async () => {
    const changePassword = vi.fn(async () => ({ error: null }));
    stubApi({
      "/api/v1/identity/preferences": () => Response.json({ sidebarLayout: "navigation" }),
      "/api/v1/identity/account/deletion": () => Response.json(ACTIVE),
    });
    await openAccount(fakeAuth({ changePassword }));
    const user = userEvent.setup();

    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Perfil",
      "Preferencias",
      "Seguridad",
      "Sesiones",
      "Eliminar cuenta",
    ]);
    expect(screen.getByRole("tab", { name: "Preferencias" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByText("Espacio personal")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Seguridad" }));
    await user.type(screen.getByLabelText("Contraseña actual"), "current-password");
    await user.click(screen.getByRole("tab", { name: "Sesiones" }));
    await user.click(screen.getByRole("tab", { name: "Seguridad" }));

    expect(screen.getByLabelText("Contraseña actual")).toHaveValue("current-password");
    expect(changePassword).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /Guardar/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Cambiar contraseña" })).toBeVisible();
    // The corner × is the only way out; no footer button repeats it.
    expect(screen.getAllByRole("button", { name: "Cerrar" })).toHaveLength(1);
  });

  it("opens on Profile, with the breadcrumb naming the section", async () => {
    stubApi({
      "/api/v1/identity/preferences": () => Response.json({ sidebarLayout: "navigation" }),
    });
    await openAccount(fakeAuth(), undefined, "profile");
    const dialog = screen.getByRole("dialog", { name: "Cuenta" });
    expect(within(dialog).getByRole("tab", { name: "Perfil" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(within(dialog).getByLabelText("Nombre visible")).toHaveValue("Alex");
    expect(within(dialog).getByRole("heading", { name: "Cuentas EA vinculadas" })).toBeVisible();
    expect(within(dialog).getByText("Perfil", { selector: "span" })).toBeInTheDocument();
  });

  it("keeps typed text, focus and the section when the viewport crosses md", async () => {
    stubApi({
      "/api/v1/identity/preferences": () => Response.json({ sidebarLayout: "navigation" }),
    });
    viewport.wide = false;
    await openAccount(fakeAuth(), undefined, "security");
    const tabs = screen.getByRole("tablist", { name: "Secciones de la cuenta" });
    expect(tabs).toHaveAttribute("data-orientation", "horizontal");
    const user = userEvent.setup();
    const current = screen.getByLabelText("Contraseña actual");
    await user.type(current, "old-pass");

    act(() => viewport.cross(true));
    expect(tabs).toHaveAttribute("data-orientation", "vertical");
    expect(screen.getByLabelText("Contraseña actual")).toBe(current);
    expect(current).toHaveValue("old-pass");
    expect(current).toHaveFocus();

    act(() => viewport.cross(false));
    expect(current).toHaveValue("old-pass");
    expect(current).toHaveFocus();
    expect(screen.getByRole("tab", { name: "Seguridad" })).toHaveAttribute("aria-selected", "true");
  });

  it("rejects mismatched passwords before contacting auth", async () => {
    stubApi({
      "/api/v1/identity/preferences": () => Response.json({ sidebarLayout: "navigation" }),
    });
    const changePassword = vi.fn();
    await openAccount(fakeAuth({ changePassword }));
    fireEvent.change(screen.getByLabelText("Contraseña actual"), {
      target: { value: "current-password" },
    });
    fireEvent.change(screen.getByLabelText("Nueva contraseña"), {
      target: { value: "new-password" },
    });
    fireEvent.change(screen.getByLabelText("Repetir nueva contraseña"), {
      target: { value: "different-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Cambiar contraseña", hidden: true }));
    expect(await screen.findByText(/deben coincidir/)).toBeInTheDocument();
    expect(changePassword).not.toHaveBeenCalled();
  });

  it("changes the password and says the other sessions were signed out", async () => {
    stubApi({
      "/api/v1/identity/preferences": () => Response.json({ sidebarLayout: "navigation" }),
    });
    const before = ensureIdentityEpoch();
    let duringRotation: ReturnType<typeof readIdentityEpoch>;
    const changePassword = vi.fn(async () => {
      duringRotation = readIdentityEpoch();
      return { error: null };
    });
    await openAccount(fakeAuth({ changePassword }));
    fireEvent.change(screen.getByLabelText("Contraseña actual"), { target: { value: "old-pass" } });
    fireEvent.change(screen.getByLabelText("Nueva contraseña"), {
      target: { value: "new-password" },
    });
    fireEvent.change(screen.getByLabelText("Repetir nueva contraseña"), {
      target: { value: "new-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Cambiar contraseña", hidden: true }));
    expect(await screen.findByText(/Cerramos tus otras sesiones/)).toBeInTheDocument();
    expect(changePassword).toHaveBeenCalledWith({
      currentPassword: "old-pass",
      newPassword: "new-password",
      revokeOtherSessions: true,
    });
    expect(screen.getByLabelText("Nueva contraseña")).toHaveValue("");
    // Other tabs wait while the cookie rotates; the account stays the same, so the epoch too.
    expect(duringRotation!).toEqual({ epoch: before?.epoch, pending: true });
    expect(readIdentityEpoch()).toEqual(before);
  });

  it("asks the new address to confirm an email change and keeps the current one meanwhile", async () => {
    stubApi({
      "/api/v1/identity/preferences": () => Response.json({ sidebarLayout: "navigation" }),
    });
    const changeEmail = vi.fn(async () => ({ error: null }));
    await openAccount(fakeAuth({ changeEmail }));
    expect(await screen.findByText("Entras con alex@example.test.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Correo nuevo"), {
      target: { value: "alex@example.test" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Cambiar correo", hidden: true }));
    expect(await screen.findByText("Ese ya es tu correo.")).toBeInTheDocument();
    expect(changeEmail).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Correo nuevo"), {
      target: { value: " New@Example.test " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Cambiar correo", hidden: true }));
    expect(await screen.findByText(/Enlace enviado a new@example.test/)).toBeInTheDocument();
    expect(changeEmail).toHaveBeenCalledWith({
      newEmail: "new@example.test",
      callbackURL: "/player/profile",
    });
  });

  it("applies the language on selection", async () => {
    stubApi({
      "/api/v1/identity/preferences": () => Response.json({ sidebarLayout: "navigation" }),
    });
    const persist = vi.fn().mockResolvedValue(undefined);
    await openAccount(fakeAuth(), persist);
    const user = userEvent.setup();
    await user.click(screen.getByRole("combobox", { name: "Idioma" }));
    await user.click(await screen.findByRole("option", { name: "English" }));
    await waitFor(() => expect(persist).toHaveBeenCalledWith("en"));
    expect(await screen.findByText("Saved.")).toBeVisible();
  });

  describe("sidebar layout", () => {
    async function chooseWithPendingItems() {
      const layout = screen.getByRole("radiogroup", { name: "Barra lateral" });
      await waitFor(() => expect(layout).not.toHaveAttribute("aria-disabled", "true"));
      const user = userEvent.setup();
      const choice = within(layout).getByRole("radio", { name: "Con pendientes" });
      await user.click(choice);
      return choice;
    }

    it("saves the chosen layout to the account on selection", async () => {
      const calls = stubApi({
        "GET /api/v1/identity/preferences": () => Response.json({ sidebarLayout: "navigation" }),
        "PUT /api/v1/identity/preferences": () => Response.json({ sidebarLayout: "pending-queue" }),
      });
      await openAccount(fakeAuth());

      const choice = await chooseWithPendingItems();

      expect(await screen.findByText("Guardado.")).toBeVisible();
      expect(calls.filter((call) => call.method === "PUT").map((call) => call.body)).toEqual([
        { sidebarLayout: "pending-queue" },
      ]);
      // Saving never disables the group, so the chosen pill keeps keyboard focus.
      expect(choice).toBeChecked();
      expect(choice).toHaveFocus();
    });

    it("keeps the previous layout and says so when saving fails", async () => {
      stubApi({
        "GET /api/v1/identity/preferences": () => Response.json({ sidebarLayout: "navigation" }),
        "PUT /api/v1/identity/preferences": () =>
          Response.json({ code: "api.internal" }, { status: 500 }),
      });
      await openAccount(fakeAuth());

      await chooseWithPendingItems();

      expect(await screen.findByRole("alert")).toHaveTextContent("Sigue la anterior");
      expect(screen.getByRole("radio", { name: "Navegación" })).toBeChecked();
    });
  });

  describe("email notifications", () => {
    const notices = () => screen.getByRole("switch", { name: "Avisos informativos por email" });

    async function turnOffNotices() {
      await waitFor(() => expect(notices()).toBeChecked());
      expect(notices()).not.toHaveAttribute("data-disabled");
      await userEvent.setup().click(notices());
    }

    it("turns off non-critical email on selection, in the dialog's language", async () => {
      const calls = stubApi({
        "/api/v1/identity/preferences": () => Response.json({ sidebarLayout: "navigation" }),
        "GET /api/v1/notifications/email-preferences": () =>
          Response.json({ locale: "es", nonCriticalEmail: true }),
        "PUT /api/v1/notifications/email-preferences": () =>
          Response.json({ locale: "es", nonCriticalEmail: false }),
      });
      await openAccount(fakeAuth());

      await turnOffNotices();

      expect(await screen.findByText("Guardado.")).toBeVisible();
      expect(
        calls
          .filter((call) => call.method === "PUT" && call.path.includes("email-preferences"))
          .map((call) => call.body),
      ).toEqual([{ locale: "es", nonCriticalEmail: false }]);
    });

    it("keeps the previous choice and says so when saving fails", async () => {
      stubApi({
        "/api/v1/identity/preferences": () => Response.json({ sidebarLayout: "navigation" }),
        "GET /api/v1/notifications/email-preferences": () =>
          Response.json({ locale: "es", nonCriticalEmail: true }),
        "PUT /api/v1/notifications/email-preferences": () =>
          Response.json({ code: "api.internal" }, { status: 500 }),
      });
      await openAccount(fakeAuth());

      await turnOffNotices();

      expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos guardar los avisos");
      expect(notices()).toBeChecked();
    });

    it("keeps a pending opt-out when the language is changed before it is saved", async () => {
      let finishOptOut: () => void = () => undefined;
      const calls = stubApi({
        "/api/v1/identity/preferences": () => Response.json({ sidebarLayout: "navigation" }),
        "GET /api/v1/notifications/email-preferences": () =>
          Response.json({ locale: "es", nonCriticalEmail: true }),
        "PUT /api/v1/notifications/email-preferences": (init) =>
          new Promise<Response>((resolve) => {
            finishOptOut = () => resolve(Response.json(JSON.parse(String(init.body))));
          }),
      });
      const persist = vi.fn().mockResolvedValue(undefined);
      await openAccount(fakeAuth(), persist);
      const emailPuts = () =>
        calls.filter((call) => call.method === "PUT" && call.path.includes("email-preferences"));

      await turnOffNotices();
      await waitFor(() => expect(emailPuts()).toHaveLength(1));
      const language = screen.getByRole("combobox", { name: "Idioma" });
      expect(language).toBeDisabled();
      fireEvent.click(language);
      expect(screen.queryByRole("option", { name: "English" })).toBeNull();

      finishOptOut();
      expect(await screen.findByText("Guardado.")).toBeVisible();
      expect(persist).not.toHaveBeenCalled();
      expect(emailPuts().map((call) => call.body)).toEqual([
        { locale: "es", nonCriticalEmail: false },
      ]);
      expect(notices()).not.toBeChecked();
    });

    it("keeps a pending opt-out when another setting changes before the language", async () => {
      let finishOptOut: () => void = () => undefined;
      const calls = stubApi({
        "GET /api/v1/identity/preferences": () => Response.json({ sidebarLayout: "navigation" }),
        "PUT /api/v1/identity/preferences": () => Response.json({ sidebarLayout: "pending-queue" }),
        "GET /api/v1/notifications/email-preferences": () =>
          Response.json({ locale: "es", nonCriticalEmail: true }),
        "PUT /api/v1/notifications/email-preferences": (init) =>
          new Promise<Response>((resolve) => {
            finishOptOut = () => resolve(Response.json(JSON.parse(String(init.body))));
          }),
      });
      const persist = vi.fn().mockResolvedValue(undefined);
      await openAccount(fakeAuth(), persist);
      const emailPuts = () =>
        calls.filter((call) => call.method === "PUT" && call.path.includes("email-preferences"));

      await turnOffNotices();
      await waitFor(() => expect(emailPuts()).toHaveLength(1));
      // Changing the sidebar resets the notices mutation while its PUT is still in flight.
      const user = userEvent.setup();
      await user.click(screen.getByRole("radio", { name: "Con pendientes" }));
      expect(await screen.findByText("Guardado.")).toBeVisible();
      const language = screen.getByRole("combobox", { name: "Idioma" });
      expect(language).toBeDisabled();
      fireEvent.click(language);
      expect(screen.queryByRole("option", { name: "English" })).toBeNull();

      finishOptOut();
      await waitFor(() => expect(language).toBeEnabled());
      expect(persist).not.toHaveBeenCalled();
      expect(emailPuts().map((call) => call.body)).toEqual([
        { locale: "es", nonCriticalEmail: false },
      ]);
      expect(notices()).not.toBeChecked();
    });

    it("re-saves the email language when the language changes", async () => {
      const calls = stubApi({
        "/api/v1/identity/preferences": () => Response.json({ sidebarLayout: "navigation" }),
        "GET /api/v1/notifications/email-preferences": () =>
          Response.json({ locale: "es", nonCriticalEmail: false }),
        "PUT /api/v1/notifications/email-preferences": () =>
          Response.json({ locale: "en", nonCriticalEmail: false }),
      });
      await openAccount(fakeAuth(), async () => undefined);
      await waitFor(() => expect(notices()).not.toBeChecked());
      const user = userEvent.setup();
      await user.click(screen.getByRole("combobox", { name: "Idioma" }));
      await user.click(await screen.findByRole("option", { name: "English" }));

      await waitFor(() =>
        expect(
          calls
            .filter((call) => call.method === "PUT" && call.path.includes("email-preferences"))
            .map((call) => call.body),
        ).toEqual([{ locale: "en", nonCriticalEmail: false }]),
      );
    });
  });

  describe("consecutive language and notice saves", () => {
    it("ignores the switch while the language re-saves email, then saves in the new language", async () => {
      let finishLanguageEmail: () => void = () => undefined;
      const calls = stubApi({
        "/api/v1/identity/preferences": () => Response.json({ sidebarLayout: "navigation" }),
        "GET /api/v1/notifications/email-preferences": () =>
          Response.json({ locale: "es", nonCriticalEmail: true }),
        "PUT /api/v1/notifications/email-preferences": (init) => {
          const body = JSON.parse(String(init.body));
          // The first PUT is the language re-save; hold it to try the switch meanwhile.
          return body.locale === "en" && body.nonCriticalEmail
            ? new Promise<Response>((resolve) => {
                finishLanguageEmail = () => resolve(Response.json(body));
              })
            : Response.json(body);
        },
      });
      await openAccount(fakeAuth(), async () => undefined);
      const emailPuts = () =>
        calls
          .filter((call) => call.method === "PUT" && call.path.includes("email-preferences"))
          .map((call) => call.body);
      const notices = () => screen.getByRole("switch", { name: "Informational emails" });
      const user = userEvent.setup();
      await waitFor(() =>
        expect(screen.getByRole("switch", { name: "Avisos informativos por email" })).toBeChecked(),
      );

      await user.click(screen.getByRole("combobox", { name: "Idioma" }));
      await user.click(await screen.findByRole("option", { name: "English" }));
      await waitFor(() => expect(emailPuts()).toHaveLength(1));
      expect(notices()).toHaveAttribute("data-readonly");
      await user.click(notices());
      expect(emailPuts()).toEqual([{ locale: "en", nonCriticalEmail: true }]);
      expect(notices()).toBeChecked();

      finishLanguageEmail();
      await waitFor(() => expect(notices()).not.toHaveAttribute("data-readonly"));
      await user.click(notices());
      await waitFor(() =>
        expect(emailPuts()).toEqual([
          { locale: "en", nonCriticalEmail: true },
          { locale: "en", nonCriticalEmail: false },
        ]),
      );
      await waitFor(() => expect(notices()).not.toBeChecked());
      expect(notices()).toHaveFocus();
    });
  });

  it("lists sessions with this one first and signs another device out", async () => {
    stubApi({
      "/api/v1/identity/preferences": () => Response.json({ sidebarLayout: "navigation" }),
    });
    const revokeSession = vi.fn(async () => ({ error: null }));
    await openAccount(fakeAuth({ revokeSession }));
    const user = userEvent.setup();
    await user.click(screen.getByRole("tab", { name: "Sesiones" }));

    const items = await screen.findAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Chrome en macOS");
    expect(items[0]).toHaveTextContent("Esta sesión");
    await user.click(screen.getByRole("button", { name: "Cerrar la sesión de App de Futrob" }));

    expect(revokeSession).toHaveBeenCalledWith({ token: "t-phone" });
  });

  describe("delete account", () => {
    async function openDelete() {
      const user = userEvent.setup();
      await user.click(screen.getByRole("tab", { name: "Eliminar cuenta" }));
      return user;
    }

    it("hides a cached deletion action after a failed refresh until retry succeeds", async () => {
      let unavailable = false;
      stubApi({
        "/api/v1/identity/preferences": () => Response.json({ sidebarLayout: "navigation" }),
        "GET /api/v1/identity/account/deletion": () =>
          unavailable
            ? Response.json({ code: "api.internal" }, { status: 500 })
            : Response.json(ACTIVE),
      });
      await openAccount(fakeAuth(), undefined, "preferences", true);
      const user = await openDelete();
      const action = { name: "Eliminar cuenta" };
      expect(await screen.findByRole("button", action)).toBeVisible();

      await user.click(screen.getByRole("tab", { name: "Preferencias" }));
      unavailable = true;
      await openDelete();
      const error = await screen.findByText("No pudimos comprobar el estado de tu cuenta.");
      expect(screen.queryByRole("button", action)).toBeNull();

      unavailable = false;
      await user.click(screen.getByRole("button", { name: "Reintentar" }));
      expect(await screen.findByRole("button", action)).toBeVisible();
      expect(error).not.toBeInTheDocument();
    });

    function pendingRead() {
      let resolve!: (response: Response) => void;
      const promise = new Promise<Response>((finish) => {
        resolve = finish;
      });
      return { promise, resolve };
    }

    async function openWithPendingBootstrap(readDeletion: FetchRoute, cancelDeletion?: FetchRoute) {
      const pending = pendingRead();
      const bootstrap = {
        onboarding: {
          completed: true,
          completedAt: "2026-09-01T00:00:00.000Z",
          version: 1,
          path: "player",
          currentStep: null,
        },
        preferences: { sidebarLayout: "navigation" },
        postAuthDestination: { kind: "personal" },
        memberships: [],
        accessibleCompetitions: [],
        organizationCompetitions: [],
        player: { profile: null, gameAccounts: [], externalClubs: [] },
        teams: { teams: [], activeRosterMembershipId: null },
      };
      const calls = stubApi({
        "/api/v1/identity/preferences": () => Response.json(bootstrap.preferences),
        "GET /api/v1/identity/account/deletion": readDeletion,
        ...(cancelDeletion && { "DELETE /api/v1/identity/account/deletion": cancelDeletion }),
        "GET /api/v1/me/bootstrap": () => pending.promise,
      });
      const { client } = await openAccount(fakeAuth(), undefined, "preferences", true);
      client.setQueryDefaults(queryKeys.identity.onboardingStatus(), { gcTime: Infinity });
      const { result } = renderHook(() => useMeBootstrapQuery(true), {
        wrapper: ({ children }) => (
          <QueryTestProvider client={client}>{children}</QueryTestProvider>
        ),
      });
      await waitFor(() =>
        expect(calls.some(({ path }) => path === "/api/v1/me/bootstrap")).toBe(true),
      );
      return {
        client,
        async finish(deletion: typeof ACTIVE | typeof SCHEDULED) {
          pending.resolve(Response.json({ ...bootstrap, deletion }));
          await waitFor(() => expect(result.current.isSuccess).toBe(true));
          expect(client.getQueryData(queryKeys.identity.onboardingStatus())).toEqual(
            bootstrap.onboarding,
          );
        },
      };
    }

    const graceTitle = { name: "Tu cuenta se eliminará el 10 de diciembre de 2026" };

    it("keeps the grace screen when an older bootstrap returns active after Account sees scheduled", async () => {
      let scheduled = false;
      const { client, finish } = await openWithPendingBootstrap(() =>
        Response.json(scheduled ? SCHEDULED : ACTIVE),
      );
      scheduled = true;
      await openDelete();
      const heading = await screen.findByRole("heading", graceTitle);
      await finish(ACTIVE);
      expect(client.getQueryData(queryKeys.identity.accountDeletion())).toMatchObject(SCHEDULED);
      expect(heading).toBeVisible();
      expect(screen.queryByRole("dialog", { name: "Cuenta" })).toBeNull();
    });

    it.each([true, false])(
      "rechecks a scheduled bootstrap after a concurrent active gate read (still scheduled: %s)",
      async (scheduled) => {
        const read = vi.fn(() => Response.json(ACTIVE));
        const { client, finish } = await openWithPendingBootstrap(read);
        const queryKey = queryKeys.identity.accountDeletion();
        await client.refetchQueries({ queryKey, exact: true });
        expect(read).toHaveBeenCalledTimes(2);
        const latest = scheduled ? SCHEDULED : ACTIVE;
        read.mockImplementation(() => Response.json(latest));
        await finish(SCHEDULED);
        await waitFor(() => expect(read).toHaveBeenCalledTimes(3));
        await waitFor(() => expect(client.isFetching({ queryKey })).toBe(0));
        expect(client.getQueryData(queryKey)).toMatchObject(latest);
        if (scheduled) expect(await screen.findByRole("heading", graceTitle)).toBeVisible();
        else expect(screen.getByRole("dialog", { name: "Cuenta" })).toBeVisible();
      },
    );

    it.each([
      { source: "bootstrap", scheduled: true },
      { source: "bootstrap", scheduled: false },
      { source: "Account", scheduled: true },
      { source: "Account", scheduled: false },
    ])(
      "confirms a deletion seen by $source during a gate read (still scheduled: $scheduled)",
      async ({ source, scheduled }) => {
        const older = pendingRead();
        const confirmation = pendingRead();
        const read = vi
          .fn<FetchRoute>()
          .mockReturnValueOnce(Response.json(ACTIVE))
          .mockReturnValueOnce(older.promise);
        if (source === "Account") read.mockReturnValueOnce(Response.json(SCHEDULED));
        read.mockReturnValueOnce(confirmation.promise);
        const { client, finish } = await openWithPendingBootstrap(read);
        const queryKey = queryKeys.identity.accountDeletion();
        const refresh = client.refetchQueries({ queryKey, exact: true });
        await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
        if (source === "bootstrap") await finish(SCHEDULED);
        else await openDelete();
        const heading = await screen.findByRole("heading", graceTitle);
        await act(async () => {
          older.resolve(Response.json(ACTIVE));
          await refresh;
        });
        expect(client.getQueryData(queryKey)).toMatchObject(SCHEDULED);
        expect(heading).toBeVisible();
        expect(read).toHaveBeenCalledTimes(source === "Account" ? 4 : 3);
        const latest = scheduled ? SCHEDULED : ACTIVE;
        confirmation.resolve(Response.json(latest));
        await waitFor(() => expect(client.isFetching({ queryKey })).toBe(0));
        expect(client.getQueryData(queryKey)).toMatchObject(latest);
        if (scheduled) expect(heading).toBeVisible();
        else expect(await screen.findByRole("dialog", { name: "Cuenta" })).toBeVisible();
      },
    );

    it.each(["cancel", "retry"])(
      "keeps the grace date and lets the user %s after a failed confirmation",
      async (action) => {
        const older = pendingRead();
        const read = vi
          .fn<FetchRoute>()
          .mockReturnValueOnce(Response.json(ACTIVE))
          .mockReturnValueOnce(older.promise)
          .mockReturnValueOnce(Response.json({ code: "api.internal" }, { status: 503 }))
          .mockReturnValueOnce(Response.json(ACTIVE));
        const cancel = vi.fn(() => Response.json(ACTIVE));
        const { client, finish } = await openWithPendingBootstrap(read, cancel);
        const queryKey = queryKeys.identity.accountDeletion();
        const refresh = client.refetchQueries({ queryKey, exact: true });
        await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
        await finish(SCHEDULED);
        await waitFor(() => expect(client.getQueryState(queryKey)?.status).toBe("error"));
        await act(async () => {
          older.resolve(Response.json(ACTIVE));
          await refresh;
        });
        expect(screen.getByRole("heading", graceTitle)).toBeVisible();
        expect(screen.queryByRole("dialog", { name: "Cuenta" })).toBeNull();
        const cancelButton = screen.getByRole("button", { name: "Cancelar eliminación" });
        const retryButton = screen.getByRole("button", { name: "Reintentar" });
        expect(cancelButton).toBeEnabled();
        fireEvent.click(action === "cancel" ? cancelButton : retryButton);
        expect(await screen.findByRole("dialog", { name: "Cuenta" })).toBeVisible();
        expect(cancel).toHaveBeenCalledTimes(action === "cancel" ? 1 : 0);
        expect(read).toHaveBeenCalledTimes(action === "cancel" ? 3 : 4);
      },
    );

    it("explains each responsibility to hand over instead of offering the request", async () => {
      stubApi({
        "/api/v1/identity/preferences": () => Response.json({ sidebarLayout: "navigation" }),
        "/api/v1/identity/account/deletion": () =>
          Response.json({
            deletion: { status: "active" },
            blockers: [
              { kind: "sole-organizer", organizationId: "org-1", organizationName: "Liga Norte" },
              {
                kind: "active-captain",
                competitionId: "c-1",
                competitionName: "Apertura",
                teamId: "t-1",
                teamName: "Halcones",
              },
            ],
          }),
      });
      await openAccount(fakeAuth());
      await openDelete();

      expect(await screen.findByText(/único organizador de Liga Norte/)).toBeVisible();
      expect(screen.getByText(/capitán de Halcones en Apertura/)).toBeVisible();
      expect(screen.queryByRole("button", { name: "Eliminar cuenta" })).toBeNull();
    });

    it("keeps the account when the password is wrong, then schedules it and signs out", async () => {
      const calls = stubApi({
        "/api/v1/identity/preferences": () => Response.json({ sidebarLayout: "navigation" }),
        "GET /api/v1/identity/account/deletion": () => Response.json(ACTIVE),
        "POST /api/v1/identity/account/deletion": (init) =>
          JSON.parse(String(init.body)).password === "right-pass"
            ? Response.json(SCHEDULED)
            : Response.json(
                {
                  code: "identity.reauthentication_failed",
                  messageKey: "errors.identity.reauthentication_failed",
                },
                { status: 403 },
              ),
      });
      const signOut = vi.fn(async () => undefined);
      await openAccount(fakeAuth({ signOut }));
      const user = await openDelete();

      await user.click(await screen.findByRole("button", { name: "Eliminar cuenta" }));
      await user.type(
        await screen.findByLabelText("Contraseña", { selector: "#settings-delete-password" }),
        "guess",
      );
      await user.click(screen.getByRole("button", { name: "Eliminar mi cuenta" }));
      expect(
        await screen.findByText("La contraseña no coincide. La cuenta sigue activa."),
      ).toBeVisible();
      expect(signOut).not.toHaveBeenCalled();

      const password = screen.getByLabelText("Contraseña", {
        selector: "#settings-delete-password",
      });
      await user.clear(password);
      await user.type(password, "right-pass");
      await user.click(screen.getByRole("button", { name: "Eliminar mi cuenta" }));

      await waitFor(() => expect(signOut).toHaveBeenCalled());
      expect(calls.filter((call) => call.method === "POST").map((call) => call.body)).toEqual([
        { password: "guess" },
        { password: "right-pass" },
      ]);
    });
  });
});

describe("account deletion grace period", () => {
  it("shows only the date and the way to cancel, and cancelling restores the app", async () => {
    let finishRead!: (response: Response) => void;
    const pending = new Promise<Response>((resolve) => {
      finishRead = resolve;
    });
    const read = vi
      .fn<FetchRoute>()
      .mockReturnValueOnce(Response.json(SCHEDULED))
      .mockReturnValueOnce(pending);
    stubApi({
      "GET /api/v1/identity/account/deletion": read,
      "DELETE /api/v1/identity/account/deletion": () => Response.json(ACTIVE),
    });
    const { client } = frame(
      <AccountDeletionGate signOut={async () => undefined}>
        <p>Inicio del jugador</p>
      </AccountDeletionGate>,
    );

    expect(
      await screen.findByRole("heading", {
        name: "Tu cuenta se eliminará el 10 de diciembre de 2026",
      }),
    ).toBeVisible();
    expect(screen.queryByText("Inicio del jugador")).toBeNull();

    const queryKey = queryKeys.identity.accountDeletion();
    const refresh = client.refetchQueries({ queryKey, exact: true });
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar eliminación" }));
    const home = await screen.findByText("Inicio del jugador");
    await act(async () => {
      finishRead(Response.json(SCHEDULED));
      await refresh;
    });
    expect(client.getQueryData(queryKey)).toMatchObject(ACTIVE);
    expect(home).toBeVisible();
  });
});

function expectHiddenBones() {
  const bones = document.querySelectorAll("[data-slot='skeleton']");
  expect(bones.length).toBeGreaterThan(0);
  for (const bone of bones) {
    expect(bone).toHaveAttribute("aria-hidden", "true");
  }
}

function ProfileAnnouncement({ loading }: { readonly loading: boolean }) {
  const { t } = useI18n();
  useLiveStatus(loading ? t("profile.loading") : "");
  return loading ? <PlayerProfileIdentitySkeleton /> : <p>Alex García</p>;
}

describe("player profile loading skeletons", () => {
  it("keeps the page announcement when the profile is ready and restores it after closing a loading profile", () => {
    const page = (profile?: ProfileStates) => (
      <I18nProvider initialLocale="es">
        <StubRouterProvider>
          <LiveStatusRegion />
          <PageScaffold page="player.competitions" loading="Cargando competiciones…" />
          {profile && (
            <QueryTestProvider>
              <ProfileContent {...profile} />
            </QueryTestProvider>
          )}
        </StubRouterProvider>
      </I18nProvider>
    );
    const view = render(page());
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Cargando competiciones…");

    view.rerender(page(PROFILE));
    expect(status).toHaveTextContent("Cargando competiciones…");

    const pending = { ...PROFILE, accounts: { status: "pending" } } as const;
    view.rerender(page(pending));
    expect(status).toHaveTextContent("Cargando tu perfil…");
    view.rerender(page());
    expect(status).toHaveTextContent("Cargando competiciones…");

    view.rerender(page(pending));
    view.rerender(page(PROFILE));
    expect(status).toHaveTextContent("Cargando competiciones…");
  });

  it("keeps identity bones out of the tab order", async () => {
    frame(
      <>
        <LiveStatusRegion />
        <ProfileAnnouncement loading />
      </>,
    );
    const status = await screen.findByRole("status", { name: "Cargando tu perfil…" });
    expect(status.closest("[aria-busy='true']")).toBeNull();
    expectHiddenBones();
    expect(screen.queryByLabelText("Nombre visible")).toBeNull();
  });

  it("renders game-account bones without a nested status", () => {
    frame(<PlayerProfileAccountsSkeleton />);
    expect(document.querySelector("[aria-busy='true']")).toBeTruthy();
    expect(screen.queryByRole("status", { name: "Cargando tu perfil…" })).toBeNull();
    expectHiddenBones();
  });

  it("publishes loading into a live region that was already empty", async () => {
    const view = frame(
      <>
        <LiveStatusRegion />
        <p>Inicio</p>
      </>,
    );
    expect(screen.queryByRole("status", { name: "Cargando tu perfil…" })).toBeNull();

    view.rerender(
      <I18nProvider initialLocale="es">
        <QueryTestProvider>
          <LiveStatusRegion />
          <ProfileAnnouncement loading />
        </QueryTestProvider>
      </I18nProvider>,
    );

    const status = await screen.findByRole("status", { name: "Cargando tu perfil…" });
    expect(status.closest("[aria-busy='true']")).toBeNull();
  });
});
