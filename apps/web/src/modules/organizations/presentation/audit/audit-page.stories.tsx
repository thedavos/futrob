import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import * as stylex from "@stylexjs/stylex";
import type { OrganizationAuditEntryDto } from "@futrob/api-contracts";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import { applyStyles } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { LiveStatusRegion } from "@/shared/presentation/live-status-region.tsx";
import { withStubRouter } from "@/shared/presentation/stub-router.tsx";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { effectiveAccessQueryKey } from "@/shared/presentation/query/use-effective-permissions.ts";
import { AuditPageView, type AuditPageState } from "./audit-page.tsx";
import type { AuditFilters } from "./audit-filters.tsx";

const styles = stylex.create({
  frame: {
    minHeight: "100svh",
    backgroundColor: colors.background,
    paddingInline: { default: "1rem", [media.lg]: "2.5rem" },
    paddingBlock: "1.5rem",
  },
  narrow: { width: 360, maxWidth: "100%", boxSizing: "border-box", paddingInline: "1rem" },
});

const entries: OrganizationAuditEntryDto[] = [
  {
    id: "92:sanction:sanction-1",
    organizationId: "org-1",
    competitionId: "competition-1",
    actorId: "actor-organizer",
    actorName: "María Torres",
    action: "sanctions.revoked",
    reason: "Apelación aceptada. El retraso fue causado por una caída del servidor.",
    occurredAt: "2026-11-10T14:00:00.000Z",
    requestId: "audit-request-2",
    object: {
      type: "sanction",
      id: "sanction-1",
      label: "Club Atlético Halcones del Pacífico",
      href: "/orgs/org-1/competitions/competition-1/sanctions",
    },
  },
  {
    id: "91:results:dispute-1",
    organizationId: "org-1",
    competitionId: "competition-1",
    actorId: "actor-staff",
    actorName: "Diego Ramírez",
    action: "results.dispute_opened",
    reason: "Marcador EA no coincide con el acta acordada.",
    occurredAt: "2026-11-10T13:45:00.000Z",
    requestId: "audit-request-1",
    object: {
      type: "encounter",
      id: "encounter-3",
      label: "J3 · Sporting Quipu vs Inti United",
      href: "/orgs/org-1/competitions/competition-1/encounters/encounter-3",
    },
  },
  {
    id: "90:results:approved-1",
    organizationId: "org-1",
    competitionId: "competition-1",
    actorId: "actor-organizer",
    actorName: "María Torres",
    action: "results.approved",
    reason: null,
    occurredAt: "2026-11-10T13:35:00.000Z",
    requestId: null,
    object: {
      type: "encounter",
      id: "encounter-2",
      label: "J2 · Deportivo Llama vs Real Vicuña",
      href: "/orgs/org-1/competitions/competition-1/encounters/encounter-2",
    },
  },
  {
    id: "89:authorization:role-change-1",
    organizationId: "org-1",
    competitionId: null,
    actorId: "actor-organizer",
    actorName: "María Torres",
    action: "authorization.organization-role.changed",
    reason: "Nuevo responsable de la mesa de competición.",
    occurredAt: "2026-11-10T13:30:00.000Z",
    requestId: null,
    object: {
      type: "actor",
      id: "actor-staff",
      label: "Diego Ramírez",
      href: "/orgs/org-1/settings/members",
    },
  },
  {
    id: "01:organization:org-1",
    organizationId: "org-1",
    competitionId: null,
    actorId: null,
    actorName: null,
    action: "organizations.created",
    reason: null,
    occurredAt: "2026-11-09T10:00:00.000Z",
    requestId: null,
    object: { type: "organization", id: "org-1", label: "Liga del Pacífico", href: "/orgs/org-1" },
  },
];

const actorOptions = [
  { id: "actor-organizer", label: "María Torres" },
  { id: "actor-staff", label: "Diego Ramírez" },
];

const competitionOptions = [{ id: "competition-1", label: "Torneo Verano 25" }];

/** Two hours after the newest event, so relative dates read the same on every run. */
const NOW = new Date("2026-11-10T16:00:00.000Z");

type Scenario =
  | "ready"
  | "empty"
  | "filteredEmpty"
  | "loading"
  | "error"
  | "denied"
  | "refreshError";
type StoryArgs = {
  readonly scenario: Scenario;
  readonly locale: Locale;
  readonly narrow?: boolean;
  readonly competition?: boolean;
  readonly onFilter: (filters: AuditFilters) => void;
  readonly onRetry: () => void;
};

function AuditStory({
  scenario,
  locale,
  narrow = false,
  competition = false,
  onFilter,
  onRetry,
}: StoryArgs) {
  const [filters, setFilters] = useState<AuditFilters>(
    scenario === "filteredEmpty" ? { actorId: "actor-missing" } : {},
  );
  const [grouped, onGroupChange] = useState(false);
  const [previous, setPrevious] = useState(false);
  const [queryClient] = useState(() => {
    const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } });
    const scope = { organizationId: "org-1", competitionId: "competition-1" };
    client.setQueryData(effectiveAccessQueryKey(scope, [ORGANIZATION_PERMISSION.auditTrailRead]), {
      actorId: "actor-organizer",
      scope,
      roles: [],
      permissions: [
        {
          permission: ORGANIZATION_PERMISSION.auditTrailRead,
          allowed: true,
          decidedAt: "organization",
        },
      ],
    });
    return client;
  });
  const data = {
    entries:
      scenario === "empty" || (scenario === "filteredEmpty" && filters.actorId)
        ? []
        : previous
          ? competition
            ? entries.slice(2, 3)
            : entries.slice(-1)
          : competition
            ? [
                ...entries.filter((entry) => entry.competitionId),
                {
                  ...entries[0]!,
                  id: "81:sanction:imposed",
                  action: "sanctions.imposed",
                  reason: "El equipo llegó fuera del plazo acordado.",
                  occurredAt: "2026-11-09T17:30:00.000Z",
                },
              ]
            : entries,
    nextCursor:
      previous || scenario === "empty" || (scenario === "filteredEmpty" && filters.actorId)
        ? null
        : "page-2",
  };
  const state: AuditPageState =
    scenario === "loading" || scenario === "denied"
      ? { kind: scenario }
      : scenario === "error"
        ? { kind: "error", retry: onRetry }
        : {
            kind: "ready",
            data,
            refreshError: scenario === "refreshError" ? onRetry : undefined,
          };
  return (
    <QueryClientProvider client={queryClient}>
      <I18nProvider initialLocale={locale} persistLocale={async () => undefined}>
        <LiveStatusRegion />
        <div {...applyStyles(styles.frame, narrow && styles.narrow)}>
          <AuditPageView
            presentation={{
              name: competition ? competitionOptions[0]?.label : "Liga del Pacífico",
              grouped,
              onGroupChange,
            }}
            actorOptions={actorOptions}
            competitionOptions={competitionOptions}
            organizationId="org-1"
            competitionId={competition ? "competition-1" : undefined}
            state={state}
            filters={filters}
            onFilter={(next) => {
              setFilters(next);
              setPrevious(false);
              onFilter(next);
            }}
            onNext={() => setPrevious(true)}
            onPrevious={() => setPrevious(false)}
            canPrevious={previous}
            now={NOW}
            page={previous ? 2 : 1}
          />
        </div>
      </I18nProvider>
    </QueryClientProvider>
  );
}

const meta = {
  title: "Product/Organizer/Organization/Audit",
  parameters: { layout: "fullscreen" },
  decorators: [withStubRouter],
  args: { scenario: "ready", locale: "es", onFilter: fn(), onRetry: fn() },
  argTypes: {
    scenario: {
      control: "select",
      options: [
        "ready",
        "empty",
        "filteredEmpty",
        "loading",
        "error",
        "denied",
        "refreshError",
      ] satisfies Scenario[],
    },
    locale: { control: "inline-radio", options: ["es", "en"] },
  },
  render: (args) => (
    <AuditStory key={`${args.scenario}-${args.locale}-${args.competition}`} {...args} />
  ),
} satisfies Meta<StoryArgs>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

export const ReadOnly: Story = {
  name: "Historial de decisiones",
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const history = canvas.getByRole("region", { name: "Historial de auditoría" });
    await expect(
      within(history).getByRole("button", { name: "Ver detalle de Sanción revocada" }),
    ).toBeVisible();
    await expect(
      within(history).getByRole("button", { name: "Ver detalle de Disputa abierta" }),
    ).toBeVisible();
    await expect(
      within(history).getByRole("button", { name: "Ver detalle de Resultado aprobado" }),
    ).toBeVisible();
    await expect(within(history).getByText(/Un actor no registrado/)).toBeVisible();
    await expect(within(history).queryByRole("button", { name: /editar|eliminar/i })).toBeNull();
  },
};

export const OrganizationScopes: Story = {
  name: "Organización por ámbito",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Por ámbito" }));
    const group = canvas.getByRole("button", { name: /^Torneo Verano 25/ });
    await userEvent.click(group);
    await expect(
      canvas.queryByRole("button", { name: "Ver detalle de Sanción revocada" }),
    ).toBeNull();
    await userEvent.click(group);
    await expect(
      canvas.getByRole("button", { name: "Ver detalle de Sanción revocada" }),
    ).toBeVisible();
  },
};
export const Competition: Story = {
  name: "Auditoría de competición",
  args: { competition: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("navigation", { name: "Vistas de la competición" })).toBeNull();
    await expect(canvas.queryByRole("combobox", { name: "Competición" })).toBeNull();
  },
};

export const CompetitionByResource: Story = {
  name: "Competición · Por recurso",
  args: { competition: true },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Por recurso" }));
    await expect(canvas.getByRole("button", { name: /Halcones.*2 eventos/ })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await expect(
      canvas.getByRole("button", { name: "Ver detalle de Sanción impuesta" }),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: /Sporting Quipu/ }));
    await expect(
      canvas.getByRole("button", { name: "Ver detalle de Disputa abierta" }),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Ver detalle de Sanción impuesta" }),
    ).toBeNull();
  },
};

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

async function openDetail(canvasElement: HTMLElement, action: string) {
  const canvas = within(canvasElement);
  const [trigger] = canvas
    .getAllByRole("button", { name: `Ver detalle de ${action}` })
    .filter((button) => button.getClientRects().length > 0);
  await userEvent.click(trigger!);
  const dialog = await within(canvasElement.ownerDocument.body).findByRole("dialog");
  await waitFor(() => expect(dialog).toBeVisible());
  return dialog;
}

/** Bottom sheet below 48rem, right panel from it; waits out the entry animation. */
async function expectSheetSide(dialog: HTMLElement) {
  const view = dialog.ownerDocument.defaultView!;
  const wide = view.matchMedia("(min-width: 48rem)").matches;
  await waitFor(() => {
    const box = dialog.getBoundingClientRect();
    expect(Math.round(box.bottom)).toBe(view.innerHeight);
    expect(Math.round(box.right)).toBe(view.innerWidth);
    if (wide) {
      expect(Math.round(box.top)).toBe(0);
      expect(box.left).toBeGreaterThan(0);
    } else {
      expect(Math.round(box.left)).toBe(0);
      expect(box.top).toBeGreaterThan(0);
    }
  });
}

/** The pager and «Abrir recurso» never cover each other, at any width. */
async function expectFooterFits(dialog: HTMLElement) {
  const sheet = within(dialog);
  const next = sheet.getByRole("button", { name: /^(Siguiente|Next)$/ }).getBoundingClientRect();
  const open = sheet
    .getByRole("link", { name: /^(Abrir recurso|Open resource)$/ })
    .getBoundingClientRect();
  const apart =
    next.right <= open.left ||
    open.right <= next.left ||
    next.bottom <= open.top ||
    open.bottom <= next.top;
  await expect(apart).toBe(true);
}

export const DetailSheet: Story = {
  name: "Detalle en Sheet",
  args: { competition: true },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const dialog = await openDetail(canvasElement, "Sanción revocada");
    await expectSheetSide(dialog);
    await expectFooterFits(dialog);
    const sheet = within(dialog);
    await expect(
      sheet.getByRole("heading", { name: "María Torres revocó una sanción" }),
    ).toBeVisible();
    await expect(sheet.getByText(/Apelación aceptada/)).toBeVisible();
    await expect(sheet.queryByRole("button", { name: "Filtrar por esta competición" })).toBeNull();
    await expect(sheet.queryByText("audit-request-2")).toBeNull();
    await userEvent.click(sheet.getByRole("button", { name: "Detalles técnicos" }));
    await waitFor(() => expect(sheet.getByText("audit-request-2")).toBeVisible());
    await expect(sheet.getByText("sanctions.revoked")).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Copiar referencia" })).toBeVisible();
  },
};

/** «Anterior» and «Siguiente» walk the rows on screen inside the one open sheet. */
export const DetailNavigation: Story = {
  name: "Detalle · recorrer eventos",
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const dialog = await openDetail(canvasElement, "Sanción revocada");
    const pager = within(within(dialog).getByRole("navigation", { name: "Recorrer eventos" }));
    await expect(pager.getByText("Evento 1 de 5")).toBeVisible();
    await expect(pager.getByRole("button", { name: "Anterior" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await userEvent.click(pager.getByRole("button", { name: "Siguiente" }));
    await expect(
      within(dialog).getByRole("heading", { name: "Diego Ramírez abrió una disputa" }),
    ).toBeVisible();
    await expect(pager.getByText("Evento 2 de 5")).toBeVisible();
    await userEvent.click(pager.getByRole("button", { name: "Siguiente" }));
    // No reason recorded: the section is left out, not filled with a placeholder.
    await expect(within(dialog).queryByRole("heading", { name: "Motivo" })).toBeNull();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Filtrar por esta competición" }),
    );
    await waitFor(() =>
      expect(within(canvasElement.ownerDocument.body).queryByRole("dialog")).toBeNull(),
    );
    await expect(
      within(canvasElement).getByRole("button", {
        name: "Quitar filtro Competición: Torneo Verano 25",
      }),
    ).toBeVisible();
  },
};

/** Phones get a bottom sheet whose pager and actions keep 44 px targets inside 360 px. */
export const DetailPhone360: Story = {
  name: "Detalle · 360",
  args: { competition: true },
  ...phone(360),
  play: async ({ canvasElement }) => {
    const dialog = await openDetail(canvasElement, "Sanción revocada");
    await expectSheetSide(dialog);
    await expectFooterFits(dialog);
    // Opens on the headline: the body is not scrolled past the affected object.
    await expect(within(dialog).getByRole("heading", { level: 2 })).toHaveFocus();
    await expect(dialog.querySelector("[data-slot='sheet-body']")?.scrollTop).toBe(0);
    const next = within(dialog).getByRole("button", { name: "Siguiente" });
    await expect(next.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await expect(next.getBoundingClientRect().right).toBeLessThanOrEqual(360);
    await expect(dialog.scrollWidth).toBeLessThanOrEqual(dialog.clientWidth);
  },
};

/** Organization history on a phone: the sheet's text links keep a 44 px touch target. */
export const DetailPhoneOrganization360: Story = {
  name: "Detalle · organización 360",
  ...phone(360),
  play: async ({ canvasElement }) => {
    const dialog = await openDetail(canvasElement, "Sanción revocada");
    await expectSheetSide(dialog);
    const competition = within(dialog).getByRole("link", { name: "Torneo Verano 25" });
    await expect(competition.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    const [object] = within(dialog)
      .getAllByRole("link")
      .filter((link) => link !== competition && link.textContent !== "Abrir recurso");
    await expect(object!.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  },
};

export const DetailPhone390: Story = {
  name: "Detail · EN 390",
  args: { competition: true, locale: "en" },
  ...phone(390),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [trigger] = canvas
      .getAllByRole("button", { name: "View detail for Sanction revoked" })
      .filter((button) => button.getClientRects().length > 0);
    await userEvent.click(trigger!);
    const dialog = await within(canvasElement.ownerDocument.body).findByRole("dialog", {
      name: "María Torres revoked a sanction",
    });
    await expectSheetSide(dialog);
  },
};

/** An exact actor ID waits behind «Búsqueda avanzada», out of the actor picker. */
export const AdvancedActorSearch: Story = {
  name: "Búsqueda avanzada por ID",
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: "Búsqueda avanzada" }));
    await userEvent.type(
      await body.findByRole("textbox", { name: "ID del actor" }),
      "actor-former",
    );
    await userEvent.click(body.getByRole("button", { name: "Filtrar" }));
    await expect(args.onFilter).toHaveBeenCalledWith({ actorId: "actor-former" });
    await expect(
      canvas.getByRole("button", { name: "Quitar filtro Actor: actor-former" }),
    ).toBeVisible();
  },
};

export const Filters: Story = {
  name: "Aplicar filtros",
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("combobox", { name: "Actor" }));
    await userEvent.click(await body.findByRole("option", { name: "María Torres" }));
    await expect(args.onFilter).toHaveBeenCalledWith({ actorId: "actor-organizer" });
    await userEvent.click(canvas.getByRole("button", { name: "Siguiente" }));
    await expect(canvas.getByRole("button", { name: "Anterior" })).toBeEnabled();
    await userEvent.click(canvas.getByRole("button", { name: "Limpiar filtros" }));
    await expect(canvas.getByRole("button", { name: "Anterior" })).toBeDisabled();
  },
};

export const Empty: Story = { name: "Sin actividad", args: { scenario: "empty" } };
export const FilteredEmpty: Story = {
  name: "Sin coincidencias",
  args: { scenario: "filteredEmpty" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Sin resultados con estos filtros")).toBeVisible();
    const clearButtons = canvas.getAllByRole("button", { name: "Limpiar filtros" });
    await userEvent.click(clearButtons[0]!);
    await expect(canvas.getByRole("region", { name: "Historial de auditoría" })).toBeVisible();
  },
};
export const Loading: Story = {
  name: "Cargando",
  args: { scenario: "loading" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const status = canvas.getByRole("status", { name: "Cargando auditoría" });
    await expect(status.closest("[aria-busy='true']")).toBeNull();
    const busy = canvasElement.querySelector<HTMLElement>("[aria-busy='true']");
    await expect(busy).toHaveAttribute("aria-busy", "true");
    await expect(canvas.queryByRole("region", { name: "Historial de auditoría" })).toBeNull();
    await expect(canvas.queryByRole("table")).toBeNull();

    await expect(canvas.getByRole("form", { name: "Filtrar auditoría" })).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Anterior" })).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Siguiente" })).toBeNull();
  },
};
export const LoadingNarrow: Story = {
  name: "Cargando · 360",
  args: { scenario: "loading", narrow: true },
};
export const Denied: Story = {
  name: "Sin permiso",
  args: { scenario: "denied", competition: true },
  play: async ({ canvasElement }) => {
    const exit = within(canvasElement).getByRole("link", { name: "Volver al resumen" });
    await expect(exit).toHaveAttribute("href", "/orgs/org-1/competitions/competition-1");
  },
};
export const Error: Story = {
  name: "Error con recuperación",
  args: { scenario: "error" },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Reintentar" }));
    await expect(args.onRetry).toHaveBeenCalledOnce();
  },
};
export const RefreshError: Story = {
  name: "Error al actualizar",
  args: { scenario: "refreshError" },
};
export const NarrowSpanish: Story = {
  name: "Historial · ES 360",
  args: { narrow: true, competition: true },
};
export const NarrowEnglish: Story = {
  name: "History · EN 360",
  args: { narrow: true, locale: "en", competition: true },
};
