import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within, waitFor } from "storybook/test";
import * as stylex from "@stylexjs/stylex";
import { applyProps } from "@futrob/ui";
import { colors } from "#styles/tokens.stylex";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "../components/breadcrumb";
import { Tabs, TabsContent, TabsIndicator, TabsList, TabsTrigger } from "../components/tabs";

const styles = stylex.create({
  panel: {
    width: "min(46rem, calc(100vw - 2rem))",
    borderRadius: "var(--corner-xl)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    backgroundColor: colors.surface,
    padding: "1.5rem",
  },
  narrow: { maxWidth: "17rem" },
  tabs: {
    marginTop: "1.5rem",
  },
  muted: {
    fontSize: "var(--text-sm)",
    color: colors.mutedForeground,
  },
});

const meta = {
  title: "Patterns/Navigation",
  tags: ["autodocs"],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const CompetitionNavigation: Story = {
  render: () => (
    <div {...applyProps(undefined, undefined, styles.panel)}>
      <Breadcrumb aria-label="Migas de pan">
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink href="#">Organizaciones</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbLink href="#">Futrob Masters</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Temporada 4</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <Tabs defaultValue="overview" {...applyProps(undefined, undefined, styles.tabs)}>
        <TabsList>
          <TabsTrigger value="overview">Resumen</TabsTrigger>
          <TabsTrigger value="matches">Partidos</TabsTrigger>
          <TabsTrigger value="statistics">Estadísticas</TabsTrigger>
          <TabsIndicator />
        </TabsList>
        <TabsContent value="overview">
          <p {...applyProps(undefined, undefined, styles.muted)}>
            Estado operativo, alertas y próximos partidos de la competición.
          </p>
        </TabsContent>
        <TabsContent value="matches">
          <p {...applyProps(undefined, undefined, styles.muted)}>
            Calendario y resultados por jornada.
          </p>
        </TabsContent>
        <TabsContent value="statistics">
          <p {...applyProps(undefined, undefined, styles.muted)}>
            Gráficos, líderes y auditoría de estadísticas.
          </p>
        </TabsContent>
      </Tabs>
    </div>
  ),
};

function MatchTabs({ narrow = false }: { narrow?: boolean }) {
  return (
    <div {...applyProps(undefined, undefined, styles.panel, narrow && styles.narrow)}>
      <Tabs defaultValue="recent" variant="pills">
        <TabsList moreLabel="Más" aria-label="Partidos">
          <TabsTrigger value="recent">Recientes</TabsTrigger>
          <TabsTrigger value="league">Liga</TabsTrigger>
          <TabsTrigger value="playoff">Playoff</TabsTrigger>
          <TabsTrigger value="friendly">Amistosos</TabsTrigger>
          <TabsTrigger value="all">Todos los partidos</TabsTrigger>
          <TabsIndicator />
        </TabsList>
        <TabsContent value="recent">
          <p {...applyProps(undefined, undefined, styles.muted)}>
            Apariciones de los últimos 7 días.
          </p>
        </TabsContent>
        <TabsContent value="league">
          <p {...applyProps(undefined, undefined, styles.muted)}>Partidos de liga.</p>
        </TabsContent>
        <TabsContent value="playoff">
          <p {...applyProps(undefined, undefined, styles.muted)}>Partidos de playoff.</p>
        </TabsContent>
        <TabsContent value="friendly">
          <p {...applyProps(undefined, undefined, styles.muted)}>Partidos amistosos.</p>
        </TabsContent>
        <TabsContent value="all">
          <p {...applyProps(undefined, undefined, styles.muted)}>Todas las apariciones.</p>
        </TabsContent>
      </Tabs>
    </div>
  );
}

export const PillsTabs: Story = {
  name: "Tabs pills",
  render: () => <MatchTabs />,
  play: async ({ canvas, userEvent }) => {
    const league = canvas.getByRole("tab", { name: "Liga" });
    await userEvent.click(league);
    await expect(league).toHaveAttribute("aria-selected", "true");
    await waitFor(() => expect(canvas.getByText("Partidos de liga.")).toBeVisible());
    await userEvent.keyboard("{ArrowLeft}{Enter}");
    await expect(canvas.getByRole("tab", { name: "Recientes", selected: true })).toHaveFocus();
    await waitFor(() =>
      expect(canvas.getByText("Apariciones de los últimos 7 días.")).toBeVisible(),
    );
  },
};

export const OverflowTabs: Story = {
  name: "Tabs · Más",
  render: () => <MatchTabs narrow />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    const more = await canvas.findByRole("button", { name: "Más" });
    const openWithKeyboard = async () => {
      await userEvent.keyboard("{Enter}");
      const first = await page.findByRole("menuitem", { name: "Recientes" });
      await waitFor(() => expect(first).toHaveFocus());
      await expect(first).toHaveAttribute("aria-current", "true");
    };
    more.focus();
    await openWithKeyboard();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(more).toHaveFocus());
    await waitFor(() => expect(page.queryByRole("menu", { hidden: true })).toBeNull());
    await openWithKeyboard();
    const last = await page.findByRole("menuitem", { name: "Todos los partidos" });
    await userEvent.keyboard("{End}");
    await waitFor(() => expect(last).toHaveFocus());
    await userEvent.keyboard("{Enter}");
    const selected = await canvas.findByRole("tab", { name: "Todos los partidos", selected: true });
    await waitFor(() => expect(selected).toHaveFocus());
    await expect(canvas.getByText("Todas las apariciones.")).toBeVisible();
  },
};
