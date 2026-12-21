import { useMemo } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, within } from "storybook/test";
import type { EffectiveAccessDto } from "@futrob/api-contracts";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { effectiveAccessQueryKey } from "@/shared/presentation/query/use-effective-permissions.ts";
import { withStubRouter } from "@/shared/presentation/stub-router.tsx";
import { SuperuserGate } from "./superuser-gate.tsx";

const ACCESS_KEY = effectiveAccessQueryKey({}, [ORGANIZATION_PERMISSION.superusersManage]);

const ACCESS_READS = {
  checking: () => new Promise<EffectiveAccessDto>(() => undefined),
  failed: () => Promise.reject(new Error("unavailable")),
  denied: () => Promise.resolve(access(false)),
  allowed: () => Promise.resolve(access(true)),
} satisfies Record<string, () => Promise<EffectiveAccessDto>>;

type StoryArgs = { readonly scenario: keyof typeof ACCESS_READS; readonly locale: Locale };

function access(allowed: boolean): EffectiveAccessDto {
  return {
    actorId: "actor-story",
    scope: {},
    roles: [],
    permissions: [
      { permission: ORGANIZATION_PERMISSION.superusersManage, allowed, decidedAt: "platform" },
    ],
  };
}

function SuperuserGateStory({ locale, scenario }: StoryArgs) {
  const client = useMemo(() => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, retryOnMount: false, staleTime: Infinity } },
    });
    void queryClient
      .prefetchQuery({ queryKey: ACCESS_KEY, queryFn: ACCESS_READS[scenario] })
      .catch(() => undefined);
    return queryClient;
  }, [scenario]);
  return (
    <QueryClientProvider client={client}>
      <I18nProvider initialLocale={locale} persistLocale={async () => undefined}>
        <SuperuserGate>
          <main>Pantalla de administración</main>
        </SuperuserGate>
      </I18nProvider>
    </QueryClientProvider>
  );
}

const meta = {
  title: "Product/Admin/Superuser gate",
  decorators: [withStubRouter],
  parameters: { layout: "padded", a11y: { test: "error" } },
  args: { scenario: "denied", locale: "es" },
  argTypes: {
    scenario: { control: "select", options: Object.keys(ACCESS_READS) },
    locale: { control: "inline-radio", options: ["es", "en"] },
  },
  render: (args) => <SuperuserGateStory key={`${args.scenario}-${args.locale}`} {...args} />,
} satisfies Meta<StoryArgs>;

export default meta;
type Story = StoryObj<StoryArgs>;

export const Checking: Story = {
  name: "Comprobando permisos",
  args: { scenario: "checking" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("status")).toHaveTextContent("Comprobando permisos…");
    await expect(canvas.queryByText("Pantalla de administración")).toBeNull();
  },
};

export const AccessFailed: Story = {
  name: "Fallo de permisos",
  args: { scenario: "failed" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("button", { name: "Reintentar" })).toBeVisible();
    await expect(canvas.queryByText("Pantalla de administración")).toBeNull();
  },
};

export const Denied: Story = {
  name: "Sin permiso",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("No tienes acceso a este panel")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Volver al espacio personal" })).toHaveAttribute(
      "href",
      "/player",
    );
  },
};

export const DeniedEnglish: Story = { name: "Denied · EN", args: { locale: "en" } };

export const Allowed: Story = { name: "Superusuario", args: { scenario: "allowed" } };
