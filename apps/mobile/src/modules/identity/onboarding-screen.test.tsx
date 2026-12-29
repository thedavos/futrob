import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { OnboardingStatusDto } from "@futrob/api-contracts";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { createMobileQueryClient } from "@/modules/query/create-query-client";
import { currentLocation } from "../../../test/expo-router";
import { installFakeApi } from "../../../test/fake-api";
import { cleanupApp, renderApp } from "../../../test/render-app";
import {
  clearOnboardingDraft,
  emptyOnboardingDraft,
  saveOnboardingDraft,
} from "./onboarding-draft";
import { clearSession, saveSession } from "./session-store";

/** Keeps the progress the app saves, like the API does. */
function installOnboardingApi(
  saved: Partial<OnboardingStatusDto> = {},
  invitationPreview = () =>
    Response.json({
      organizationId: "org",
      organizationName: "Liga Norte",
      competitionId: "competition",
      competitionName: "Copa Norte",
      competitionRole: "player",
      expiresAt: "2026-12-31T00:00:00.000Z",
    }),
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
  await clearOnboardingDraft();
  await clearSession();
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
