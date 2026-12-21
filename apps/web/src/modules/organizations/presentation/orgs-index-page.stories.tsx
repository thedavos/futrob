import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, userEvent, within } from "storybook/test";
import type { MembershipSummaryDto } from "@futrob/api-contracts";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { withStubRouter } from "@/shared/presentation/stub-router.tsx";
import { configureOrganizationsStory } from "./organizations-story-client.ts";
import { OrgsIndexPage } from "./orgs-index-page.tsx";

const names = [
  "Club Multi",
  "Liga Andina",
  "Copa del Pacífico",
  "Liga Capital",
  "Unión del Sur",
  "Club Atlético Norte",
  "Liga del Valle",
  "Copa Nacional",
];
const roles = ["organizer", "staff", "member"] as const;
type Args = {
  count: number;
  locale: Locale;
  state: "success" | "pending" | "error" | "forbidden";
};

function exampleMemberships(count: number) {
  return names.slice(0, count).map((organizationName, index): MembershipSummaryDto => ({
    organizationId: "org-" + index,
    organizationSlug: "liga-" + index,
    organizationName,
    organizationLogo: { kind: "monogram" },
    role: roles[index % roles.length]!,
  }));
}

function Example({ count, locale, state }: Args) {
  const [client] = useState(() => {
    configureOrganizationsStory({
      memberships: { memberships: exampleMemberships(count) },
      membershipsLoad: state,
    });
    return new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });
  return (
    <I18nProvider initialLocale={locale}>
      <QueryClientProvider client={client}>
        <OrgsIndexPage />
      </QueryClientProvider>
    </I18nProvider>
  );
}

const meta = {
  title: "Product/Organizer/Organization/Your organizations",
  decorators: [withStubRouter],
  parameters: { layout: "padded" },
  args: { count: 2, locale: "es", state: "success" },
  argTypes: {
    count: { control: { type: "range", min: 2, max: 8 } },
    locale: { control: "radio", options: ["es", "en"] },
    state: { control: "select", options: ["success", "pending", "error", "forbidden"] },
  },
  render: (args) => <Example key={JSON.stringify(args)} {...args} />,
} satisfies Meta<Args>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};
export const FiveOrganizations: Story = {
  args: { count: 5 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("link", { name: /Club Multi Organizador/ }),
    ).toHaveAttribute("href", "/orgs/org-0");
    await expect(canvas.getByRole("link", { name: /Liga Andina Staff/ })).toHaveAttribute(
      "href",
      "/orgs/org-1",
    );
    await expect(canvas.getByRole("link", { name: /Unión del Sur/ })).toBeVisible();
    await expect(canvas.queryByRole("searchbox")).not.toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Crear organización" })).toHaveAttribute(
      "href",
      "/orgs/new",
    );
    await expect(canvas.getByRole("link", { name: "Unirme a otra" })).toHaveAttribute(
      "href",
      "/invitations/accept",
    );
  },
};
export const SixOrganizations: Story = {
  args: { count: 6 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const search = await canvas.findByRole("searchbox", { name: "Buscar organización" });
    await userEvent.type(search, "PACIFICO");
    await expect(canvas.getByRole("link", { name: /Copa del Pacífico Miembro/ })).toBeVisible();
    await expect(canvas.queryByRole("link", { name: /Club Multi/ })).not.toBeInTheDocument();
    await userEvent.type(search, "x");
    await expect(canvas.getByText("No hay organizaciones con ese nombre.")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Limpiar búsqueda" }));
    await expect(search).toHaveFocus();
    await expect(canvas.getAllByRole("listitem")).toHaveLength(6);
  },
};
export const English: Story = { args: { count: 8, locale: "en" } };
export const Pending: Story = { args: { state: "pending" } };
export const Failed: Story = {
  args: { state: "error" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const retry = await canvas.findByRole("button", { name: "Reintentar" });
    configureOrganizationsStory({ memberships: { memberships: exampleMemberships(2) } });
    await userEvent.click(retry);
    await expect(await canvas.findByRole("link", { name: /Club Multi/ })).toBeVisible();
  },
};
export const Denied: Story = {
  args: { state: "forbidden" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "No tienes acceso a esta lista.",
    );
    await expect(canvas.queryByRole("list")).not.toBeInTheDocument();
  },
};
