import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import * as stylex from "@stylexjs/stylex";
import {
  applyProps,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { FilterBar, FilterBarField, type FilterBarChip } from "./filter-bar.tsx";

const styles = stylex.create({
  frame: {
    minHeight: "100svh",
    padding: "1.5rem 1rem",
    backgroundColor: colors.background,
  },
});

const STATUSES = [
  { value: "all", label: "Todos los estados" },
  { value: "open", label: "Abierta" },
  { value: "review", label: "En revisión" },
] as const;

interface Filters {
  readonly status: string | null;
  readonly team: string;
}

type StoryArgs = {
  readonly initial: Filters;
  readonly locale: Locale;
};

/** The page owns the filters (in the product, the URL); the bar only renders them. */
function FilterBarStory({ initial, locale }: StoryArgs) {
  const [filters, setFilters] = useState(initial);
  const chips: FilterBarChip[] = [];
  const status = STATUSES.find((item) => item.value === filters.status);
  if (status) {
    chips.push({
      id: "status",
      name: "Estado",
      value: status.label,
      onRemove: () => setFilters({ ...filters, status: null }),
    });
  }
  if (filters.team) {
    chips.push({
      id: "team",
      name: "Equipo",
      value: filters.team,
      onRemove: () => setFilters({ ...filters, team: "" }),
    });
  }
  return (
    <I18nProvider initialLocale={locale} persistLocale={async () => undefined}>
      <div {...applyProps(undefined, undefined, styles.frame)}>
        <FilterBar
          chips={chips}
          label="Filtrar disputas"
          onClear={() => setFilters({ status: null, team: "" })}
        >
          <FilterBarField>
            <Select
              items={STATUSES}
              onValueChange={(value) =>
                setFilters({ ...filters, status: value === "all" ? null : value })
              }
              value={filters.status ?? "all"}
            >
              <SelectTrigger aria-label="Estado" dense>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUSES.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterBarField>
          <FilterBarField>
            <Input
              aria-label="Equipo"
              onChange={(event) => setFilters({ ...filters, team: event.target.value })}
              placeholder="Equipo"
              value={filters.team}
            />
          </FilterBarField>
        </FilterBar>
      </div>
    </I18nProvider>
  );
}

const meta = {
  title: "Product/Shared/Filter bar",
  parameters: { layout: "fullscreen" },
  args: { initial: { status: null, team: "" }, locale: "es" },
  render: (args) => (
    <FilterBarStory key={`${JSON.stringify(args.initial)}-${args.locale}`} {...args} />
  ),
} satisfies Meta<StoryArgs>;

export default meta;
type Story = StoryObj<StoryArgs>;

const phone = (width: 360 | 390) =>
  ({
    globals: { viewport: { value: `phone${width}` } },
    parameters: {
      viewport: {
        options: {
          [`phone${width}`]: {
            name: `Phone ${width}`,
            styles: { width: `${width}px`, height: "800px" },
          },
        },
      },
    },
  }) as const;

/** No filter applied: only the controls, no chips and no «Limpiar filtros». */
export const Empty: Story = {
  name: "Sin filtros",
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("form", { name: "Filtrar disputas" })).toBeVisible();
    await expect(canvas.queryByRole("list", { name: "Filtros activos" })).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Limpiar filtros" })).toBeNull();
  },
};

/** Each applied filter is a chip; removing one moves focus to the chip that took its place. */
export const WithChips: Story = {
  name: "Con chips",
  args: { initial: { status: "review", team: "Cuervos FC" } },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const chips = canvas.getByRole("list", { name: "Filtros activos" });
    await expect(within(chips).getAllByRole("button")).toHaveLength(2);
    await userEvent.click(
      canvas.getByRole("button", { name: "Quitar filtro Estado: En revisión" }),
    );
    const team = canvas.getByRole("button", { name: "Quitar filtro Equipo: Cuervos FC" });
    await expect(team).toHaveFocus();
    await userEvent.click(canvas.getByRole("button", { name: "Limpiar filtros" }));
    await expect(canvas.queryByRole("list", { name: "Filtros activos" })).toBeNull();
  },
};

export const WithChipsEnglish: Story = {
  name: "Con chips · EN",
  args: { initial: { status: "open", team: "Cuervos FC" }, locale: "en" },
};

/** Phones stack the controls full width and wrap long chips; targets reach 44 px. */
export const Phone360: Story = {
  name: "Con chips · 360",
  args: { initial: { status: "review", team: "Club Atlético Halcones del Pacífico" } },
  ...phone(360),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const chip = canvas.getByRole("button", { name: /Quitar filtro Equipo/ });
    await expect(chip.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await expect(chip.getBoundingClientRect().right).toBeLessThanOrEqual(360);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360);
  },
};

export const Phone390: Story = {
  name: "Con chips · 390",
  args: { initial: { status: "open", team: "Maderas FC" } },
  ...phone(390),
};
