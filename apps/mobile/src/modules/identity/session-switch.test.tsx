import { logout } from "./session-lifecycle";
import { QueryClientProvider } from "@tanstack/react-query";
import { useAssociateClub } from "../player-space/player-space-data";
import { useRememberedPersonalClub } from "../navigation/personal-club";
import { act, renderHook, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { saveOnboardingProgressRequestSchema } from "@futrob/api-contracts";
import type {
  OnboardingStatusDto,
  GetMyPlayerProfileResponse,
  MembershipSummaryDto,
} from "@futrob/api-contracts";
import type { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createMobileQueryClient } from "@/modules/query/create-query-client";
import { clearSession, getSession, saveSession } from "./session-store";
import {
  profile,
  snapshot,
  invitation,
  lastMatch,
  gameProfile,
} from "../player-home/player-home.fixtures";
import { currentLocation } from "../../../test/expo-router";
import { apiError, installFakeApi, type FakeRoute } from "../../../test/fake-api";
import { cleanupApp, renderApp } from "../../../test/render-app";

type Account = {
  readonly token: string;
  readonly user: { readonly id: string; readonly name: string; readonly email: string };
  profile: GetMyPlayerProfileResponse;
  memberships: MembershipSummaryDto[];
  pendingInvitations: number;
  revoked: boolean;
};

const competitions = (() => {
  const source = snapshot().competitions;
  if (source.kind !== "ready") throw new Error("Fixture competitions must be ready");
  return source.data;
})();

function accounts() {
  const ana: Account = {
    token: "token-ana",
    user: { id: "actor-ana", name: "Ana", email: "ana@club.mx" },
    profile,
    memberships: [
      {
        organizationId: "org-ana",
        organizationName: "Liga de Ana",
        organizationSlug: "liga-de-ana",
        organizationLogo: { kind: "monogram" },
        role: "organizer",
      },
    ],
    pendingInvitations: 2,
    revoked: false,
  };
  const beto: Account = {
    token: "token-beto",
    user: { id: "actor-beto", name: "Beto", email: "beto@club.mx" },
    profile: { ...profile, externalClubs: profile.externalClubs.slice(0, 1) },
    memberships: [],
    pendingInvitations: 1,
    revoked: false,
  };
  return { ana, beto };
}

/** Serves each account's own data by bearer, and Better Auth sign-in/out by email. */
function installAccountsApi({ ana, beto }: ReturnType<typeof accounts>) {
  const byToken = new Map([ana, beto].map((account) => [account.token, account]));
  const signOuts: string[] = [];
  const authorized =
    (serve: (account: Account, url: URL) => Response | Promise<Response>): FakeRoute =>
    (url, init) => {
      const bearer = new Headers(init?.headers).get("Authorization")?.replace(/^Bearer /, "");
      const account = bearer ? byToken.get(bearer) : undefined;
      if (!account || account.revoked) return apiError(401);
      return serve(account, url);
    };
  const api = installFakeApi({
    "/api/auth/sign-in/email": (_url, init) => {
      const { email } = JSON.parse(String(init?.body)) as { email: string };
      const account = [ana, beto].find((candidate) => candidate.user.email === email)!;
      return Response.json({ token: account.token, user: account.user });
    },
    "/api/auth/sign-out": (_url, init) => {
      signOuts.push(new Headers(init?.headers).get("Authorization") ?? "");
      return new Response(null, { status: 200 });
    },
    "/identity/onboarding": authorized(() =>
      Response.json({
        completed: true,
        completedAt: "2026-09-01T00:00:00.000Z",
        version: 1,
        path: "player",
        currentStep: null,
      }),
    ),
    "/identity/account/deletion": authorized(() =>
      Response.json({ deletion: { status: "active" }, blockers: [] }),
    ),
    "/organizations/post-auth-destination": authorized((account) =>
      Response.json({ destination: { kind: "personal" }, memberships: account.memberships }),
    ),
    "/organizations/mine": authorized((account) =>
      Response.json({ memberships: account.memberships }),
    ),
    "/authorization/effective-access": authorized((account) =>
      Response.json({ actorId: account.user.id, scope: {}, roles: [], permissions: [] }),
    ),
    "/players/me": authorized((account) => Response.json(account.profile)),
    "/players/me/recent-matches": authorized(() =>
      Response.json({ status: "ready", matches: [lastMatch] }),
    ),
    "/players/me/game-profile": authorized(() =>
      Response.json({ status: "ready", profile: gameProfile }),
    ),
    "/competitions/mine": authorized(() => Response.json(competitions)),
    "/players/me/next-encounter": authorized(() => Response.json({ encounter: null })),
    "/players/me/roster-invitations": authorized((account) =>
      Response.json({
        invitations: Array.from({ length: account.pendingInvitations }, (_, index) =>
          invitation(`${account.user.id}-invite-${index}`, "pending"),
        ),
      }),
    ),
  });
  return { ...api, signOuts };
}

async function signIn(
  user: ReturnType<typeof userEvent.setup>,
  account: Account,
  password = "contraseña-segura-2026",
) {
  await user.click(await screen.findByPlaceholderText("ejemplo@correo.com"));
  await user.paste(account.user.email);
  await user.click(screen.getByPlaceholderText("Ingresa tu contraseña"));
  await user.paste(password);
  await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));
}

async function signOut(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("tab", { name: "Perfil" }));
  await user.click(await screen.findByRole("button", { name: "Cerrar sesión" }));
  await user.click(
    within(await screen.findByRole("dialog")).getByRole("button", { name: "Cerrar sesión" }),
  );
  await user.click(await screen.findByRole("button", { name: "Iniciar sesión" }));
}

/** Check the clubs available to the current player. */
async function selectorListsClub(
  user: ReturnType<typeof userEvent.setup>,
  name: string,
): Promise<boolean> {
  await user.click(await screen.findByRole("button", { name: /^Cambiar de contexto/ }));
  const dialog = within(await screen.findByRole("dialog"));
  const clubs = within(await dialog.findByRole("list", { name: "Clubes EA" }));
  const listed = clubs.queryByRole("button", { name }) !== null;
  await user.click(dialog.getByRole("button", { name: "Cancelar" }));
  return listed;
}

function renderSignedInApp() {
  const queryClient = createMobileQueryClient();
  renderApp("/", { queryClient });
  return queryClient;
}

function cachedText(queryClient: QueryClient): string {
  return JSON.stringify(
    queryClient
      .getQueryCache()
      .getAll()
      .map((query) => query.state.data),
  );
}

afterEach(async () => {
  cleanupApp();
  await clearSession();
  vi.unstubAllGlobals();
});

it("signs in with a password that the sign-up policy would reject", async () => {
  const { ana, beto } = accounts();
  installAccountsApi({ ana, beto });
  const user = userEvent.setup();
  renderSignedInApp();

  await user.click(await screen.findByRole("button", { name: "Iniciar sesión" }));
  await signIn(user, ana, "sinnumeros");

  expect(await screen.findByText("2 invitaciones por responder")).toBeInTheDocument();
});

describe("switching accounts on one device", () => {
  it("shows the next account only its own profile and home", async () => {
    const { ana, beto } = accounts();
    const api = installAccountsApi({ ana, beto });
    await saveSession(ana);
    const user = userEvent.setup();
    const queryClient = renderSignedInApp();

    expect(await screen.findByText("2 invitaciones por responder")).toBeInTheDocument();
    expect(cachedText(queryClient)).toMatch(/actor-ana/);
    expect(screen.getByRole("button", { name: "MADERAS FC" })).toBeInTheDocument();

    await signOut(user);
    expect(api.signOuts).toEqual([`Bearer ${ana.token}`]);
    expect(cachedText(queryClient)).not.toMatch(/actor-ana|Liga de Ana/);
    await signIn(user, beto);

    expect(await screen.findByText("1 invitación por responder")).toBeInTheDocument();
    expect(currentLocation()).toEqual({ pathname: "/player", params: { club: "club-cuervos" } });
    expect(screen.queryByText("2 invitaciones por responder")).toBeNull();
    expect(screen.queryByRole("button", { name: "MADERAS FC" })).toBeNull();
    await expect(getSession()).resolves.toMatchObject({ token: beto.token, user: beto.user });
  });

  it("shows the next account only its own clubs in the context selector", async () => {
    const { ana, beto } = accounts();
    installAccountsApi({ ana, beto });
    await saveSession(ana);
    const user = userEvent.setup();
    renderSignedInApp();

    expect(await selectorListsClub(user, "MADERAS FC")).toBe(true);

    await signOut(user);
    await signIn(user, beto);

    expect(await screen.findByText("1 invitación por responder")).toBeInTheDocument();
    expect(await selectorListsClub(user, "MADERAS FC")).toBe(false);
  });

  it("never lets a response the previous account left pending reach the next account", async () => {
    const { ana, beto } = accounts();
    const api = installAccountsApi({ ana, beto });
    const anaNextEncounter = Promise.withResolvers<Response>();
    const served = api.routes["/players/me/next-encounter"]!;
    api.routes["/players/me/next-encounter"] = (url, init) =>
      new Headers(init?.headers).get("Authorization") === `Bearer ${ana.token}`
        ? anaNextEncounter.promise
        : served(url, init);
    await saveSession(ana);
    const user = userEvent.setup();
    renderSignedInApp();

    await screen.findByRole("progressbar", { name: "Cargando tu actividad…" });
    await signOut(user);
    await signIn(user, beto);
    expect(await screen.findByText("1 invitación por responder")).toBeInTheDocument();

    await act(async () => anaNextEncounter.resolve(Response.json({ encounter: null })));

    expect(screen.getByText("1 invitación por responder")).toBeInTheDocument();
    expect(await selectorListsClub(user, "MADERAS FC")).toBe(false);
  });

  it("keeps the next account signed in when the previous account's request settles as 401", async () => {
    const { ana, beto } = accounts();
    const api = installAccountsApi({ ana, beto });
    const anaNextEncounter = Promise.withResolvers<Response>();
    const served = api.routes["/players/me/next-encounter"]!;
    api.routes["/players/me/next-encounter"] = (url, init) =>
      new Headers(init?.headers).get("Authorization") === `Bearer ${ana.token}`
        ? anaNextEncounter.promise
        : served(url, init);
    await saveSession(ana);
    const user = userEvent.setup();
    renderSignedInApp();

    await screen.findByRole("progressbar", { name: "Cargando tu actividad…" });
    await signOut(user);
    await signIn(user, beto);
    expect(await screen.findByText("1 invitación por responder")).toBeInTheDocument();

    await act(async () => anaNextEncounter.resolve(apiError(401)));

    await expect(getSession()).resolves.toMatchObject({ token: beto.token });
    expect(screen.getByText("1 invitación por responder")).toBeInTheDocument();
  });

  it.each([200, 401])(
    "ignores a late club association (%i) after switching players",
    async (status) => {
      const { ana, beto } = accounts();
      const api = installAccountsApi({ ana, beto });
      const started = Promise.withResolvers<void>();
      const result = Promise.withResolvers<Response>();
      api.routes["/players/me/external-club"] = () => {
        started.resolve();
        return result.promise;
      };
      await saveSession(ana);
      const client = createMobileQueryClient();
      const hook = renderHook(
        () => ({ associate: useAssociateClub(), club: useRememberedPersonalClub() }),
        {
          wrapper: ({ children }) => (
            <QueryClientProvider client={client}>{children}</QueryClientProvider>
          ),
        },
      );
      const request = hook.result.current.associate.mutateAsync({
        externalClubId: "club-ana",
        providerKey: "ea-clubs",
        name: "Club Ana",
        platform: "ps5",
        gameEdition: "fc27",
        imageUrl: null,
      });
      await started.promise;
      await act(async () => {
        await clearSession();
        await saveSession(beto);
        result.resolve(
          status === 401
            ? apiError(401)
            : Response.json({
                profile: ana.profile.profile,
                externalClub: { ...ana.profile.externalClubs[0], externalClubId: "club-ana" },
              }),
        );
        if (status === 401) await expect(request).rejects.toMatchObject({ status });
        else await request;
      });
      await expect(getSession()).resolves.toMatchObject({ token: beto.token });
      expect(hook.result.current.club).toBeUndefined();
    },
  );

  it("drops the revoked account's data when a 401 sends the user to login", async () => {
    const { ana, beto } = accounts();
    installAccountsApi({ ana, beto });
    await saveSession(ana);
    const user = userEvent.setup();
    const queryClient = renderSignedInApp();

    expect(await screen.findByText("2 invitaciones por responder")).toBeInTheDocument();
    ana.revoked = true;
    await user.click(screen.getByRole("button", { name: /^Cambiar de contexto/ }));

    expect(await screen.findByRole("button", { name: "Iniciar sesión" })).toBeInTheDocument();
    await expect(getSession()).resolves.toBeNull();
    expect(cachedText(queryClient)).not.toMatch(/actor-ana|Liga de Ana/);

    await signIn(user, beto);
    expect(await screen.findByText("1 invitación por responder")).toBeInTheDocument();
    expect(screen.queryByText("2 invitaciones por responder")).toBeNull();
    expect(await selectorListsClub(user, "MADERAS FC")).toBe(false);
  });

  it("reads fresh data when the same account signs back in", async () => {
    const { ana, beto } = accounts();
    installAccountsApi({ ana, beto });
    await saveSession(ana);
    const user = userEvent.setup();
    renderSignedInApp();

    expect(await screen.findByText("2 invitaciones por responder")).toBeInTheDocument();
    await signOut(user);
    ana.pendingInvitations = 3;
    await signIn(user, ana);

    expect(await screen.findByText("3 invitaciones por responder")).toBeInTheDocument();
    expect(screen.queryByText("2 invitaciones por responder")).toBeNull();
  });

  it("keeps the next account open when an earlier sign-out finishes late", async () => {
    const { ana, beto } = accounts();
    const api = installAccountsApi({ ana, beto });
    const started = Promise.withResolvers<void>();
    const result = Promise.withResolvers<Response>();
    api.routes["/api/auth/sign-out"] = () => {
      started.resolve();
      return result.promise;
    };
    await saveSession(ana);
    const showLogin = vi.fn();
    const pending = logout(showLogin);
    await started.promise;
    await saveSession(beto);
    result.resolve(Response.json({ success: true }));
    await pending;
    await expect(getSession()).resolves.toMatchObject({ token: beto.token });
    expect(showLogin).not.toHaveBeenCalled();
  });

  it("still clears the local session and its data when remote sign-out fails", async () => {
    const { ana, beto } = accounts();
    const api = installAccountsApi({ ana, beto });
    api.routes["/api/auth/sign-out"] = () => apiError(503);
    await saveSession(ana);
    const user = userEvent.setup();
    const queryClient = renderSignedInApp();

    expect(await screen.findByText("2 invitaciones por responder")).toBeInTheDocument();
    await signOut(user);
    await expect(getSession()).resolves.toBeNull();
    expect(cachedText(queryClient)).not.toMatch(/actor-ana|Liga de Ana/);

    await signIn(user, beto);
    expect(await screen.findByText("1 invitación por responder")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "MADERAS FC" })).toBeNull();
    expect(await selectorListsClub(user, "MADERAS FC")).toBe(false);
  });
});

it("lets an existing player sign in with a password shorter than the registration minimum", async () => {
  const players = accounts();
  installAccountsApi(players);
  const user = userEvent.setup();
  renderApp("/(auth)/login");

  await signIn(user, players.ana, "Test123");
  expect(await screen.findByText("2 invitaciones por responder")).toBeInTheDocument();
});

it("returns from password recovery without making the player go back through login twice", async () => {
  const user = userEvent.setup();
  renderApp("/");
  await user.click(await screen.findByRole("button", { name: "Iniciar sesión" }));
  await user.click(await screen.findByText("¿Olvidaste tu contraseña?"));
  await user.click(await screen.findByRole("button", { name: "Volver a iniciar sesión" }));
  await user.click(await screen.findByRole("button", { name: "Atrás" }));
  expect(await screen.findByText(/Tu historia en/)).toBeInTheDocument();
});

it("offers login when password recovery was opened directly", async () => {
  const user = userEvent.setup();
  renderApp("/(auth)/forgot-password");
  await user.click(await screen.findByRole("button", { name: "Volver a iniciar sesión" }));
  expect(await screen.findByText("¿Olvidaste tu contraseña?")).toBeInTheDocument();
});

it("offers registration and login before entering the player space", async () => {
  const user = userEvent.setup();
  renderApp("/");
  await user.click(await screen.findByRole("button", { name: "Crear cuenta gratis" }));
  expect(await screen.findByPlaceholderText("Tu nombre")).toBeInTheDocument();
});

it("starts with the EA identifier and lets a new player skip both optional steps", async () => {
  const user = userEvent.setup();
  const { ana, beto } = accounts();
  await saveSession(ana);
  const api = installAccountsApi({ ana, beto });
  let progress: OnboardingStatusDto = {
    completed: false,
    completedAt: null,
    version: null,
    path: null,
    currentStep: "intention",
  };
  api.routes["/identity/onboarding"] = (_url, init) => {
    if (init?.method === "PATCH")
      progress = {
        ...progress,
        ...saveOnboardingProgressRequestSchema.parse(JSON.parse(String(init.body))),
      };
    return Response.json(progress);
  };
  renderSignedInApp();
  await user.click(await screen.findByRole("button", { name: "Ahora no" }));
  expect(await screen.findByLabelText("Nombre o ID del club")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Omitir por ahora" }));
  expect(await screen.findByRole("button", { name: "Entrar a Futrob" })).toBeEnabled();
  expect(progress).toMatchObject({ path: "player", currentStep: "review" });
});

it("keeps the player signed in when the sign-out prompt is dismissed", async () => {
  const { ana, beto } = accounts();
  const api = installAccountsApi({ ana, beto });
  await saveSession(ana);
  renderSignedInApp();
  const user = userEvent.setup();
  await user.click(await screen.findByRole("tab", { name: "Perfil" }));
  await user.click(await screen.findByRole("button", { name: "Cerrar sesión" }));
  await user.click(await screen.findByRole("button", { name: "Cancelar" }));
  await user.click(screen.getByRole("tab", { name: "Inicio" }));
  expect(await screen.findByText("2 invitaciones por responder")).toBeInTheDocument();
  expect(api.signOuts).toHaveLength(0);
});
