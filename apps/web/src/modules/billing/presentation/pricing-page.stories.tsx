import type { Meta, StoryObj } from "@storybook/react-vite";
import { useMemo } from "react";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import type { OrganizationPlan } from "@futrob/api-contracts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { PricingSection } from "@/shared/presentation/landing/pricing-section.tsx";
import {
  freeEntitlementsFixture,
  leagueEntitlementsFixture,
  proEntitlementsFixture,
} from "./organization-plan.fixtures.ts";
import { PricingPage } from "./pricing-page.tsx";

const PLANS: readonly OrganizationPlan[] = [
  { key: "free", version: 1, entitlements: freeEntitlementsFixture },
  { key: "pro", version: 1, entitlements: proEntitlementsFixture },
  { key: "league", version: 1, entitlements: leagueEntitlementsFixture },
];

function PricingStory({
  plans,
  landing = false,
}: {
  readonly plans: readonly OrganizationPlan[] | null;
  readonly landing?: boolean;
}) {
  const router = useMemo(() => {
    const rootRoute = createRootRoute({ component: Outlet });
    const route = createRoute({
      getParentRoute: () => rootRoute,
      path: landing ? "/" : "/pricing",
      component: () => (landing ? <PricingSection plans={plans} /> : <PricingPage plans={plans} />),
    });
    const review = createRoute({
      getParentRoute: () => rootRoute,
      path: "/onboarding/review",
      validateSearch: (search) => ({ intent: search.intent }),
      component: () => <p>Mis estadísticas</p>,
    });
    return createRouter({
      routeTree: rootRoute.addChildren([route, review]),
      history: createMemoryHistory({ initialEntries: [landing ? "/" : "/pricing"] }),
    });
  }, [plans, landing]);
  return (
    <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
      <RouterProvider router={router} />
    </I18nProvider>
  );
}

const meta = {
  title: "Product/Organization/Pricing",
  component: PricingStory,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof PricingStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Catalog: Story = { args: { plans: PLANS } };
export const Landing: Story = { args: { plans: PLANS, landing: true } };
export const CatalogUnavailable: Story = { args: { plans: null } };
