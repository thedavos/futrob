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
