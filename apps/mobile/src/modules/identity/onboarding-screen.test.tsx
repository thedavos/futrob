import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { OnboardingStatusDto } from "@futrob/api-contracts";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { createMobileQueryClient } from "@/modules/query/create-query-client";
import { currentLocation } from "../../../test/expo-router";
import { installFakeApi } from "../../../test/fake-api";
import { cleanupApp, renderApp } from "../../../test/render-app";
import { clearOnboardingDraft } from "./onboarding-draft";
import { clearSession, saveSession } from "./session-store";

/** Keeps the progress the app saves, like the API does. */
function installOnboardingApi() {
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
    "/organizations/name-availability": () => Response.json({ available: true }),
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

it("walks a new account from its first choice to the review without reloading", async () => {
  installOnboardingApi();
  const user = userEvent.setup();
  renderApp("/(onboarding)/welcome", { queryClient: createMobileQueryClient() });

  await user.click(await screen.findByRole("button", { name: "Continuar como jugador" }));
  await user.click(await screen.findByRole("textbox", { name: "Identificador de juego" }));
  await user.paste("AnaEA");
  await user.click(screen.getByRole("button", { name: "Plataforma: playstation" }));
  await user.click(screen.getByRole("button", { name: "Continuar" }));
  await screen.findByRole("textbox", { name: "Buscar club EA" });
  await user.click(screen.getByRole("button", { name: "Continuar" }));

  expect(await screen.findByText("Identificador de juego: AnaEA")).toBeInTheDocument();
  expect(currentLocation()?.pathname).toBe("/(onboarding)/review");

  // An edit started from the review comes back to it.
  await user.click(screen.getByRole("button", { name: "Editar Cuenta de juego" }));
  await user.click(await screen.findByRole("textbox", { name: "Identificador de juego" }));
  await user.paste("10");
  await user.click(screen.getByRole("button", { name: "Continuar" }));
  await screen.findByRole("textbox", { name: "Buscar club EA" });
  await user.click(screen.getByRole("button", { name: "Continuar" }));

  expect(await screen.findByText("Identificador de juego: AnaEA10")).toBeInTheDocument();
});

it("keeps the organization path on its first step", async () => {
  installOnboardingApi();
  const user = userEvent.setup();
  renderApp("/(onboarding)/welcome", { queryClient: createMobileQueryClient() });

  await user.click(await screen.findByRole("button", { name: "Crear una organización" }));
  await user.click(await screen.findByRole("textbox", { name: "Nombre de la organización" }));
  await user.paste("Liga Norte");
  await user.click(screen.getByRole("button", { name: "Continuar" }));

  expect(await screen.findByText("Nombre de la organización: Liga Norte")).toBeInTheDocument();
});
