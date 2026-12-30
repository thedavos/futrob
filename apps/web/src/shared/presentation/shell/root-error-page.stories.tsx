import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { RootErrorPage } from "./root-error-page.tsx";

const meta = {
  title: "Product/Shared/Route error",
  component: RootErrorPage,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof RootErrorPage>;

export default meta;

type Story = StoryObj<typeof meta>;

function renderErrorPage() {
  const root = createRootRoute({
    component: () => <RootErrorPage error={new Error("loader crashed")} reset={() => undefined} />,
  });
  const router = createRouter({
    routeTree: root,
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  return (
    <I18nProvider initialLocale="es">
      <RouterProvider router={router} />
    </I18nProvider>
  );
}

export const Playground: Story = {
  args: {
    error: new Error("loader crashed"),
    reset: () => undefined,
  },
  render: () => renderErrorPage(),
};
