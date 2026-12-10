import { useMemo, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import {
  Link,
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import { applyProps, Button, Input, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { DirtyFormGuard, useAfterDiscard } from "./dirty-form-guard.tsx";

const styles = stylex.create({
  frame: {
    display: "grid",
    gap: "1rem",
    maxWidth: "28rem",
    minHeight: "100svh",
    padding: "1.5rem 1rem",
    backgroundColor: colors.background,
  },
  actions: {
    display: "flex",
    flexWrap: "wrap",
    gap: "0.5rem",
  },
});

const SAVED = "Liga Apertura";

/** A settings form: the guard asks before a route change, Back or a workspace switch drops edits. */
function SettingsForm() {
  const [saved, setSaved] = useState(SAVED);
  const [value, setValue] = useState(SAVED);
  const [workspace, setWorkspace] = useState("Organización Norte");
  const afterDiscard = useAfterDiscard();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        setSaved(value);
      }}
      {...applyProps(undefined, undefined, styles.frame)}
    >
      <p {...applyProps(undefined, undefined, typography.caption)}>Espacio: {workspace}</p>
      <Input aria-label="Nombre" onChange={(event) => setValue(event.target.value)} value={value} />
      <DirtyFormGuard dirty={value !== saved} onDiscard={() => setValue(saved)} />
      <div {...applyProps(undefined, undefined, styles.actions)}>
        <Button disabled={value === saved} type="submit">
          Guardar
        </Button>
        <Button
          onClick={() => afterDiscard(() => setWorkspace("Organización Sur"))}
          type="button"
          variant="outline"
        >
          Cambiar de espacio
        </Button>
        <Button
          render={<Link params={{ orgId: "org-1" }} to="/orgs/$orgId/settings/audit" />}
          variant="ghost"
        >
          Auditoría
        </Button>
      </div>
    </form>
  );
}

function GuardStory() {
  const router = useMemo(() => {
    const rootRoute = createRootRoute({ component: Outlet });
    return createRouter({
      routeTree: rootRoute.addChildren([
        createRoute({
          getParentRoute: () => rootRoute,
          path: "/orgs/$orgId/settings",
          component: SettingsForm,
        }),
        createRoute({
          getParentRoute: () => rootRoute,
          path: "/orgs/$orgId/settings/audit",
          component: () => <h1>Auditoría</h1>,
        }),
      ]),
      history: createMemoryHistory({ initialEntries: ["/orgs/org-1/settings"] }),
    });
  }, []);
  return (
    <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
      <RouterProvider router={router} />
    </I18nProvider>
  );
}

const meta = {
  title: "Product/Shared/Dirty form guard",
  parameters: { layout: "fullscreen" },
  render: () => <GuardStory />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Clean form: every exit runs at once. */
export const Clean: Story = {
  name: "Sin cambios",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "Cambiar de espacio" }));
    await expect(canvas.getByText("Espacio: Organización Sur")).toBeVisible();
    await expect(within(document.body).queryByRole("alertdialog")).toBeNull();
  },
};

/** A link away asks first; «Seguir editando» keeps the draft on the page. */
export const AsksBeforeLeaving: Story = {
  name: "Pregunta antes de salir",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(document.body);
    await userEvent.type(await canvas.findByRole("textbox", { name: "Nombre" }), " 2");
    await userEvent.click(canvas.getByRole("button", { name: "Auditoría" }));
    const dialog = await page.findByRole("alertdialog", {
      name: "¿Descartar los cambios sin guardar?",
    });
    await userEvent.click(within(dialog).getByRole("button", { name: "Seguir editando" }));
    await waitFor(() => expect(page.queryByRole("alertdialog")).toBeNull());
    await expect(canvas.getByRole("textbox", { name: "Nombre" })).toHaveValue(`${SAVED} 2`);
  },
};

/** A workspace switch is not a route change, yet it waits for the same answer. */
export const DiscardsBeforeSwitching: Story = {
  name: "Descarta y cambia de espacio",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(document.body);
    await userEvent.type(await canvas.findByRole("textbox", { name: "Nombre" }), " 2");
    await userEvent.click(canvas.getByRole("button", { name: "Cambiar de espacio" }));
    await expect(canvas.getByText("Espacio: Organización Norte")).toBeVisible();
    const dialog = await page.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Descartar cambios" }));
    await expect(await canvas.findByText("Espacio: Organización Sur")).toBeVisible();
    await expect(canvas.getByRole("textbox", { name: "Nombre" })).toHaveValue(SAVED);
  },
};
