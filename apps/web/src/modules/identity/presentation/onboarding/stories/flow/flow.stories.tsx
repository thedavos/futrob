import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

import {
  OnboardingStoryRouter,
  createFakeOnboardingGateway,
} from "../../onboarding-story-router.tsx";

const meta = {
  title: "Product/Onboarding/Flow",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {
  render: () => (
    <OnboardingStoryRouter
      gateway={createFakeOnboardingGateway()}
      initialPath="/onboarding/intention"
    />
  ),
};

export const EnglishPlayerPath: Story = {
  render: () => (
    <OnboardingStoryRouter
      gateway={createFakeOnboardingGateway()}
      initialPath="/onboarding/intention"
      locale="en"
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: /Start as a player/ }));
    await expect(
      await canvas.findByRole("heading", { name: "Which account do you play with?" }),
    ).toBeVisible();
    await expect(canvas.getByRole("listitem", { current: "step" })).toHaveTextContent("Account");
    await userEvent.click(canvas.getByRole("button", { name: "Skip for now" }));
    await expect(
      await canvas.findByRole("heading", { name: "Which club do you play for?" }),
    ).toBeVisible();
    await expect(canvas.getByRole("listitem", { current: "step" })).toHaveTextContent("Club");
  },
};

export const OrganizationPath: Story = {
  render: () => (
    <OnboardingStoryRouter
      gateway={createFakeOnboardingGateway()}
      initialPath="/onboarding/intention"
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: /Organizar torneos/ }));
    await expect(
      await canvas.findByRole("heading", { name: "Dale nombre a tu organización" }),
    ).toBeVisible();
    await expect(canvas.getByRole("listitem", { current: "step" })).toHaveTextContent(
      "Organización",
    );
    await userEvent.type(
      canvas.getByRole("textbox", { name: "Nombre de la organización" }),
      "Liga Norte",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Continuar" }));
    await expect(
      await canvas.findByRole("heading", { name: "Confirma tu configuración" }),
    ).toBeVisible();
    await expect(canvas.getByRole("listitem", { current: "step" })).toHaveTextContent("Confirmar");
    await userEvent.click(canvas.getByRole("button", { name: "Volver" }));
    await expect(
      await canvas.findByRole("heading", { name: "Dale nombre a tu organización" }),
    ).toBeVisible();
  },
};

export const OrganizationNameUnavailable: Story = {
  render: () => (
    <OnboardingStoryRouter
      gateway={createFakeOnboardingGateway({
        path: "organization",
        currentStep: "organization",
        organizationNameAvailable: false,
      })}
      initialPath="/onboarding/organization"
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(
      await canvas.findByRole("textbox", { name: "Nombre de la organización" }),
      "Liga Norte",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Continuar" }));
    await expect(await canvas.findByText("Ese nombre ya está en uso. Elige otro.")).toBeVisible();
  },
};

export const InvitationPath: Story = {
  render: () => (
    <OnboardingStoryRouter
      gateway={createFakeOnboardingGateway()}
      initialPath="/onboarding/intention"
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: /Usar una invitación/ }));
    await expect(
      await canvas.findByRole("heading", { name: "¿Tienes una invitación?" }),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Continuar como jugador" }));
    await expect(
      await canvas.findByRole("heading", { name: "¿Con qué cuenta juegas?" }),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Omitir por ahora" }));
    await expect(await canvas.findByRole("heading", { name: "¿Cuál es tu club?" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Omitir por ahora" }));
    await expect(
      await canvas.findByRole("heading", { name: "Confirma tu configuración" }),
    ).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Entrar a mi espacio" })).toBeEnabled();
  },
};

export const PlayerPath: Story = {
  render: () => (
    <OnboardingStoryRouter
      gateway={createFakeOnboardingGateway()}
      initialPath="/onboarding/intention"
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: /Empezar como jugador/ }));
    await expect(
      await canvas.findByRole("heading", { name: "¿Con qué cuenta juegas?" }),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Omitir por ahora" }));
    await expect(await canvas.findByRole("heading", { name: "¿Cuál es tu club?" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Omitir por ahora" }));
    await expect(
      await canvas.findByRole("heading", { name: "Confirma tu configuración" }),
    ).toBeVisible();
  },
};

export const ResumeInvitation: Story = {
  render: () => (
    <OnboardingStoryRouter
      gateway={createFakeOnboardingGateway({
        path: "invitation",
        currentStep: "invitation",
      })}
      initialPath="/onboarding/intention"
    />
  ),
};

export const ResumeGameAccount: Story = {
  render: () => (
    <OnboardingStoryRouter
      gateway={createFakeOnboardingGateway({
        path: "player",
        currentStep: "game-account",
      })}
      initialPath="/onboarding/game-account"
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("heading", { name: "¿Con qué cuenta juegas?" }),
    ).toBeVisible();
    await expect(canvas.getByRole("textbox", { name: "Identificador de EA" })).toHaveValue("");
  },
};

export const ResumeReview: Story = {
  render: () => (
    <OnboardingStoryRouter
      gateway={createFakeOnboardingGateway({
        path: "player",
        currentStep: "review",
      })}
      initialPath="/onboarding/intention"
    />
  ),
};

export const InvalidProgressFallsBack: Story = {
  render: () => (
    <OnboardingStoryRouter
      gateway={createFakeOnboardingGateway({
        path: "invitation",
        currentStep: "organization",
      })}
      initialPath="/onboarding/game-account"
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("heading", { name: "¿Cómo quieres empezar?" }),
    ).toBeVisible();
  },
};

export const SaveFailureKeepsMoving: Story = {
  render: () => (
    <OnboardingStoryRouter
      gateway={createFakeOnboardingGateway({ failSave: true })}
      initialPath="/onboarding/intention"
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: /Organizar torneos/ }));
    await expect(
      await canvas.findByRole("heading", { name: "Dale nombre a tu organización" }),
    ).toBeVisible();
    await expect(canvas.queryByRole("alert")).toBeNull();
  },
};

export const SavingProgress: Story = {
  render: () => (
    <OnboardingStoryRouter
      gateway={createFakeOnboardingGateway({ pendingSave: true })}
      initialPath="/onboarding/intention"
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: /Organizar torneos/ }));

    await expect(
      await canvas.findByRole("textbox", { name: "Nombre de la organización" }),
    ).toBeEnabled();
  },
};

export const CompleteError: Story = {
  render: () => (
    <OnboardingStoryRouter
      gateway={createFakeOnboardingGateway({
        path: "player",
        currentStep: "review",
        failComplete: true,
      })}
      initialPath="/onboarding/review"
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "Entrar a mi espacio" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "No pudimos finalizar tu configuración",
    );
  },
};

/** EA did not answer when saving the club: onboarding finishes and /player shows a notice. */
export const ClubAssociationFailed: Story = {
  render: () => (
    <OnboardingStoryRouter
      gateway={createFakeOnboardingGateway({
        path: "player",
        currentStep: "club",
        clubAssociation: "failed",
      })}
      initialPath="/onboarding/club"
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(await canvas.findByRole("textbox", { name: "Nombre del club" }), "Fera");
    await userEvent.click(canvas.getByRole("button", { name: "Buscar club" }));
    await userEvent.click(await canvas.findByRole("button", { name: /Fera Enjaulada/ }));
    await userEvent.click(canvas.getByRole("button", { name: "Revisar club" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Entrar a mi espacio" }));
    await expect(await canvas.findByText("Tu club quedó sin asociar")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Ir a Datos de juego" })).toBeVisible();
  },
};
