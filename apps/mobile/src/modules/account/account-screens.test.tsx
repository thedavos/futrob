import { Linking, Platform } from "react-native";
import { mockAppState } from "../../../test/app-state";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { clearSession, getSession, saveSession } from "@/modules/identity/session-store";
import { clearPendingInvitation } from "@/modules/identity/onboarding-draft";
import { resetInvitationLinkAcceptForTests } from "@/modules/identity/invitation-link-accept";
import { createMobileQueryClient } from "@/modules/query/create-query-client";
import { SessionQueryClientProvider } from "@/modules/query/session-query-client-provider";
import { apiError, installFakeApi, type FakeRoute } from "../../../test/fake-api";
import { currentLocation, setTestScreenFocused } from "../../../test/expo-router";
import { cleanupApp, renderApp } from "../../../test/render-app";
import { EmailVerificationNotice } from "./email-verification-notice";

const ANA = { token: "ana-token", user: { id: "actor-ana", name: "Ana", email: "ana@club.mx" } };
const ACTIVE = { deletion: { status: "active" }, blockers: [] };
const SCHEDULED = {
  deletion: {
    status: "scheduled",
    requestedAt: "2026-11-10T09:00:00.000Z",
    scheduledFor: "2026-12-10T09:00:00.000Z",
  },
  blockers: [],
};

const platform = Platform.OS;
afterEach(async () => {
  Platform.OS = platform;
  cleanupApp();
  resetInvitationLinkAcceptForTests();
  await clearPendingInvitation();
  await clearSession();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** A finished player account whose deletion state lives in `state.deletion`. */
function accountApi(state: { deletion: unknown }, extra: Record<string, FakeRoute> = {}) {
  const signOuts: string[] = [];
  const api = installFakeApi({
    "/identity/onboarding": () =>
      Response.json({
        completed: true,
        completedAt: "2026-09-01T00:00:00.000Z",
        version: 1,
        path: "player",
        currentStep: null,
      }),
    "/organizations/post-auth-destination": () =>
      Response.json({ destination: { kind: "personal" }, memberships: [] }),
    "/identity/account/deletion": (_url, init) => {
      if (init?.method === "POST") {
        const { password } = JSON.parse(String(init.body)) as { password: string };
        if (password !== "secret-pass") {
          return Response.json(
            {
              code: "identity.reauthentication_failed",
              messageKey: "errors.identity.reauthentication_failed",
            },
            { status: 403 },
          );
        }
        state.deletion = SCHEDULED;
      }
      if (init?.method === "DELETE") state.deletion = ACTIVE;
      return Response.json(state.deletion);
    },
    "/api/auth/sign-out": (_url, init) => {
      signOuts.push(new Headers(init?.headers).get("Authorization") ?? "");
      return new Response(null, { status: 200 });
    },
    ...extra,
  });
  return { ...api, signOuts };
}

describe("account navigation on mobile", () => {
  it("saves the player name only after the account service accepts the change", async () => {
    const changes: unknown[] = [];
    accountApi(
      { deletion: ACTIVE },
      {
        "/api/auth/update-user": (_url, init) => {
          changes.push(JSON.parse(String(init?.body)));
          return changes.length === 1
            ? Response.json({ code: "UNAVAILABLE" }, { status: 503 })
            : Response.json({ status: true });
        },
      },
    );
    await saveSession(ANA);
    const user = userEvent.setup();
    renderApp("/account");
    const name = await screen.findByDisplayValue("Ana");
    await user.type(name, " Rojas ");
    const save = screen.getByRole("button", { name: "Guardar cambios" });
    await user.click(save);
    await screen.findByRole("alert");
    expect((await getSession())?.user.name).toBe("Ana");
    await user.click(save);
    await waitFor(async () => expect((await getSession())?.user.name).toBe("Ana Rojas"));
    expect(changes).toEqual([{ name: "Ana Rojas" }, { name: "Ana Rojas" }]);
  });
  it("leaves a directly opened account menu through the destination gate", async () => {
    accountApi({ deletion: ACTIVE });
    await saveSession(ANA);
    const user = userEvent.setup();
    renderApp("/account");

    await screen.findByRole("heading", { name: "Cuenta" });
    await user.click(screen.getByRole("button", { name: "Volver" }));

    await waitFor(() => expect(currentLocation()?.pathname).toBe("/player"));
  });

  it.each([
    ["/account/security", "Seguridad"],
    ["/account/sessions", "Sesiones"],
    ["/account/delete", "Eliminar cuenta"],
  ])("returns from directly opened %s to the account menu", async (route, title) => {
    accountApi({ deletion: ACTIVE }, { "/api/auth/list-sessions": () => Response.json([]) });
    await saveSession(ANA);
    const user = userEvent.setup();
    renderApp(route);

    await screen.findByRole("heading", { name: title });
    await user.click(screen.getByRole("button", { name: "Volver" }));

    expect(await screen.findByRole("heading", { name: "Cuenta" })).toBeInTheDocument();
    expect(currentLocation()?.pathname).toBe("/account");
  });

  it("returns to the previous account screen when history is available", async () => {
    accountApi({ deletion: ACTIVE });
    await saveSession(ANA);
    const user = userEvent.setup();
    renderApp("/account");

    await user.click(await screen.findByRole("button", { name: "Seguridad" }));
    await screen.findByRole("heading", { name: "Seguridad" });
    await user.click(screen.getByRole("button", { name: "Volver" }));

    expect(await screen.findByRole("heading", { name: "Cuenta" })).toBeInTheDocument();
    expect(currentLocation()?.pathname).toBe("/account");
  });
});

describe("account deletion on mobile", () => {
  it("keeps the account on a wrong password, then schedules it and returns to sign-in", async () => {
    const state = { deletion: ACTIVE as unknown };
    let gateDown = false;
    const api = accountApi(state, {
      "/identity/onboarding": () =>
        gateDown
          ? apiError(503)
          : Response.json({
              completed: true,
              completedAt: "2026-09-01T00:00:00.000Z",
              version: 1,
              path: "player",
              currentStep: null,
            }),
    });
    await saveSession(ANA);
    const user = userEvent.setup();
    renderApp("/account/delete");

    const password = await screen.findByLabelText("Contraseña");
    await user.type(password, "guess");
    // A refused request saved nothing: the gate is not read again, so its failure cannot hide this.
    gateDown = true;
    await user.click(screen.getByRole("button", { name: "Eliminar mi cuenta" }));
    expect(
      await screen.findByText("La contraseña no coincide. La cuenta sigue activa."),
    ).toBeInTheDocument();
    expect(await getSession()).not.toBeNull();

    await user.clear(password);
    await user.type(password, "secret-pass");
    await user.click(screen.getByRole("button", { name: "Eliminar mi cuenta" }));

    await waitFor(() => expect(currentLocation()?.pathname).toBe("/(auth)/login"));
    expect(await getSession()).toBeNull();
    expect(api.signOuts).toEqual([`Bearer ${ANA.token}`]);
  });

  it("a request that fails after saving the date leads to the grace screen, without opening the menu", async () => {
    const state = { deletion: ACTIVE as unknown };
    const reread = Promise.withResolvers<void>();
    const statusReread = Promise.withResolvers<void>();
    accountApi(state, {
      "/identity/onboarding": async () => {
        if (state.deletion === SCHEDULED) await reread.promise;
        return Response.json({
          completed: true,
          completedAt: "2026-09-01T00:00:00.000Z",
          version: 1,
          path: "player",
          currentStep: null,
        });
      },
      "/identity/account/deletion": async (_url, init) => {
        if (init?.method !== "POST") {
          if (state.deletion === SCHEDULED) await statusReread.promise;
          return Response.json(state.deletion);
        }
        state.deletion = SCHEDULED;
        return apiError(503);
      },
    });
    await saveSession(ANA);
    const user = userEvent.setup();
    const queryClient = createMobileQueryClient();
    renderApp("/account", { queryClient });

    await user.click(await screen.findByRole("button", { name: "Eliminar cuenta" }));
    await user.type(await screen.findByLabelText("Contraseña"), "secret-pass");
    await user.click(screen.getByRole("button", { name: "Eliminar mi cuenta" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Volver" })).toBeNull());
    expect(screen.queryByRole("button", { name: "Eliminar cuenta" })).toBeNull();
    reread.resolve();
    statusReread.resolve();

    expect(await screen.findByRole("button", { name: "Cancelar eliminación" })).toBeInTheDocument();
    expect(currentLocation()?.pathname).toBe("/account/deletion-scheduled");
    queryClient.clear();
  });

  it.each([
    ["ios", "Google Play", "https://play.google.com/store/account/subscriptions"],
    ["android", "App Store", "https://apps.apple.com/account/subscriptions/"],
  ] as const)(
    "warns about continued billing on %s and lets the owner delete even with a subscription from %s",
    async (os, store, url) => {
      Platform.OS = os;
      const open = vi.spyOn(Linking, "openURL").mockResolvedValue(true);
      const state = { deletion: ACTIVE as unknown };
      accountApi(state);
      await saveSession(ANA);
      const user = userEvent.setup();
      renderApp("/account/delete");
      const password = await screen.findByLabelText("Contraseña");
      expect(screen.getByText(/seguirá cobrando/)).toBeVisible();
      await user.click(screen.getByRole("button", { name: "Gestionar en " + store }));
      expect(open).toHaveBeenCalledWith(url);
      await user.type(password, "secret-pass");
      await user.click(screen.getByRole("button", { name: "Eliminar mi cuenta" }));
      await waitFor(() => expect(currentLocation()?.pathname).toBe("/(auth)/login"));
      expect(state.deletion).toEqual(SCHEDULED);
    },
  );

  it("explains each responsibility to hand over instead of offering the request", async () => {
    accountApi({
      deletion: {
        deletion: { status: "active" },
        blockers: [
          {
            kind: "active-captain",
            competitionId: "c-1",
            competitionName: "Apertura",
            teamId: "t-1",
            teamName: "Halcones",
          },
        ],
      },
    });
    await saveSession(ANA);
    renderApp("/account/delete");

    expect(await screen.findByText(/capitán de Halcones en Apertura/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Eliminar mi cuenta" })).toBeNull();
  });

  it("can request deletion again immediately after cancelling with a fresh cached status", async () => {
    const state = { deletion: SCHEDULED as unknown };
    accountApi(state);
    await saveSession(ANA);
    const user = userEvent.setup();
    const queryClient = createMobileQueryClient();
    renderApp("/account/deletion-scheduled", { queryClient });

    await screen.findByText("Tu cuenta se eliminará el 10 de diciembre de 2026");
    await user.click(screen.getByRole("button", { name: "Cancelar eliminación" }));
    await user.click(await screen.findByRole("tab", { name: "Perfil" }));
    await user.click(await screen.findByRole("button", { name: "Cuenta" }));
    await user.click(await screen.findByRole("button", { name: "Eliminar cuenta" }));

    expect(await screen.findByLabelText("Contraseña")).toBeInTheDocument();
    expect(screen.queryByText("Tu cuenta se eliminará el 10 de diciembre de 2026")).toBeNull();
    queryClient.clear();
  });

  it("signs in to the grace screen only, and cancelling restores the app", async () => {
    const state = { deletion: SCHEDULED as unknown };
    accountApi(state, {
      "/players/me/profile": () => Response.json({ code: "x", messageKey: "x" }, { status: 503 }),
    });
    await saveSession(ANA);
    const user = userEvent.setup();
    renderApp("/player");

    await waitFor(() => expect(currentLocation()?.pathname).toBe("/account/deletion-scheduled"));
    expect(
      await screen.findByText("Tu cuenta se eliminará el 10 de diciembre de 2026"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Cancelar eliminación" }));

    await waitFor(() => expect(currentLocation()?.pathname).toBe("/player"));
    expect(state.deletion).toEqual(ACTIVE);
  });
});

describe("sessions on mobile", () => {
  it("lists this device first and signs another session out right away", async () => {
    const revoked: unknown[] = [];
    accountApi(
      { deletion: ACTIVE },
      {
        "/api/auth/list-sessions": () =>
          Response.json([
            {
              id: "s-web",
              token: "web-token",
              createdAt: "2026-11-01T10:00:00.000Z",
              updatedAt: "2026-11-09T10:00:00.000Z",
              expiresAt: "2026-12-01T10:00:00.000Z",
              userAgent: "Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 Safari/537.36",
            },
            {
              id: "s-phone",
              token: ANA.token,
              createdAt: "2026-11-02T10:00:00.000Z",
              updatedAt: "2026-11-03T10:00:00.000Z",
              expiresAt: "2026-12-02T10:00:00.000Z",
              userAgent: "okhttp/4.12.0",
            },
          ]),
        "/api/auth/revoke-session": (_url, init) => {
          revoked.push(JSON.parse(String(init?.body)));
          return Response.json({ status: true });
        },
      },
    );
    await saveSession(ANA);
    const user = userEvent.setup();
    renderApp("/account/sessions");

    expect(await screen.findByText("App de Futrob · Esta sesión")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cerrar la sesión de Chrome en Windows" }));

    await waitFor(() => expect(revoked).toEqual([{ token: "web-token" }]));
  });
});

describe("email verification on mobile", () => {
  it("resends verification from a rejected invitation without redeeming it again", async () => {
    const changeAppState = mockAppState();
    let emailVerified = false;
    const accept = vi.fn(() =>
      Response.json(
        {
          code: "organizations.invitation_invalid",
          messageKey: "errors.organizations.invitation_invalid",
        },
        { status: 409 },
      ),
    );
    const resends: unknown[] = [];
    accountApi(
      { deletion: ACTIVE },
      {
        "/competitions/invitations/accept": accept,
        "/api/auth/get-session": () =>
          Response.json({ user: { email: ANA.user.email, emailVerified } }),
        "/api/auth/send-verification-email": (_url, init) => {
          resends.push(JSON.parse(String(init?.body)));
          return Response.json({ status: true });
        },
      },
    );
    await saveSession(ANA);
    const user = userEvent.setup();
    renderApp("/invitations/accept/directed-test", { queryClient: createMobileQueryClient() });
    expect(await screen.findByText(/vuelve a la app para reintentar/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Enviar otro enlace" }));
    expect(await screen.findByText(/Te enviamos otro enlace/)).toBeInTheDocument();
    expect(resends).toEqual([{ email: ANA.user.email, callbackURL: "/verify-email" }]);
    act(() => changeAppState("background"));
    emailVerified = true;
    act(() => changeAppState("active"));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Enviar otro enlace" })).toBeNull(),
    );
    expect(accept).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeEnabled();
  });

  it("reminds an unverified account and sends another link to the web landing page", async () => {
    const resends: unknown[] = [];
    accountApi(
      { deletion: ACTIVE },
      {
        "/players/me/profile": () => Response.json({ code: "x", messageKey: "x" }, { status: 503 }),
        "/api/auth/get-session": () =>
          Response.json({ user: { email: ANA.user.email, emailVerified: false } }),
        "/api/auth/send-verification-email": (_url, init) => {
          resends.push(JSON.parse(String(init?.body)));
          return Response.json({ status: true });
        },
      },
    );
    await saveSession(ANA);
    const user = userEvent.setup();
    renderApp("/player");

    expect(await screen.findByText(/enviamos un enlace a ana@club\.mx/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reenviar enlace" }));

    expect(
      await screen.findByText("Te enviamos otro enlace. Vence en 1 hora."),
    ).toBeInTheDocument();
    expect(resends).toEqual([{ email: ANA.user.email, callbackURL: "/verify-email" }]);
  });

  it("shows nothing once the email is verified", async () => {
    const checked = Promise.withResolvers<void>();
    accountApi(
      { deletion: ACTIVE },
      {
        "/players/me/profile": () => Response.json({ code: "x", messageKey: "x" }, { status: 503 }),
        "/api/auth/get-session": () => {
          checked.resolve();
          return Response.json({ user: { email: ANA.user.email, emailVerified: true } });
        },
      },
    );
    await saveSession(ANA);
    renderApp("/player");

    await checked.promise;
    // The personal shell rendered, yet no reminder.
    expect(await screen.findByRole("button", { name: /Cambiar de contexto/ })).toBeInTheDocument();
    expect(screen.queryByText("Confirma tu correo")).toBeNull();
  });

  /** Mounts the notice, then returns to its screen and to the app, each more than 30 s later. */
  async function returnsToNotice(emailVerified: boolean) {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-01T12:00:00.000Z") });
    const changeAppState = mockAppState();
    const { requests } = accountApi(
      { deletion: ACTIVE },
      {
        "/api/auth/get-session": () =>
          Response.json({ user: { email: ANA.user.email, emailVerified } }),
      },
    );
    await saveSession(ANA);
    const client = createMobileQueryClient();
    render(
      <SessionQueryClientProvider client={client}>
        <EmailVerificationNotice />
      </SessionQueryClientProvider>,
    );
    const settled = () =>
      waitFor(() => {
        expect(client.isFetching()).toBe(0);
        expect(client.getQueryCache().getAll()[0]?.state.data).toBeDefined();
      });
    await settled();
    expect(requests).toHaveLength(1);

    act(() => setTestScreenFocused(false));
    vi.setSystemTime(new Date("2026-10-01T12:00:31.000Z"));
    act(() => setTestScreenFocused(true));
    await settled();
    act(() => changeAppState("background"));
    vi.setSystemTime(new Date("2026-10-01T12:01:02.000Z"));
    act(() => changeAppState("active"));
    await settled();
    return { client, requests, settled };
  }

  it("asks once per session when the email is verified", async () => {
    const { client, requests, settled } = await returnsToNotice(true);
    expect(requests.map(({ path }) => path)).toEqual(["/api/auth/get-session"]);

    await act(() => saveSession({ ...ANA, token: "next-token" }));
    await waitFor(() => expect(requests).toHaveLength(2));
    await settled();
    client.clear();
  });

  it("asks again on every return while the email is unverified", async () => {
    const { client, requests } = await returnsToNotice(false);
    expect(requests).toHaveLength(3);
    client.clear();
  });
});
