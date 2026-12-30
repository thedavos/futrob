import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { OnboardingStatusDto } from "@futrob/api-contracts";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { createMobileQueryClient } from "@/modules/query/create-query-client";
import { mockAppState } from "../../../test/app-state";
import { currentLocation } from "../../../test/expo-router";
import { installFakeApi } from "../../../test/fake-api";
import { cleanupApp, renderApp } from "../../../test/render-app";
import {
  clearOnboardingDraft,
  clearPendingInvitation,
  emptyOnboardingDraft,
  peekPendingInvitation,
  saveOnboardingDraft,
  savePendingInvitation,
} from "./onboarding-draft";
import { resetInvitationLinkAcceptForTests } from "./invitation-link-accept";
import { clearSession, saveSession } from "./session-store";

const competitionInvitation = {
  organizationId: "org",
  organizationName: "Liga Norte",
  competitionId: "competition",
  competitionName: "Copa Norte",
  competitionRole: "player",
  expiresAt: "2026-12-31T00:00:00.000Z",
};

function invalidInvitation() {
  return Response.json(
    {
      code: "organizations.invitation_invalid",
      messageKey: "errors.organizations.invitation_invalid",
    },
    { status: 409 },
  );
}

/** Keeps the progress the app saves, like the API does. */
function installOnboardingApi(
  saved: Partial<OnboardingStatusDto> = {},
  invitationPreview = () => Response.json(competitionInvitation),
) {
  let status: OnboardingStatusDto = {
    completed: false,
    completedAt: null,
    version: null,
    path: null,
    currentStep: "intention",
    ...saved,
  };
  return installFakeApi({
    "/identity/onboarding": (_url, init) => {
      if (init?.method === "PATCH") {
        status = { ...status, ...(JSON.parse(String(init.body)) as Partial<OnboardingStatusDto>) };
      }
      return Response.json(status);
    },
    "/organizations/name-availability": () => Response.json({ available: true }),
    "/identity/onboarding/invitation/preview": invitationPreview,
  });
}

beforeEach(() =>
  saveSession({ token: "token-ana", user: { id: "ana", name: "Ana", email: "a@x.mx" } }),
);

afterEach(async () => {
  cleanupApp();
  resetInvitationLinkAcceptForTests();
  await clearOnboardingDraft();
  await clearPendingInvitation();
  await clearSession();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("walks a new account through the player steps to the review without reloading", async () => {
  installOnboardingApi();
  const user = userEvent.setup();
  renderApp("/(onboarding)/welcome", { queryClient: createMobileQueryClient() });

  await user.click(await screen.findByRole("textbox", { name: "ID de EA" }));
  await user.paste("AnaEA");
  await user.click(screen.getByRole("button", { name: "Elige tu plataforma" }));
  await user.click(await screen.findByText("PlayStation"));
  await user.click(screen.getByRole("button", { name: "Continuar" }));
  await screen.findByRole("textbox", { name: "Nombre o ID del club" });
  await user.click(screen.getByRole("button", { name: "Continuar" }));

  expect(await screen.findByText("AnaEA")).toBeInTheDocument();
  expect(currentLocation()?.pathname).toBe("/(onboarding)/review");

  // An edit started from the review comes back to it.
  await user.click(screen.getByRole("button", { name: "Editar Cuenta de juego" }));
  await user.click(await screen.findByRole("textbox", { name: "ID de EA" }));
  await user.paste("10");
  await user.click(screen.getByRole("button", { name: "Continuar" }));
  await screen.findByRole("textbox", { name: "Nombre o ID del club" });
  await user.click(screen.getByRole("button", { name: "Continuar" }));

  expect(await screen.findByText("AnaEA10")).toBeInTheDocument();
});

it("selects an EA cross-play club without changing the Xbox account", async () => {
  const api = installOnboardingApi({ path: "player", currentStep: "club" });
  await saveOnboardingDraft("ana", {
    ...emptyOnboardingDraft(),
    path: "player",
    gameAccount: { identifier: "AnaEA", platform: "xbox" },
  });
  const club = {
    providerKey: "ea-clubs",
    externalClubId: "148218",
    name: "Peru FC",
    platform: "common-gen5",
    gameEdition: "fc27",
    imageUrl: null,
  };
  api.routes["/game-data/clubs/search"] = (url) =>
    Response.json({ clubs: url.searchParams.get("platform") === club.platform ? [club] : [] });
  const user = userEvent.setup();
  renderApp("/(onboarding)/club", { queryClient: createMobileQueryClient() });
  await user.type(await screen.findByRole("textbox", { name: "Nombre o ID del club" }), "Peru");
  await user.click(screen.getByRole("button", { name: "Buscar" }));
  await user.click(await screen.findByRole("button", { name: /Peru FC · Seleccionar/ }));
  await user.click(await screen.findByRole("button", { name: "Elegir Peru FC" }));

  expect(await screen.findByText("Xbox")).toBeInTheDocument();
  expect(screen.getByText("Peru FC")).toBeInTheDocument();
  expect(currentLocation()?.pathname).toBe("/(onboarding)/review");
});

it("keeps the organization path on its first step", async () => {
  installOnboardingApi({ path: "organization", currentStep: "organization" });
  const user = userEvent.setup();
  renderApp("/(onboarding)/organization", { queryClient: createMobileQueryClient() });
  await user.click(await screen.findByRole("textbox", { name: "Nombre de la organización" }));
  await user.paste("Liga Norte");
  await user.click(screen.getByRole("button", { name: "Continuar" }));

  expect(await screen.findByText("Nombre de la organización: Liga Norte")).toBeInTheDocument();
});

it("checks a restored invitation when the review opens from the game account", async () => {
  installOnboardingApi({ path: "invitation", currentStep: "game-account" });
  await saveOnboardingDraft("ana", {
    ...emptyOnboardingDraft(),
    path: "invitation",
    invitationToken: "private-token",
  });
  const user = userEvent.setup();
  renderApp("/(onboarding)/game-account", { queryClient: createMobileQueryClient() });

  await user.click(await screen.findByRole("button", { name: "Continuar" }));

  expect(await screen.findByText("Liga Norte · Copa Norte")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Confirmar" })).toBeEnabled();
});

it("opens the review with a way back when the restored invitation expired", async () => {
  installOnboardingApi({ path: "invitation", currentStep: "game-account" }, () =>
    Response.json(
      {
        code: "organizations.invitation_expired",
        messageKey: "errors.organizations.invitation_expired",
        requestId: "8ef98de4-a8ab-4e88-a864-b36857421667",
      },
      { status: 400 },
    ),
  );
  await saveOnboardingDraft("ana", {
    ...emptyOnboardingDraft(),
    path: "invitation",
    invitationToken: "private-token",
  });
  const user = userEvent.setup();
  renderApp("/(onboarding)/game-account", { queryClient: createMobileQueryClient() });

  await user.click(await screen.findByRole("button", { name: "Continuar" }));

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "La invitación no es válida o ya no está disponible.",
  );
  expect(screen.getByRole("button", { name: "Confirmar" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Atrás" })).toBeEnabled();
});

it("opens a pending competition invitation with its code ready for the player", async () => {
  const api = installOnboardingApi();
  api.routes["/invitations/preview"] = () =>
    Response.json({ kind: "competition", ...competitionInvitation });
  await savePendingInvitation("copa-norte");

  renderApp("/(onboarding)/welcome", { queryClient: createMobileQueryClient() });

  expect(await screen.findByRole("textbox", { name: "Código de invitación" })).toHaveValue(
    "copa-norte",
  );
  expect(currentLocation()?.pathname).toBe("/(onboarding)/invitation");
  expect(await peekPendingInvitation()).toBeNull();
});

it("routes a pending organization invitation through personal onboarding instead of competition onboarding (#565)", async () => {
  let status: OnboardingStatusDto = {
    completed: false,
    completedAt: null,
    version: null,
    path: null,
    currentStep: "intention",
  };
  installFakeApi({
    "/identity/onboarding": (_url, init) => {
      if (init?.method === "PATCH") {
        status = { ...status, ...(JSON.parse(String(init.body)) as Partial<OnboardingStatusDto>) };
      }
      return Response.json(status);
    },
    "/invitations/preview": () =>
      Response.json({
        kind: "organization",
        organizationId: "org-1",
        organizationName: "Liga Staff",
        role: "staff",
        expiresAt: "2026-12-31T00:00:00.000Z",
      }),
  });
  await savePendingInvitation("org-staff-new-account");

  renderApp("/(onboarding)/welcome", { queryClient: createMobileQueryClient() });

  await waitFor(() => expect(currentLocation()?.pathname).toBe("/(onboarding)/review"));
  expect(await peekPendingInvitation()).toBe("org-staff-new-account");
});

it("redirects interrupted organization onboarding to personal review when an organization invitation is pending (#565)", async () => {
  let status: OnboardingStatusDto = {
    completed: false,
    completedAt: null,
    version: null,
    path: "organization",
    currentStep: "organization",
  };
  installFakeApi({
    "/identity/onboarding": (_url, init) => {
      if (init?.method === "PATCH") {
        status = { ...status, ...(JSON.parse(String(init.body)) as Partial<OnboardingStatusDto>) };
      }
      return Response.json(status);
    },
    "/invitations/preview": () =>
      Response.json({
        kind: "organization",
        organizationId: "org-1",
        organizationName: "Liga Staff",
        role: "staff",
        expiresAt: "2026-12-31T00:00:00.000Z",
      }),
  });
  await saveOnboardingDraft("ana", {
    ...emptyOnboardingDraft(),
    path: "organization",
    organizationName: "Borrador",
  });
  await savePendingInvitation("org-staff-interrupted");

  renderApp("/(onboarding)/organization", { queryClient: createMobileQueryClient() });

  await waitFor(() => expect(currentLocation()?.pathname).toBe("/(onboarding)/review"));
  expect(await peekPendingInvitation()).toBe("org-staff-interrupted");
});

it("clears warm onboarding cache when opening an organization invitation link right after visiting organization setup (#565)", async () => {
  let status: OnboardingStatusDto = {
    completed: false,
    completedAt: null,
    version: null,
    path: "organization",
    currentStep: "organization",
  };
  let previewCalls = 0;
  installFakeApi({
    "/identity/onboarding": (_url, init) => {
      if (init?.method === "PATCH") {
        status = { ...status, ...(JSON.parse(String(init.body)) as Partial<OnboardingStatusDto>) };
      }
      return Response.json(status);
    },
    "/invitations/preview": () => {
      previewCalls += 1;
      return Response.json({
        kind: "organization",
        organizationId: "org-1",
        organizationName: "Liga Staff",
        role: "staff",
        expiresAt: "2026-12-31T00:00:00.000Z",
      });
    },
  });
  await saveOnboardingDraft("ana", {
    ...emptyOnboardingDraft(),
    path: "organization",
    organizationName: "Borrador",
  });

  const queryClient = createMobileQueryClient();
  // Step 1: visit organization creation so the onboarding-flow query is warm in cache.
  renderApp("/(onboarding)/organization", { queryClient });
  expect(await screen.findByText("Nombre de la organización")).toBeInTheDocument();
  cleanupApp();

  // Step 2: immediately open the staff deep link with the same warm QueryClient.
  renderApp("/invitations/accept/org-staff-warm", { queryClient });
  await waitFor(() => expect(currentLocation()?.pathname).toBe("/(onboarding)/review"));
  expect(previewCalls).toBe(1);
  expect(await peekPendingInvitation()).toBe("org-staff-warm");
});

it("resends verification from welcome and retries the same directed invitation after verification", async () => {
  const changeAppState = mockAppState();
  const user = userEvent.setup();
  const api = installOnboardingApi();
  let verified = false;
  const resends: unknown[] = [];
  api.routes["/api/auth/get-session"] = () =>
    Response.json({ user: { email: "a@x.mx", emailVerified: verified } });
  api.routes["/api/auth/send-verification-email"] = (_url, init) => {
    resends.push(JSON.parse(String(init?.body)));
    return Response.json({ status: true });
  };
  api.routes["/invitations/preview"] = (_url, init) =>
    verified && JSON.parse(String(init?.body)).token === "directed-unverified-token"
      ? Response.json({ kind: "competition", ...competitionInvitation })
      : invalidInvitation();
  await savePendingInvitation("directed-unverified-token");

  renderApp("/(onboarding)/welcome", { queryClient: createMobileQueryClient() });

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "La invitación no es válida o ya no está disponible.",
  );
  expect(await peekPendingInvitation()).toBe("directed-unverified-token");
  await user.click(await screen.findByRole("button", { name: "Enviar otro enlace" }));
  expect(await screen.findByText(/Te enviamos otro enlace/)).toBeInTheDocument();
  expect(resends).toEqual([{ email: "a@x.mx", callbackURL: "/verify-email" }]);
  act(() => changeAppState("background"));
  verified = true;
  act(() => changeAppState("active"));
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: "Enviar otro enlace" })).toBeNull(),
  );
  await user.click(screen.getByRole("button", { name: "Reintentar" }));
  expect(await screen.findByRole("textbox", { name: "Código de invitación" })).toHaveValue(
    "directed-unverified-token",
  );
  expect(await peekPendingInvitation()).toBeNull();
});

async function installReviewWithSecondLink() {
  const api = installOnboardingApi({ path: "invitation", currentStep: "review" });
  await saveOnboardingDraft("ana", {
    ...emptyOnboardingDraft(),
    path: "invitation",
    invitationToken: "saved-code",
  });
  await savePendingInvitation("second-link");
  api.routes["/invitations/preview"] = invalidInvitation;
  return api;
}

it("confirms the saved competition while a second invitation awaits explicit retry", async () => {
  const user = userEvent.setup();
  const api = await installReviewWithSecondLink();
  const confirmations: unknown[] = [];
  api.routes["/identity/onboarding/invitation"] = (_url, init) => {
    confirmations.push(JSON.parse(String(init?.body)));
    api.routes["/identity/onboarding"] = () =>
      Response.json({
        path: "invitation",
        completed: true,
        completedAt: "2026-12-30T00:00:00.000Z",
        version: 1,
        currentStep: null,
      });
    return Response.json({
      ...competitionInvitation,
      role: "member",
      gameAccount: null,
      profile: { id: "ana", createdAt: "2026-12-30T00:00:00.000Z" },
      destination: { kind: "competition", organizationId: "org", competitionId: "competition" },
    });
  };

  renderApp("/(onboarding)/review", { queryClient: createMobileQueryClient() });
  expect(await screen.findByText("Liga Norte · Copa Norte")).toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent("Puedes confirmar la invitación guardada");
  expect(screen.getByRole("button", { name: "Reintentar" })).toBeEnabled();
  expect(await peekPendingInvitation()).toBe("second-link");
  await user.click(screen.getByRole("button", { name: "Confirmar" }));
  await waitFor(() =>
    expect(currentLocation()?.pathname).toBe("/orgs/org/competitions/competition"),
  );
  expect(confirmations).toEqual([{ token: "saved-code", gameAccount: null }]);
  expect(api.requests.some((request) => request.path === "/invitations/accept")).toBe(false);
});

it("keeps a verified second link separate from the saved draft until the player retries", async () => {
  const user = userEvent.setup();
  const api = await installReviewWithSecondLink();
  renderApp("/(onboarding)/review");
  await screen.findByText("Liga Norte · Copa Norte");
  cleanupApp();

  api.routes["/invitations/preview"] = () =>
    Response.json({ kind: "competition", ...competitionInvitation });
  renderApp("/(onboarding)/review");
  expect(await screen.findByText("Liga Norte · Copa Norte")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Reintentar" }));
  expect(await screen.findByRole("textbox", { name: "Código de invitación" })).toHaveValue(
    "second-link",
  );
});

it("discards an expired second link without losing the saved invitation", async () => {
  const api = await installReviewWithSecondLink();
  api.routes["/invitations/preview"] = () =>
    Response.json(
      {
        code: "organizations.invitation_expired",
        messageKey: "errors.organizations.invitation_expired",
      },
      { status: 400 },
    );

  renderApp("/(onboarding)/review");
  expect(await screen.findByText("Liga Norte · Copa Norte")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Confirmar" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
  expect(await peekPendingInvitation()).toBeNull();
});

it("offers the directed link after personal onboarding and redeems it only when requested", async () => {
  const user = userEvent.setup();
  const changeAppState = mockAppState();
  const api = installOnboardingApi({ path: "player", currentStep: "review" });
  let verified = false;
  const accepted: unknown[] = [];
  api.routes["/api/auth/get-session"] = () =>
    Response.json({ user: { email: "a@x.mx", emailVerified: verified } });
  api.routes["/invitations/preview"] = invalidInvitation;
  api.routes["/identity/onboarding/player"] = () => {
    api.routes["/identity/onboarding"] = () =>
      Response.json({
        completed: true,
        completedAt: "2026-12-30T00:00:00.000Z",
        version: 1,
        path: "player",
        currentStep: null,
      });
    return Response.json({
      profile: { id: "ana", createdAt: "2026-12-30T00:00:00.000Z" },
      gameAccount: null,
      externalClubs: [],
      externalClubAssociation: "skipped",
      destination: "personal",
    });
  };
  api.routes["/invitations/accept"] = (_url, init) => {
    accepted.push(JSON.parse(String(init?.body)));
    if (!verified) return invalidInvitation();
    return Response.json({
      organizationId: "org-1",
      organizationName: "Liga",
      role: "staff",
      competitionId: null,
      competitionName: null,
      competitionRole: null,
      destination: { kind: "organization", organizationId: "org-1" },
    });
  };
  renderApp("/invitations/accept/directed-link", { queryClient: createMobileQueryClient() });
  await screen.findByRole("button", { name: "Enviar otro enlace" });
  act(() => changeAppState("background"));
  verified = true;
  act(() => changeAppState("active"));
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: "Enviar otro enlace" })).toBeNull(),
  );
  await user.click(screen.getByRole("button", { name: "Entrar a Futrob" }));
  await waitFor(() => expect(currentLocation()?.pathname).toBe("/player"));
  const retry = await screen.findByRole("button", { name: "Reintentar invitación" });
  expect(accepted).toEqual([]);
  await user.click(retry);
  await waitFor(() => expect(currentLocation()?.pathname).toBe("/orgs/org-1"));
  expect(accepted).toEqual([{ token: "directed-link" }]);
  expect(await peekPendingInvitation()).toBeNull();
});

it("allows recovery from pending invitations after restarting without mixing the link into history", async () => {
  const api = installOnboardingApi({
    completed: true,
    completedAt: "2026-12-30T00:00:00.000Z",
    version: 1,
    path: "player",
    currentStep: null,
  });
  api.routes["/players/me/entry-invitations"] = () => Response.json({ invitations: [] });
  api.routes["/players/me/roster-invitations"] = () => Response.json({ invitations: [] });
  api.routes["/invitations/accept"] = invalidInvitation;
  await savePendingInvitation("saved-link", "retry");
  const user = userEvent.setup();
  renderApp("/player/invitations");
  await screen.findByRole("button", { name: "Reintentar invitación" });
  expect(screen.queryByText("No hay invitaciones")).toBeNull();
  await user.click(screen.getByText("Historial"));
  expect(await screen.findByText("No hay invitaciones")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Reintentar invitación" })).toBeNull();
  expect(api.requests.some((request) => request.path === "/invitations/accept")).toBe(false);
  await user.click(screen.getByText("Pendientes"));
  await user.click(await screen.findByRole("button", { name: "Reintentar invitación" }));
  await user.click(await screen.findByRole("button", { name: "Ir al inicio" }));
  await waitFor(() => expect(currentLocation()?.pathname).toBe("/player"));
  expect(await peekPendingInvitation()).toBeNull();
  expect(screen.queryByRole("button", { name: "Reintentar invitación" })).toBeNull();
  expect(api.requests.filter((request) => request.path === "/invitations/accept")).toHaveLength(1);
});
