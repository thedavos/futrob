import { useMemo } from "react";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
  useRouterState,
} from "@tanstack/react-router";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Body, SidebarProvider } from "@futrob/ui";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import { RESULT_PERMISSION } from "@futrob/results";
import { TEAM_PERMISSION } from "@futrob/teams";
import { personalPendingFixture } from "@/modules/notifications/presentation/activity.fixtures.ts";
import { I18nProvider } from "../i18n/i18n-provider.tsx";
import { MobileNavigationView } from "./mobile-navigation.tsx";
import { ShellActionBarHost, ShellActionBarProvider } from "./shell-action-bar.tsx";
import type { WorkspaceSelection } from "./workspace-selection.ts";

const styles = stylex.create({
  frame: { display: "flex", width: "100%", flexDirection: "column" },
  main: { flexGrow: 1, padding: "1rem" },
});
const permissions = new Set([
  COMPETITION_PERMISSION.update,
  COMPETITION_PERMISSION.read,
  ORGANIZATION_PERMISSION.read,
  TEAM_PERMISSION.read,
  RESULT_PERMISSION.resultApprove,
]);
const spaces = {
  personal: { selection: { kind: "personal" }, path: "/player" },
  organization: { selection: { kind: "organization", organizationId: "liga" }, path: "/orgs/liga" },
  competition: {
    selection: { kind: "competition", organizationId: "liga", competitionId: "copa" },
    path: "/orgs/liga/competitions/copa/standings",
  },
} as const satisfies Record<string, { selection: WorkspaceSelection; path: string }>;

type Args = {
  space: keyof typeof spaces;
  pending: boolean;
  locale: "es" | "en";
  onSearch: () => void;
  onSwitch: () => void;
};
function Frame({ space, pending, onSearch, onSwitch }: Args) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  return (
    <SidebarProvider>
      <ShellActionBarProvider>
        <div {...applyStyles(styles.frame)}>
          <main {...applyStyles(styles.main)}>
            <Body>{pathname}</Body>
          </main>
          <ShellActionBarHost
            mobileNavigation={
              <MobileNavigationView
                account={<Body>Alex</Body>}
                selection={spaces[space].selection}
                pathname={pathname}
                allowedPermissions={permissions}
                sidebarLayout="navigation"
                queue={{
                  state: { status: "success", activities: pending ? personalPendingFixture : [] },
                  hasMore: false,
                }}
                onSwitch={onSwitch}
                onSearch={onSearch}
              />
            }
          />
        </div>
      </ShellActionBarProvider>
    </SidebarProvider>
  );
}

function Example(args: Args) {
  const router = useMemo(
    () =>
      createRouter({
        routeTree: createRootRoute({ component: () => <Frame {...args} /> }),
        history: createMemoryHistory({ initialEntries: [spaces[args.space].path] }),
      }),
    [args],
  );
  return (
    <I18nProvider initialLocale={args.locale} persistLocale={async () => undefined}>
      <RouterProvider router={router} />
    </I18nProvider>
  );
}

const meta = {
  title: "Product/Shell/Mobile navigation",
  parameters: {
    layout: "fullscreen",
    a11y: { test: "error" },
    viewport: {
      options: {
        phone360: { name: "Phone 360", styles: { width: "360px", height: "780px" } },
        phone320: { name: "Phone 320", styles: { width: "320px", height: "740px" } },
      },
    },
  },
  globals: { viewport: { value: "phone360" } },
  args: { space: "personal", pending: false, locale: "es", onSwitch: fn(), onSearch: fn() },
  argTypes: {
    space: { control: "select", options: Object.keys(spaces) },
    locale: { control: "radio", options: ["es", "en"] },
  },
  render: (args) => <Example {...args} />,
} satisfies Meta<Args>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Playground: Story = {};
export const Organization: Story = { name: "Organización", args: { space: "organization" } };
export const Competition: Story = {
  name: "Competición",
  args: { space: "competition" },
  globals: { viewport: { value: "phone320" } },
};
export const Shortcuts: Story = {
  name: "Accesos rápidos y pendientes",
  args: { pending: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "Más" }));
    const sheet = within(
      await within(canvasElement.ownerDocument.body).findByRole("dialog", { name: "Navegación" }),
    );
    await waitFor(() => expect(sheet.getByRole("link", { name: "Datos de juego" })).toBeVisible());
    await userEvent.click(sheet.getByRole("button", { name: "Ver más" }));
    await expect(sheet.getByRole("button", { name: "Ver menos" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  },
};
