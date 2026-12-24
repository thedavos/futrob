// @vitest-environment jsdom

import { Activity, StrictMode } from "react";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { ExternalClubDto } from "@futrob/api-contracts";

import {
  OnboardingStoryRouter,
  STORY_EXTERNAL_CLUBS,
  createFakeOnboardingGateway,
} from "./onboarding-story-router.tsx";
import { futrobApiError } from "@futrob/sdk/testing";
import { GameDataClientError } from "@/modules/game-data/presentation/game-data-browser-client.ts";
import { memoryOnboardingDraftStore } from "./onboarding-draft-storage.ts";

import { renderWithFeedback as render } from "@/shared/presentation/presentation-test-provider.tsx";

const auth = vi.hoisted(() => ({ useSession: vi.fn(), sendVerificationEmail: vi.fn() }));
vi.mock("@/modules/identity/auth-client.ts", () => ({ authClient: auth }));

beforeEach(() => {
  auth.useSession.mockReturnValue({ data: null });
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("OnboardingFlowProvider initialization", () => {
  it("does not refocus the step heading when a hidden tab reopens", async () => {
    const flow = (
      <OnboardingStoryRouter
        gateway={createFakeOnboardingGateway()}
        initialPath="/onboarding/intention"
      />
    );
    const view = render(<Activity mode="visible">{flow}</Activity>);
    const title = await screen.findByRole("heading", { name: "¿Cómo quieres empezar?" });
    expect(title).toHaveFocus();
    const choice = screen.getByRole("button", { name: /Usar una invitación/ });
    act(() => choice.focus());
    view.rerender(<Activity mode="hidden">{flow}</Activity>);
    view.rerender(<Activity mode="visible">{flow}</Activity>);
    expect(choice).toHaveFocus();
  });

  it("opens the chosen path from the keyboard and only shows its progress after the choice", async () => {
    const user = userEvent.setup();
    render(
      <OnboardingStoryRouter
        gateway={createFakeOnboardingGateway()}
        initialPath="/onboarding/intention"
      />,
    );
    const choice = await screen.findByRole("button", { name: /Usar una invitación/ });
    expect(screen.queryByRole("button", { name: "Continuar" })).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Progreso del onboarding" })).toBeNull();
    act(() => choice.focus());
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("heading", { name: "¿Tienes una invitación?" })).toHaveFocus();
    expect(screen.getByRole("navigation", { name: "Progreso del onboarding" })).toBeVisible();
  });

  it("keeps the draft on re-entry and clears it when switching paths", async () => {
    const user = userEvent.setup();
    render(
      <OnboardingStoryRouter
        gateway={createFakeOnboardingGateway()}
        initialPath="/onboarding/intention"
      />,
    );
    const choose = async (name: RegExp) => user.click(await screen.findByRole("button", { name }));
    const orgName = () => screen.findByRole("textbox", { name: "Nombre de la organización" });
    await choose(/Organizar torneos/);
    await user.type(await orgName(), "Liga Norte");
    await choose(/^Volver$/);
    await choose(/Organizar torneos/);
    expect(await orgName()).toHaveValue("Liga Norte");
    await choose(/^Volver$/);
    await choose(/Usar una invitación/);
    await choose(/^Volver$/);
    await choose(/Organizar torneos/);
    expect(await orgName()).toHaveValue("");
  });

  it("renders the player path in English", async () => {
    render(
      <OnboardingStoryRouter
        gateway={createFakeOnboardingGateway()}
        initialPath="/onboarding/intention"
        locale="en"
      />,
    );

    fireEvent.click(await screen.findByRole("button", { name: /Start as a player/ }));
    await screen.findByRole("heading", { name: "Which account do you play with?" });
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    await screen.findByRole("heading", { name: "Which club do you play for?" });
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));

    expect(await screen.findByRole("heading", { name: "Confirm your setup" })).toBeTruthy();
    expect(screen.getByText("No club linked yet")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Enter my personal space" })).toBeTruthy();
  });

  it("keeps the onboarding draft when the language changes", async () => {
    const user = userEvent.setup();
    render(
      <OnboardingStoryRouter
        gateway={createFakeOnboardingGateway({ path: "player", currentStep: "game-account" })}
        initialPath="/onboarding/game-account"
      />,
    );

    const identifier = await screen.findByRole("textbox", { name: "Identificador de EA" });
    await user.type(identifier, "gamer23");
    await user.click(screen.getByRole("radio", { name: "PlayStation" }));
    const localeSelect = screen.getByRole("combobox", { name: "Idioma" });
    expect(localeSelect.getAttribute("data-density")).toBe("dense");
    await user.click(localeSelect);
    await user.click(await screen.findByRole("option", { name: "Inglés" }));

    expect(
      await screen.findByRole("heading", { name: "Which account do you play with?" }),
    ).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "EA identifier" })).toHaveValue("gamer23");
    expect(screen.getByRole("radio", { name: "PlayStation" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    expect(screen.getByText("Step 2 of 4 · Account")).toBeTruthy();
    expect(document.documentElement.lang).toBe("en");
  });

  it("pluralizes English club results without translating provider data", async () => {
    render(
      <OnboardingStoryRouter
        gateway={createFakeOnboardingGateway({
          path: "player",
          currentStep: "club",
          clubs: STORY_EXTERNAL_CLUBS.slice(0, 2),
        })}
        initialPath="/onboarding/club"
        locale="en"
      />,
    );

    fireEvent.change(await screen.findByRole("textbox", { name: "Club name" }), {
      target: { value: "Fera" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Search clubs" }));

    expect(await screen.findByText("2 clubs found.")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Fera Enjaulada/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Fera Night Owls/ })).toBeTruthy();
  });

  it("renders a legacy actor from route data under StrictMode", async () => {
    const gateway = createFakeOnboardingGateway({
      path: null,
      currentStep: "intention",
    });

    render(
      <StrictMode>
        <OnboardingStoryRouter gateway={gateway} initialPath="/onboarding/intention" />
      </StrictMode>,
    );

    expect(await screen.findByRole("heading", { name: "¿Cómo quieres empezar?" })).toBeTruthy();
    expect(screen.queryByText("Preparando tu cuenta…")).toBeNull();
  });

  it("resumes at the stored step when no earlier step is missing data", async () => {
    const gateway = createFakeOnboardingGateway({
      path: "player",
      currentStep: "game-account",
    });

    render(
      <StrictMode>
        <OnboardingStoryRouter gateway={gateway} initialPath="/onboarding/intention" />
      </StrictMode>,
    );

    expect(await screen.findByRole("heading", { name: "¿Con qué cuenta juegas?" })).toBeTruthy();
  });

  it("restores the draft after a reload and resumes where the actor left", async () => {
    const draftStore = memoryOnboardingDraftStore();
    const first = render(
      <OnboardingStoryRouter
        draftStore={draftStore}
        gateway={createFakeOnboardingGateway()}
        initialPath="/onboarding/intention"
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: /Organizar torneos/ }));
    const name = await screen.findByRole("textbox", { name: "Nombre de la organización" });
    fireEvent.change(name, { target: { value: "Liga Norte" } });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    await screen.findByRole("heading", { name: "Confirma tu configuración" });
    expect(screen.getByText("Puedes editar tus datos antes de confirmar.")).toBeVisible();
    first.unmount();

    render(
      <OnboardingStoryRouter
        draftStore={draftStore}
        gateway={createFakeOnboardingGateway({ path: "organization", currentStep: "review" })}
        initialPath="/onboarding/intention"
      />,
    );

    expect(await screen.findByRole("heading", { name: "Confirma tu configuración" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Volver" }));
    expect(
      await screen.findByRole("textbox", { name: "Nombre de la organización" }),
    ).toHaveProperty("value", "Liga Norte");
  });

  it("edits a completed review row from its relevant step", async () => {
    render(
      <OnboardingStoryRouter
        gateway={createFakeOnboardingGateway()}
        initialPath="/onboarding/intention"
      />,
    );

    fireEvent.click(await screen.findByRole("button", { name: /Empezar como jugador/ }));
    await screen.findByRole("heading", { name: "¿Con qué cuenta juegas?" });
    const account = await screen.findByRole("textbox", { name: "Identificador de EA" });
    fireEvent.change(account, { target: { value: "gamer23" } });
    expect(screen.queryByText("Edición del juego")).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Nintendo Switch 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar y continuar" }));
    await screen.findByRole("heading", { name: "¿Cuál es tu club?" });
    const platformTrigger = screen.getByRole("combobox", {
      name: "Plataforma EA para la búsqueda",
    });
    expect(
      platformTrigger.querySelector("[data-platform-logo]")?.getAttribute("data-platform-logo"),
    ).toBe("nintendo-switch-2");
    fireEvent.click(screen.getByRole("button", { name: "Omitir por ahora" }));
    await screen.findByRole("heading", { name: "Confirma tu configuración" });
    fireEvent.click(screen.getByRole("button", { name: "Editar cuenta de juego" }));

    expect(await screen.findByRole("heading", { name: "¿Con qué cuenta juegas?" })).toBeTruthy();
  });

  it("keeps the draft after a reload when progress writes failed and the server has no path", async () => {
    const draftStore = memoryOnboardingDraftStore();
    const failing = () => createFakeOnboardingGateway({ failSave: true });
    const first = render(
      <OnboardingStoryRouter
        draftStore={draftStore}
        gateway={failing()}
        initialPath="/onboarding/intention"
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: /Organizar torneos/ }));
    const name = await screen.findByRole("textbox", { name: "Nombre de la organización" });
    fireEvent.change(name, { target: { value: "Liga Norte" } });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    await screen.findByRole("heading", { name: "Confirma tu configuración" });
    first.unmount();

    render(
      <OnboardingStoryRouter
        draftStore={draftStore}
        gateway={failing()}
        initialPath="/onboarding/intention"
      />,
    );

    expect(await screen.findByRole("heading", { name: "Confirma tu configuración" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Volver" }));
    expect(
      await screen.findByRole("textbox", { name: "Nombre de la organización" }),
    ).toHaveProperty("value", "Liga Norte");
  });

  it("keeps the invitation while a new recipient resends and verifies their email", async () => {
    const email = "recipient@example.test";
    auth.useSession.mockReturnValue({ data: { user: { email, emailVerified: false } } });
    auth.sendVerificationEmail.mockResolvedValue({ error: null });
    const gateway = createFakeOnboardingGateway();
    const accept = vi.spyOn(gateway, "acceptInvitation");
    render(
      <OnboardingStoryRouter
        gateway={gateway}
        handoff={{ kind: "invitation", code: "invite-token" }}
        initialPath="/onboarding/invitation"
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Reenviar enlace" }));
    expect(await screen.findByText(/Te enviamos otro enlace/)).toBeTruthy();
    expect(auth.sendVerificationEmail).toHaveBeenCalledWith({
      email,
      callbackURL: "/verify-email",
    });
    expect(screen.getByLabelText("Código de invitación")).toHaveProperty("value", "invite-token");
    auth.useSession.mockReturnValue({ data: { user: { email, emailVerified: true } } });
    fireEvent.click(screen.getByRole("button", { name: "Revisar invitación" }));
    fireEvent.click(await screen.findByRole("button", { name: "Omitir por ahora" }));
    fireEvent.click(await screen.findByRole("button", { name: "Aceptar invitación" }));
    await waitFor(() =>
      expect(accept).toHaveBeenCalledWith(expect.objectContaining({ token: "invite-token" })),
    );
  });

  it("opens the invitation path with the code from an invitation link", async () => {
    render(
      <OnboardingStoryRouter
        gateway={createFakeOnboardingGateway({ path: "player", currentStep: "game-account" })}
        handoff={{ kind: "invitation", code: "invite-token" }}
        initialPath="/onboarding/invitation"
      />,
    );

    expect(await screen.findByRole("heading", { name: "¿Tienes una invitación?" })).toBeTruthy();
    expect(screen.getByLabelText("Código de invitación")).toHaveProperty("value", "invite-token");
    fireEvent.click(screen.getByRole("button", { name: "Revisar invitación" }));
    expect(await screen.findByRole("heading", { name: "¿Con qué cuenta juegas?" })).toBeTruthy();
  });

  it("sends an advanced resume without draft back to the first step missing data", async () => {
    render(
      <OnboardingStoryRouter
        draftStore={memoryOnboardingDraftStore()}
        gateway={createFakeOnboardingGateway({ path: "organization", currentStep: "review" })}
        initialPath="/onboarding/review"
      />,
    );

    expect(
      await screen.findByRole("heading", { name: "Dale nombre a tu organización" }),
    ).toBeTruthy();
  });

  it("navigates optimistically before saveProgress resolves", async () => {
    let resolveSave: (() => void) | undefined;
    const gateway = createFakeOnboardingGateway({
      path: null,
      currentStep: "intention",
    });
    const originalSave = gateway.saveProgress.bind(gateway);
    gateway.saveProgress = async (input) => {
      await new Promise<void>((resolve) => {
        resolveSave = resolve;
      });
      return originalSave(input);
    };

    render(<OnboardingStoryRouter gateway={gateway} initialPath="/onboarding/intention" />);

    fireEvent.click(await screen.findByRole("button", { name: /Empezar como jugador/ }));

    expect(await screen.findByRole("heading", { name: "¿Con qué cuenta juegas?" })).toBeTruthy();
    resolveSave?.();
  });

  it("keeps the actor moving when saving progress fails", async () => {
    render(
      <OnboardingStoryRouter
        gateway={createFakeOnboardingGateway({
          saveError: futrobApiError(502, "identity.onboarding_request_failed"),
        })}
        initialPath="/onboarding/intention"
      />,
    );

    fireEvent.click(await screen.findByRole("button", { name: /Empezar como jugador/ }));

    expect(await screen.findByRole("heading", { name: "¿Con qué cuenta juegas?" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows a support code when organization name verification fails", async () => {
    const requestId = "2d81f9de-55a8-4f4b-9962-86f63145def0";
    render(
      <OnboardingStoryRouter
        gateway={createFakeOnboardingGateway({
          path: "organization",
          currentStep: "organization",
          checkNameError: futrobApiError(502, "identity.onboarding_request_failed", {
            requestId: requestId,
          }),
        })}
        initialPath="/onboarding/organization"
      />,
    );

    const input = await screen.findByRole("textbox", { name: "Nombre de la organización" });
    fireEvent.change(input, { target: { value: "Liga Norte" } });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    expect(
      await screen.findByText("No pudimos verificar el nombre. Inténtalo de nuevo."),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Código de soporte" }));
    expect(screen.getByText(requestId)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copiar código de soporte" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Dale nombre a tu organización" })).toBeTruthy();
  });

  it("retranslates a visible error when the locale changes", async () => {
    const user = userEvent.setup();
    render(
      <OnboardingStoryRouter
        gateway={createFakeOnboardingGateway({
          path: "organization",
          currentStep: "organization",
          checkNameError: futrobApiError(502, "identity.onboarding_request_failed"),
        })}
        initialPath="/onboarding/organization"
      />,
    );

    await user.type(
      await screen.findByRole("textbox", { name: "Nombre de la organización" }),
      "Liga Norte",
    );
    await user.click(screen.getByRole("button", { name: "Continuar" }));
    expect(
      await screen.findByText("No pudimos verificar el nombre. Inténtalo de nuevo."),
    ).toBeTruthy();

    await user.click(screen.getByRole("combobox", { name: "Idioma" }));
    await user.click(await screen.findByRole("option", { name: "Inglés" }));

    expect(await screen.findByText("We couldn't check the name. Try again.")).toBeTruthy();
  });

  it("does not bounce a finished player back to intention when the provider stays mounted", async () => {
    const completePlayer = vi.fn(async () => ({ externalClubAssociation: "skipped" as const }));
    const gateway = createFakeOnboardingGateway({ path: "player", currentStep: "review" });
    gateway.completePlayer = completePlayer;

    render(<OnboardingStoryRouter gateway={gateway} initialPath="/onboarding/intention" />);

    await screen.findByRole("heading", { name: "Confirma tu configuración" });

    fireEvent.click(screen.getByRole("button", { name: "Entrar a mi espacio" }));

    expect(await screen.findByRole("heading", { name: "Espacio personal" })).toBeTruthy();
    expect(completePlayer).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("heading", { name: "¿Cómo quieres empezar?" })).toBeNull();
  });

  it.each([
    [
      "organizations.invitation_not_found",
      "No encontramos esa invitación. Revisa el código e inténtalo de nuevo.",
    ],
    [
      "organizations.invitation_expired",
      "La invitación ha caducado. Solicita una nueva al organizador.",
    ],
    [
      "organizations.invitation_revoked",
      "La invitación fue revocada. Solicita una nueva al organizador.",
    ],
    ["organizations.invitation_invalid", "La invitación ya no está disponible."],
    ["organizations.invitation_exhausted", "La invitación alcanzó el número máximo de usos."],
  ] as const)("shows typed invitation finish error for %s", async (code, message) => {
    const user = userEvent.setup();
    const requestId = "2170e2f6-a47e-4338-83c3-27c054630800";
    render(
      <OnboardingStoryRouter
        gateway={createFakeOnboardingGateway({
          completeError: futrobApiError(400, code, { requestId: requestId }),
        })}
        initialPath="/onboarding/intention"
      />,
    );

    fireEvent.click(await screen.findByRole("button", { name: /Usar una invitación/ }));
    await screen.findByRole("heading", { name: "¿Tienes una invitación?" });
    await user.type(screen.getByLabelText("Código de invitación"), "invite-token");
    fireEvent.click(screen.getByRole("button", { name: "Revisar invitación" }));
    await screen.findByRole("heading", { name: "¿Con qué cuenta juegas?" });
    fireEvent.click(screen.getByRole("button", { name: "Omitir por ahora" }));
    await screen.findByRole("heading", { name: "Confirma tu configuración" });

    fireEvent.click(screen.getByRole("button", { name: "Aceptar invitación" }));

    expect(await screen.findByText(message)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Código de soporte" }));
    expect(screen.getByText(requestId)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copiar código de soporte" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Confirma tu configuración" })).toBeTruthy();
  });

  it("keeps invitation input and unlocks finish after a rate-limit wait", async () => {
    const gateway = createFakeOnboardingGateway({
      completeError: futrobApiError(429, "api.rate_limited", {
        requestId: "2170e2f6-a47e-4338-83c3-27c054630800",
        retryAfterSeconds: 2,
      }),
    });
    render(<OnboardingStoryRouter gateway={gateway} initialPath="/onboarding/intention" />);

    fireEvent.click(await screen.findByRole("button", { name: /Usar una invitación/ }));
    await screen.findByRole("heading", { name: "¿Tienes una invitación?" });
    fireEvent.change(screen.getByLabelText("Código de invitación"), {
      target: { value: "invite-token" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Revisar invitación" }));
    await screen.findByRole("heading", { name: "¿Con qué cuenta juegas?" });
    fireEvent.click(screen.getByRole("button", { name: "Omitir por ahora" }));
    await screen.findByRole("heading", { name: "Confirma tu configuración" });

    vi.useFakeTimers();
    try {
      fireEvent.click(screen.getByRole("button", { name: "Aceptar invitación" }));
      await act(async () => Promise.resolve());

      expect(screen.getByText("Podrás reintentar en 2 s.")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Reintentar en 2 s" })).toBeDisabled();

      void act(() => vi.advanceTimersByTime(2_000));
      expect(screen.getByRole("button", { name: "Aceptar invitación" })).not.toBeDisabled();
    } finally {
      vi.useRealTimers();
    }

    fireEvent.click(screen.getByRole("button", { name: "Editar competición" }));
    expect(await screen.findByLabelText("Código de invitación")).toHaveValue("invite-token");
  });

  it("turns an omitted invitation into the player path", async () => {
    render(
      <OnboardingStoryRouter
        gateway={createFakeOnboardingGateway()}
        initialPath="/onboarding/intention"
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: /Usar una invitación/ }));
    await screen.findByRole("heading", { name: "¿Tienes una invitación?" });
    fireEvent.click(screen.getByRole("button", { name: "Continuar como jugador" }));
    await screen.findByRole("heading", { name: "¿Con qué cuenta juegas?" });
    fireEvent.click(screen.getByRole("button", { name: "Omitir por ahora" }));
    await screen.findByRole("heading", { name: "¿Cuál es tu club?" });
    fireEvent.click(screen.getByRole("button", { name: "Omitir por ahora" }));
    await screen.findByRole("heading", { name: "Confirma tu configuración" });

    const startingPath = screen.getByText("Cómo empezarás");
    expect(startingPath.parentElement?.querySelector("svg")).not.toBeNull();
    expect(screen.getByText("Empezar como jugador")).toBeTruthy();
    expect(screen.getByText("Sin club asociado por ahora")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Entrar a mi espacio" })).not.toBeDisabled();
  });

  it("searches and selects an EA club on the player club step", async () => {
    const searches: Array<{ gameEdition?: string }> = [];
    render(
      <OnboardingStoryRouter
        gateway={createFakeOnboardingGateway({
          path: "player",
          currentStep: "club",
          onSearchExternalClubs: (request) => searches.push(request),
        })}
        initialPath="/onboarding/club"
      />,
    );

    const query = await screen.findByRole("textbox", { name: "Nombre del club" });
    fireEvent.change(query, { target: { value: "Fera" } });
    fireEvent.click(screen.getByRole("button", { name: "Buscar club" }));

    const club = await screen.findByRole("button", { name: /Fera Enjaulada/ });
    fireEvent.click(club);
    expect(searches.at(-1)?.gameEdition).toBe("fc27");
    expect(club.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Revisar club" }));

    await screen.findByRole("heading", { name: "Confirma tu configuración" });
    expect(screen.getByText(/Fera Enjaulada/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Editar club ea" }));
    expect(await screen.findByRole("heading", { name: "¿Cuál es tu club?" })).toBeTruthy();
  });

  it("opens the review with the club a landing link handed off, and associates it", async () => {
    const gateway = createFakeOnboardingGateway();
    const completePlayer = gateway.completePlayer.bind(gateway);
    const requests: Array<Parameters<typeof gateway.completePlayer>[0]> = [];
    gateway.completePlayer = async (request) => {
      requests.push(request);
      return completePlayer(request);
    };
    render(
      <OnboardingStoryRouter
        gateway={gateway}
        handoff={{ kind: "club", club: STORY_EXTERNAL_CLUBS[0] }}
        initialPath="/onboarding/club"
      />,
    );

    await screen.findByRole("heading", { name: "Confirma tu configuración" });
    expect(screen.getByText(/Fera Enjaulada/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Entrar a mi espacio" }));

    expect(await screen.findByRole("heading", { name: "Espacio personal" })).toBeTruthy();
    expect(requests.at(-1)?.externalClub).toEqual({
      providerKey: "ea-clubs",
      externalClubId: "10754",
      platform: STORY_EXTERNAL_CLUBS[0].platform,
      gameEdition: "fc27",
    });
  });

  it("opens the club search when the handed-off club could not be found", async () => {
    render(
      <OnboardingStoryRouter
        gateway={createFakeOnboardingGateway()}
        handoff={{ kind: "club", club: null }}
        initialPath="/onboarding/club"
      />,
    );

    expect(await screen.findByRole("heading", { name: "¿Cuál es tu club?" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Nombre del club" })).toHaveProperty("value", "");
  });

  it("enters the personal space with a notice when EA could not associate the club", async () => {
    render(
      <OnboardingStoryRouter
        gateway={createFakeOnboardingGateway({
          path: "player",
          currentStep: "club",
          clubAssociation: "failed",
        })}
        initialPath="/onboarding/club"
      />,
    );

    fireEvent.change(await screen.findByRole("textbox", { name: "Nombre del club" }), {
      target: { value: "Fera" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Buscar club" }));
    fireEvent.click(await screen.findByRole("button", { name: /Fera Enjaulada/ }));
    fireEvent.click(screen.getByRole("button", { name: "Revisar club" }));
    await screen.findByRole("heading", { name: "Confirma tu configuración" });
    fireEvent.click(screen.getByRole("button", { name: "Entrar a mi espacio" }));

    expect(await screen.findByRole("heading", { name: "Espacio personal" })).toBeTruthy();
    expect(screen.getByText("Tu club quedó sin asociar")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ir a Datos de juego" }).getAttribute("href")).toBe(
      "/player/game-accounts",
    );

    fireEvent.click(screen.getByRole("button", { name: "Cerrar aviso" }));
    await waitFor(() => expect(screen.queryByText("Tu club quedó sin asociar")).toBeNull());
  });

  it("preserves the club query and enables retry after a rate-limit wait", async () => {
    const gateway = createFakeOnboardingGateway({ path: "player", currentStep: "club" });
    gateway.searchExternalClubs = async () => {
      throw new GameDataClientError({
        code: "api.rate_limited",
        message: "api.rate_limited",
        requestId: "2170e2f6-a47e-4338-83c3-27c054630800",
        retryAfterSeconds: 2,
        status: 429,
      });
    };
    render(<OnboardingStoryRouter gateway={gateway} initialPath="/onboarding/club" />);

    const query = await screen.findByRole("textbox", { name: "Nombre del club" });
    fireEvent.change(query, { target: { value: "Fera" } });
    vi.useFakeTimers();
    try {
      fireEvent.click(screen.getByRole("button", { name: "Buscar club" }));
      await act(async () => Promise.resolve());

      expect(query).toHaveValue("Fera");
      expect(screen.getByText("Podrás reintentar en 2 s.")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Reintentar en 2 s" })).toBeDisabled();

      void act(() => vi.advanceTimersByTime(2_000));
      expect(screen.getByRole("button", { name: "Buscar club" })).not.toBeDisabled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("searches clubs with FC 27 automatically and clears selection when the platform changes", async () => {
    const user = userEvent.setup();
    const searches: Array<{ gameEdition?: string; platform?: string }> = [];
    render(
      <OnboardingStoryRouter
        gateway={createFakeOnboardingGateway({
          path: "player",
          currentStep: "game-account",
          onSearchExternalClubs: (request) => searches.push(request),
        })}
        initialPath="/onboarding/game-account"
      />,
    );

    const account = await screen.findByRole("textbox", { name: "Identificador de EA" });
    await user.type(account, "gamer23");
    await user.click(screen.getByRole("radio", { name: "PlayStation" }));
    await user.click(screen.getByRole("button", { name: "Guardar y continuar" }));

    await screen.findByRole("heading", { name: "¿Cuál es tu club?" });
    await user.type(screen.getByRole("textbox", { name: "Nombre del club" }), "Fera");
    await user.click(screen.getByRole("button", { name: "Buscar club" }));

    const club = await screen.findByRole("button", { name: /Fera Enjaulada/ });
    await user.click(club);
    expect(searches.at(-1)?.gameEdition).toBe("fc27");
    expect(screen.getByRole("button", { name: "Revisar club" })).not.toBeDisabled();

    const platform = screen.getByRole("combobox", { name: "Plataforma EA para la búsqueda" });
    act(() => platform.focus());
    await user.keyboard("{ArrowDown}");
    await user.click(await screen.findByRole("option", { name: "Xbox" }));

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: /Fera Enjaulada/ })).toBeNull();
    });
    expect(screen.getByRole("button", { name: "Revisar club" })).toBeDisabled();
  });

  it("discards a pending club search when the platform changes", async () => {
    const user = userEvent.setup();
    const gateway = createFakeOnboardingGateway({ path: "player", currentStep: "club" });
    let resolveSearch: ((clubs: readonly ExternalClubDto[]) => void) | undefined;
    gateway.searchExternalClubs = async () =>
      await new Promise<readonly ExternalClubDto[]>((resolve) => {
        resolveSearch = resolve;
      });
    render(<OnboardingStoryRouter gateway={gateway} initialPath="/onboarding/club" />);

    await user.type(await screen.findByRole("textbox", { name: "Nombre del club" }), "Fera");
    await user.click(screen.getByRole("button", { name: "Buscar club" }));
    await screen.findByText("Buscando clubs para «Fera»…");
    const platform = screen.getByRole("combobox", { name: "Plataforma EA para la búsqueda" });
    act(() => platform.focus());
    await user.keyboard("{ArrowDown}");
    await user.click(await screen.findByRole("option", { name: "Xbox" }));

    await act(async () => {
      resolveSearch?.([...STORY_EXTERNAL_CLUBS]);
    });

    expect(screen.queryByRole("button", { name: /Fera Enjaulada/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Revisar club" })).toBeDisabled();
  });

  it("shows a recoverable error when club search fails", async () => {
    render(
      <OnboardingStoryRouter
        gateway={createFakeOnboardingGateway({
          path: "player",
          currentStep: "club",
          searchError: true,
        })}
        initialPath="/onboarding/club"
      />,
    );

    fireEvent.change(await screen.findByRole("textbox", { name: "Nombre del club" }), {
      target: { value: "Fera" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Buscar club" }));

    expect(await screen.findByText("No pudimos buscar clubs. Inténtalo de nuevo.")).toBeTruthy();
  });

  it("does not advance while the organization name is already in use", async () => {
    render(
      <OnboardingStoryRouter
        gateway={createFakeOnboardingGateway({
          path: "organization",
          currentStep: "organization",
          organizationNameAvailable: false,
        })}
        initialPath="/onboarding/organization"
      />,
    );

    const input = await screen.findByRole("textbox", { name: "Nombre de la organización" });
    fireEvent.change(input, { target: { value: "Liga Norte" } });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    expect(await screen.findByText("Ese nombre ya está en uso. Elige otro.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Dale nombre a tu organización" })).toBeTruthy();
    expect(document.activeElement).toBe(input);
  });

  it("focuses the first missing game-account field", async () => {
    render(
      <OnboardingStoryRouter
        gateway={createFakeOnboardingGateway({ path: "player", currentStep: "game-account" })}
        initialPath="/onboarding/game-account"
      />,
    );
    const identifier = await screen.findByRole("textbox", { name: "Identificador de EA" });
    fireEvent.click(screen.getByRole("radio", { name: "PlayStation" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar y continuar" }));

    const error = screen.getByText("Escribe tu identificador de EA.");
    expect(error).toBeTruthy();
    expect(identifier.getAttribute("aria-describedby")).toBe(error.parentElement?.id);
    expect(document.activeElement).toBe(identifier);
  });

  it("only saves a game account once something is typed and keeps skipping available", async () => {
    render(
      <OnboardingStoryRouter
        gateway={createFakeOnboardingGateway({ path: "organization", currentStep: "game-account" })}
        initialPath="/onboarding/game-account"
      />,
    );

    const save = await screen.findByRole("button", { name: "Guardar y revisar" });
    expect(save.hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "Omitir por ahora" }).hasAttribute("disabled")).toBe(
      false,
    );
    expect(screen.queryByRole("button", { name: /Vincular/ })).toBeNull();

    fireEvent.change(screen.getByRole("textbox", { name: "Identificador de EA" }), {
      target: { value: "Gamer23" },
    });
    expect(screen.getByRole("button", { name: "Guardar y revisar" }).hasAttribute("disabled")).toBe(
      false,
    );
  });

  it("renders a recognizable logo for every game platform", async () => {
    render(
      <OnboardingStoryRouter
        gateway={createFakeOnboardingGateway({ path: "player", currentStep: "game-account" })}
        initialPath="/onboarding/game-account"
      />,
    );

    const platforms = [
      ["PlayStation", "playstation"],
      ["Xbox", "xbox"],
      ["PC", "pc"],
      ["Nintendo Switch 1", "nintendo-switch-1"],
      ["Nintendo Switch 2", "nintendo-switch-2"],
    ] as const;

    for (const [label, value] of platforms) {
      const option = await screen.findByRole("radio", { name: label });
      expect(option.querySelector(`[data-platform-logo="${value}"]`)).toBeTruthy();
    }
  });

  it("navigates while saveProgress is still pending", async () => {
    render(
      <OnboardingStoryRouter
        gateway={createFakeOnboardingGateway({ pendingSave: true })}
        initialPath="/onboarding/intention"
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: /Organizar torneos/ }));

    expect(
      await screen.findByRole("heading", { name: "Dale nombre a tu organización" }),
    ).toBeTruthy();
    expect(screen.queryByText("Guardando…")).toBeNull();
  });
});
