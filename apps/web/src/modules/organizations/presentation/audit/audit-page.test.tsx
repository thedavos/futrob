// @vitest-environment jsdom
import { useState, type ComponentProps } from "react";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { PresentationTestProvider } from "@/shared/presentation/presentation-test-provider.tsx";
import { LiveStatusRegion } from "@/shared/presentation/live-status-region.tsx";
import { StubRouterProvider } from "@/shared/presentation/stub-router.tsx";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import { loadCatalog } from "@/shared/presentation/i18n/catalogs.ts";
import { createTranslator } from "@/shared/presentation/i18n/translate.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import type { AuditFilterOption, AuditFilters } from "./audit-filters.tsx";
import { auditActionGroups } from "./audit-labels.ts";
import { AUDIT_SYSTEM_DECIDED_ACTIONS, auditHeadline } from "./audit-narrative.ts";
import { AuditPageRoute, AuditPageView } from "./audit-page.tsx";
import {
  competitionAuditSearchSchema,
  organizationAuditSearchSchema,
  auditPreviousSkipsPages,
  auditSearchAtPage,
  auditSearchSchema,
} from "./audit-search.ts";

const entry = {
  id: "sanction:1",
  organizationId: "org-1",
  competitionId: "competition-1",
  actorId: "actor-organizer",
  actorName: "María Torres",
  action: "sanctions.imposed",
  reason: "Alineación indebida",
  occurredAt: "2026-11-10T12:00:00.000Z",
  requestId: "req-1",
  object: {
    type: "sanction",
    id: "sanction-1",
    label: "Cóndor FC",
    href: "/orgs/org-1/competitions/competition-1/sanctions",
  },
};

type ViewState = Parameters<typeof AuditPageView>[0]["state"];

/** Two hours after `entry`. */
const NOW = new Date("2026-11-10T14:00:00.000Z");

function TestPage(props: Omit<ComponentProps<typeof AuditPageView>, "presentation">) {
  const [grouped, onGroupChange] = useState(false);
  return <AuditPageView {...props} presentation={{ grouped, onGroupChange }} />;
}

function show(
  state: ViewState,
  options?: {
    readonly filters?: AuditFilters;
    readonly competitionId?: string;
    readonly actorOptions?: readonly AuditFilterOption[];
    readonly competitionOptions?: readonly AuditFilterOption[];
    readonly locale?: "es" | "en";
    readonly page?: number;
  },
) {
  const onFilter = vi.fn();
  const onNext = vi.fn();
  const onPrevious = vi.fn();
  const filters = options?.filters ?? {};
  const view = (next: ViewState, nextFilters = filters) => (
    <TestPage
      actorOptions={options?.actorOptions}
      canPrevious={false}
      competitionId={options?.competitionId}
      competitionOptions={options?.competitionOptions}
      filters={nextFilters}
      now={NOW}
      onFilter={onFilter}
      onNext={onNext}
      onPrevious={onPrevious}
      organizationId="org-1"
      page={options?.page}
      state={next}
    />
  );
  const result = render(view(state), {
    wrapper: ({ children }) => (
      <PresentationTestProvider initialLocale={options?.locale ?? "es"}>
        <StubRouterProvider>
          <LiveStatusRegion />
          {children}
        </StubRouterProvider>
      </PresentationTestProvider>
    ),
  });
  return {
    onFilter,
    onNext,
    onPrevious,
    renderState: (next: ViewState, nextFilters = filters) =>
      result.rerender(view(next, nextFilters)),
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("shows actor, action, reason and a link to the affected object without raw UUID noise or mutation controls", () => {
  show({ kind: "ready", data: { entries: [entry], nextCursor: null } });
  const history = screen.getByRole("region", { name: "Historial de auditoría" });
  expect(within(history).getByText("María Torres")).toBeTruthy();
  expect(within(history).getByText("Alineación indebida")).toBeTruthy();
  expect(
    within(history).getByRole("button", { name: "Ver detalle de Sanción impuesta" }),
  ).toBeTruthy();
  expect(within(history).queryByText("actor-organizer")).toBeNull();
  expect(within(history).queryByText("Correlación req-1")).toBeNull();
  expect(within(history).getByRole("link", { name: "Cóndor FC" }).getAttribute("href")).toBe(
    entry.object.href,
  );
  expect(screen.queryByRole("button", { name: /editar|eliminar/i })).toBeNull();
});

it("omits absent reasons in the timeline", () => {
  show({
    kind: "ready",
    data: { entries: [{ ...entry, id: "entry:2", reason: null }], nextCursor: null },
  });
  const history = screen.getByRole("region", { name: "Historial de auditoría" });
  expect(within(history).queryByText("Sin motivo registrado")).toBeNull();
});

it("shows the local time and describes the exact timestamp for screen readers", () => {
  show({ kind: "ready", data: { entries: [entry], nextCursor: null } });
  const history = screen.getByRole("region", { name: "Historial de auditoría" });
  const time = history.querySelector("time");
  expect(time).toHaveAttribute("dateTime", entry.occurredAt);
  expect(time).toHaveAttribute("title", expect.stringMatching(/10 de noviembre de 2026/));
  expect(
    within(history).getByRole("button", { name: "Ver detalle de Sanción impuesta" }),
  ).toHaveAccessibleDescription(/10 de noviembre de 2026/);
});

it("counts the rows shown and names the page", () => {
  show({ kind: "ready", data: { entries: [entry], nextCursor: "cursor-2" } }, { page: 2 });
  expect(screen.getByText("Mostrando 1 evento · Más recientes primero")).toBeTruthy();
  expect(screen.getByText("Página 2")).toBeTruthy();
  cleanup();

  show({
    kind: "ready",
    data: { entries: [entry, { ...entry, id: "entry:2" }], nextCursor: null },
  });
  expect(screen.getByText("Mostrando 2 eventos · Más recientes primero")).toBeTruthy();
});

it("tells what happened in a headline and keeps the technical details folded until asked", async () => {
  const user = userEvent.setup();
  show({ kind: "ready", data: { entries: [entry], nextCursor: null } });
  const history = screen.getByRole("region", { name: "Historial de auditoría" });
  await user.click(
    within(history).getByRole("button", { name: "Ver detalle de Sanción impuesta" }),
  );
  const dialog = await screen.findByRole("dialog", { name: "María Torres impuso una sanción" });
  expect(within(dialog).getByText("Alineación indebida")).toBeTruthy();
  expect(within(dialog).getByRole("link", { name: "Cóndor FC" })).toHaveAttribute(
    "href",
    entry.object.href,
  );
  expect(within(dialog).queryByText("actor-organizer")).toBeNull();
  expect(within(dialog).queryByText("req-1")).toBeNull();

  const technical = within(dialog).getByRole("button", { name: "Detalles técnicos" });
  expect(technical).toHaveAttribute("aria-expanded", "false");
  await user.click(technical);
  expect(within(dialog).getByText("actor-organizer")).toBeTruthy();
  expect(within(dialog).getByText("req-1")).toBeTruthy();
  expect(within(dialog).getByText("sanctions.imposed")).toBeTruthy();
  expect(within(dialog).getByText("sanction:sanction-1")).toBeTruthy();

  await user.click(within(dialog).getByRole("button", { name: "Copiar ID de correlación" }));
  expect(await navigator.clipboard.readText()).toBe("req-1");
  await user.click(within(dialog).getByRole("button", { name: "Copiar referencia" }));
  expect(await navigator.clipboard.readText()).toBe(
    [
      "ID del evento: sanction:1",
      "Clave de acción: sanctions.imposed",
      "Fecha UTC: 2026-11-10T12:00:00.000Z",
      "ID del actor: actor-organizer",
      "ID de correlación: req-1",
      "ID del objeto: sanction:sanction-1",
      "ID de la competición: competition-1",
    ].join("\n"),
  );
  expect(await screen.findByText("Referencia copiada")).toBeTruthy();
});

it("shows the reason only when one was recorded", async () => {
  const user = userEvent.setup();
  show({
    kind: "ready",
    data: { entries: [{ ...entry, reason: null, requestId: null }], nextCursor: null },
  });
  await user.click(screen.getAllByRole("button", { name: "Ver detalle de Sanción impuesta" })[0]!);
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).queryByRole("heading", { name: "Motivo" })).toBeNull();
  expect(within(dialog).queryByText("Sin motivo registrado")).toBeNull();
  await user.click(within(dialog).getByRole("button", { name: "Detalles técnicos" }));
  expect(within(dialog).getByText("No registrado")).toBeTruthy();
});

it.each([
  [{ actorName: null }, "Alguien impuso una sanción"],
  [{ actorName: null, actorId: null }, "Un actor no registrado impuso una sanción"],
  [{ action: "billing.custom_reset" }, "María Torres registró la acción «billing.custom_reset»"],
])("falls back to a readable headline when a name is missing (%o)", async (patch, headline) => {
  const user = userEvent.setup();
  show({ kind: "ready", data: { entries: [{ ...entry, ...patch }], nextCursor: null } });
  await user.click(screen.getAllByRole("button", { name: /^Ver detalle de / })[0]!);
  expect(await screen.findByRole("dialog", { name: headline })).toBeTruthy();
});

it.each(["es", "en"] as const)(
  "gives every known action a %s headline that names the actor",
  async (locale) => {
    await loadCatalog(locale);
    const t = createTranslator(locale);
    const actions = auditActionGroups(t, { competitionScoped: false }).flatMap((group) =>
      group.items.map((item) => item.value),
    );
    expect(actions.length).toBeGreaterThan(40);
    for (const action of actions) {
      const headline = auditHeadline({ ...entry, action }, t);
      expect(headline).not.toMatch(/audit\.|\{actor\}|billing\.|results\./);
      // A decision the system took names no one, even with an actor on record.
      if (AUDIT_SYSTEM_DECIDED_ACTIONS.has(action)) expect(headline).not.toContain("María Torres");
      else expect(headline).toContain("María Torres");
    }
  },
);

it("names an unlabelled object by its kind, never by its ID", async () => {
  const user = userEvent.setup();
  show({
    kind: "ready",
    data: {
      entries: [{ ...entry, object: { ...entry.object, label: null, href: null } }],
      nextCursor: null,
    },
  });
  const history = screen.getByRole("region", { name: "Historial de auditoría" });
  expect(within(history).getByText("Sanción sin nombre")).toBeTruthy();
  expect(within(history).queryByText("sanction-1")).toBeNull();
  await user.click(
    within(history).getByRole("button", { name: "Ver detalle de Sanción impuesta" }),
  );
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText("Sanción sin nombre")).toBeTruthy();
  // The kind is already in the name: no «· Sanción» after it.
  expect(within(dialog).queryByText("· Sanción")).toBeNull();
  // The sheet opens on its headline, so the body starts at the top on short screens.
  await waitFor(() =>
    expect(document.activeElement).toBe(within(dialog).getByRole("heading", { level: 2 })),
  );
  expect(within(dialog).queryByRole("link", { name: "Abrir recurso" })).toBeNull();
});

it("keeps the person who started an operation out of a decision the system took", async () => {
  const user = userEvent.setup();
  show({
    kind: "ready",
    data: {
      entries: [{ ...entry, action: "results.integrity_review_required", reason: null }],
      nextCursor: null,
    },
  });
  await user.click(
    screen.getAllByRole("button", { name: "Ver detalle de Revisión de integridad requerida" })[0]!,
  );
  const dialog = await screen.findByRole("dialog", {
    name: "La selección pasó a revisión de integridad",
  });
  expect(within(dialog).getByRole("heading", { name: "Iniciado por" })).toBeTruthy();
  expect(within(dialog).queryByRole("heading", { name: "Actor" })).toBeNull();
  expect(within(dialog).getByText("María Torres")).toBeTruthy();
});

it("credits a migrated proposal to its original proposer, not to whoever started the review", async () => {
  const user = userEvent.setup();
  show(
    {
      kind: "ready",
      data: {
        entries: [{ ...entry, action: "results.legacy_review_required", reason: null }],
        nextCursor: null,
      },
    },
    { locale: "en" },
  );
  await user.click(screen.getAllByRole("button", { name: /^View detail for / })[0]!);
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByRole("heading", { name: "Originally proposed by" })).toBeTruthy();
  expect(within(dialog).queryByRole("heading", { name: "Triggered by" })).toBeNull();
  expect(within(dialog).getByText("María Torres")).toBeTruthy();
});

it("still names the event's competition scope when the competition catalog is unavailable", async () => {
  const user = userEvent.setup();
  show({ kind: "ready", data: { entries: [entry], nextCursor: null } });
  await user.click(screen.getAllByRole("button", { name: "Ver detalle de Sanción impuesta" })[0]!);
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByRole("heading", { name: "Competición" })).toBeTruthy();
  expect(within(dialog).getByText("Nombre no disponible")).toBeTruthy();
  expect(within(dialog).queryByRole("link", { name: "Nombre no disponible" })).toBeNull();
  await user.click(within(dialog).getByRole("button", { name: "Detalles técnicos" }));
  await user.click(within(dialog).getByRole("button", { name: "Copiar ID de la competición" }));
  expect(await navigator.clipboard.readText()).toBe("competition-1");
});

it("names the event's competition in the organization history, and copies the UTC instant", async () => {
  const user = userEvent.setup();
  show(
    { kind: "ready", data: { entries: [entry], nextCursor: null } },
    { competitionOptions: [{ id: "competition-1", label: "Torneo Verano 25" }] },
  );
  await user.click(screen.getAllByRole("button", { name: "Ver detalle de Sanción impuesta" })[0]!);
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByRole("heading", { name: "Competición" })).toBeTruthy();
  expect(within(dialog).getByRole("link", { name: "Torneo Verano 25" })).toHaveAttribute(
    "href",
    "/orgs/org-1/competitions/competition-1",
  );
  await user.click(within(dialog).getByRole("button", { name: "Detalles técnicos" }));
  await user.click(within(dialog).getByRole("button", { name: "Copiar Fecha UTC" }));
  expect(await navigator.clipboard.readText()).toBe(entry.occurredAt);
});

it("writes the headline in English", async () => {
  const user = userEvent.setup();
  show({ kind: "ready", data: { entries: [entry], nextCursor: null } }, { locale: "en" });
  await user.click(screen.getAllByRole("button", { name: "View detail for Sanction imposed" })[0]!);
  expect(
    await screen.findByRole("dialog", { name: "María Torres imposed a sanction" }),
  ).toBeTruthy();
  expect(screen.getByText("Showing 1 event · Newest first")).toBeTruthy();
});

it("walks the visible events with Previous and Next in one sheet, then returns focus to the row", async () => {
  const user = userEvent.setup();
  const older = {
    ...entry,
    id: "entry:2",
    action: "competitions.entry_approved",
    actorName: "Diego Ramírez",
    actorId: "actor-staff",
    reason: null,
    occurredAt: "2026-11-09T12:00:00.000Z",
  };
  show({ kind: "ready", data: { entries: [entry, older], nextCursor: null } });
  const history = screen.getByRole("region", { name: "Historial de auditoría" });
  await user.click(
    within(history).getByRole("button", { name: "Ver detalle de Sanción impuesta" }),
  );
  let dialog = await screen.findByRole("dialog", { name: "María Torres impuso una sanción" });
  const pager = within(dialog).getByRole("navigation", { name: "Recorrer eventos" });
  expect(within(pager).getByText("Evento 1 de 2")).toBeTruthy();
  expect(within(pager).getByRole("button", { name: "Anterior" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );

  await user.click(within(pager).getByRole("button", { name: "Siguiente" }));
  dialog = await screen.findByRole("dialog", { name: "Diego Ramírez aprobó una inscripción" });
  expect(screen.getAllByRole("dialog")).toHaveLength(1);
  expect(within(dialog).getByText("Evento 2 de 2")).toBeTruthy();
  expect(within(dialog).queryByRole("heading", { name: "Motivo" })).toBeNull();
  expect(within(dialog).getByRole("button", { name: "Siguiente" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await user.click(within(dialog).getByRole("button", { name: "Eventos de esta página" }));
  await user.click(within(dialog).getByRole("button", { name: /María Torres impuso una sanción/ }));
  expect(within(dialog).getByText("Evento 1 de 2")).toBeTruthy();
  await user.click(within(pager).getByRole("button", { name: "Siguiente" }));
  // Arrow keys stay with scrolling: they do not walk events.
  await user.keyboard("{ArrowUp}");
  expect(screen.getByRole("dialog", { name: "Diego Ramírez aprobó una inscripción" })).toBeTruthy();

  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() =>
    expect(document.activeElement).toBe(
      within(history).getByRole("button", { name: "Ver detalle de Inscripción aprobada" }),
    ),
  );
});

it("narrows the history by the event's actor or competition from the sheet", async () => {
  const user = userEvent.setup();
  const { onFilter } = show(
    { kind: "ready", data: { entries: [entry], nextCursor: null } },
    { filters: { action: "sanctions.imposed" } },
  );
  await user.click(screen.getAllByRole("button", { name: "Ver detalle de Sanción impuesta" })[0]!);
  let dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: "Filtrar por este actor" }));
  expect(onFilter).toHaveBeenLastCalledWith({
    action: "sanctions.imposed",
    actorId: "actor-organizer",
  });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  await user.click(screen.getAllByRole("button", { name: "Ver detalle de Sanción impuesta" })[0]!);
  dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: "Filtrar por esta competición" }));
  expect(onFilter).toHaveBeenLastCalledWith({
    action: "sanctions.imposed",
    competitionId: "competition-1",
  });
});

it("groups the current competition page by resource and walks the sheet in grouped order", async () => {
  const user = userEvent.setup();
  const other = {
    ...entry,
    id: "sanction:2",
    action: "sanctions.revoked",
    object: { ...entry.object, id: "sanction-2", label: "Atlas" },
  };
  const oldest = {
    ...entry,
    id: "sanction:3",
    action: "sanctions.revoked",
    actorName: "Lucía Rojas",
    occurredAt: "2026-11-09T12:00:00.000Z",
  };
  show(
    { kind: "ready", data: { entries: [entry, other, oldest], nextCursor: "next" } },
    { competitionId: "competition-1" },
  );
  expect(screen.getByRole("button", { name: "Cronología" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(screen.getByRole("heading", { name: /Hoy/ })).toBeTruthy();
  expect(screen.getByRole("heading", { name: /Ayer/ })).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Por recurso" }));
  expect(screen.getByRole("button", { name: /Cóndor FC.*2 eventos/ })).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await user.click(screen.getByRole("button", { name: "Ver detalle de Sanción impuesta" }));
  const dialog = await screen.findByRole("dialog");
  const next = within(dialog).getByRole("button", { name: "Siguiente" });
  await user.click(next);
  expect(
    within(dialog).getByRole("heading", { name: "Lucía Rojas revocó una sanción" }),
  ).toBeTruthy();
  await user.click(next);
  expect(
    within(dialog).getByRole("heading", { name: "María Torres revocó una sanción" }),
  ).toBeTruthy();
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByRole("button", { name: /Atlas.*1 evento/ })).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Ver detalle de Sanción revocada" }),
    ),
  );
});

it("separates registrations sharing the competition ID and keeps system decisions anonymous", async () => {
  const user = userEvent.setup();
  const signup = (label: string, id: string, action = "competitions.entry_registered") => ({
    ...entry,
    id,
    action,
    object: { ...entry.object, type: "competition", id: "competition-1", label },
  });
  show(
    {
      kind: "ready",
      data: {
        entries: [
          signup("Atlas", "1", "competitions.entry_approved"),
          signup("Norte", "2"),
          signup("Atlas", "3"),
          { ...entry, action: "results.confirmation_expired", actorName: "Original", reason: null },
        ],
        nextCursor: null,
      },
    },
    { competitionId: "competition-1" },
  );
  expect(screen.queryByText("Original")).toBeNull();
  expect(screen.getByText(/Venció la confirmación/)).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Por recurso" }));
  const atlas = screen.getByRole("button", { name: /Atlas.*2 eventos/ });
  const norte = screen.getByRole("button", { name: /Norte.*1 evento/ });
  expect(atlas).toHaveAttribute("aria-expanded", "true");
  await user.click(norte);
  expect(atlas).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("button", { name: "Ver detalle de Inscripción aprobada" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Cronología" }));
  expect(screen.getByRole("button", { name: "Ver detalle de Inscripción aprobada" })).toBeTruthy();
});

it("retains filters and cursors when parsing a grouped competition deep link", () => {
  const search = { view: "resource", action: "results.approved", pages: ["cursor-2"] };
  expect(competitionAuditSearchSchema.parse(search)).toEqual(search);
  expect(competitionAuditSearchSchema.parse({ ...search, view: "unknown" }).view).toBeUndefined();
  expect(auditSearchSchema.parse(search)).not.toHaveProperty("view");
});

it("keeps the competition fixed on its own audit: no competition shortcut, and no actor one once applied", async () => {
  const user = userEvent.setup();
  show(
    { kind: "ready", data: { entries: [entry], nextCursor: null } },
    { competitionId: "competition-1", filters: { actorId: "actor-organizer" } },
  );
  await user.click(screen.getAllByRole("button", { name: "Ver detalle de Sanción impuesta" })[0]!);
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).queryByRole("button", { name: "Filtrar por esta competición" })).toBeNull();
  expect(within(dialog).queryByRole("button", { name: "Filtrar por este actor" })).toBeNull();
  expect(within(dialog).queryByRole("heading", { name: "Acotar el historial" })).toBeNull();
  expect(within(dialog).queryByRole("heading", { name: "Competición" })).toBeNull();
});

it("leads the organization audit back to its settings and keeps the competition audit without a trail", () => {
  show({ kind: "ready", data: { entries: [entry], nextCursor: null } });
  const trail = screen.getByRole("navigation", { name: "Migas de pan" });
  expect(within(trail).getByRole("link", { name: "Ajustes de la organización" })).toHaveAttribute(
    "href",
    "/orgs/org-1/settings",
  );
  expect(within(trail).getByText("Auditoría")).toHaveAttribute("aria-current", "page");
  cleanup();

  show(
    { kind: "ready", data: { entries: [entry], nextCursor: null } },
    { competitionId: "competition-1" },
  );
  expect(screen.queryByRole("navigation", { name: "Migas de pan" })).toBeNull();
  cleanup();

  show({ kind: "denied" });
  expect(screen.queryByRole("navigation", { name: "Migas de pan" })).toBeNull();
  expect(screen.getByRole("link", { name: "Volver a la organización" })).toHaveAttribute(
    "href",
    "/orgs/org-1",
  );
});

it("omits the redundant competition overview tab on the competition audit screen", () => {
  show(
    { kind: "ready", data: { entries: [entry], nextCursor: null } },
    { competitionId: "competition-1" },
  );
  expect(screen.queryByRole("navigation", { name: "Vistas de la competición" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Resumen" })).toBeNull();
  expect(screen.queryByRole("combobox", { name: "Competición" })).toBeNull();
});

it("keeps filters on an empty filtered read and lets the organizer clear them", async () => {
  const user = userEvent.setup();
  const { onFilter } = show(
    { kind: "ready", data: { entries: [], nextCursor: null } },
    { filters: { actorId: "actor-organizer" } },
  );
  expect(screen.getByText("Sin resultados con estos filtros")).toBeTruthy();
  expect(screen.queryByText("Sin actividad registrada")).toBeNull();
  const clearButtons = screen.getAllByRole("button", { name: "Limpiar filtros" });
  await user.click(clearButtons[0]!);
  expect(onFilter).toHaveBeenCalledWith({});
});

it("applies competition, action, actor and full UTC date filters", async () => {
  const user = userEvent.setup();
  const { onFilter } = show(
    { kind: "ready", data: { entries: [entry], nextCursor: null } },
    {
      actorOptions: [{ id: "actor-organizer", label: "María Torres" }],
      competitionOptions: [{ id: "competition-1", label: "Torneo Verano 25" }],
    },
  );

  await user.click(screen.getByRole("combobox", { name: "Competición" }));
  await user.click(await screen.findByRole("option", { name: "Torneo Verano 25" }));
  expect(onFilter).toHaveBeenLastCalledWith({ competitionId: "competition-1" });

  await user.click(screen.getByRole("combobox", { name: "Acción" }));
  await user.click(await screen.findByRole("option", { name: "Sanción impuesta" }));
  expect(onFilter).toHaveBeenLastCalledWith({ action: "sanctions.imposed" });

  await user.click(screen.getByRole("combobox", { name: "Actor" }));
  await user.click(await screen.findByRole("option", { name: "María Torres" }));
  expect(onFilter).toHaveBeenLastCalledWith({ actorId: "actor-organizer" });

  await user.click(screen.getByRole("button", { name: "Fechas" }));
  await user.type(await screen.findByLabelText("Desde (UTC)"), "2026-11-01");
  await user.type(screen.getByLabelText("Hasta (UTC)"), "2026-11-10");
  await user.click(screen.getByRole("button", { name: "Aplicar rango" }));
  expect(onFilter).toHaveBeenLastCalledWith({
    from: "2026-11-01T00:00:00.000Z",
    to: "2026-11-10T23:59:59.999Z",
  });
});

it.each([
  ["authorization.organization-role.changed", "Rol de organización cambiado"],
  ["authorization.grant.created", "Permiso concedido"],
  ["competitions.entry_registered", "Equipo inscrito"],
  ["competitions.entry_approved", "Inscripción aprobada"],
  ["competitions.entry_rejected", "Inscripción rechazada"],
  ["teams.roster_member_added", "Jugador añadido a la plantilla"],
  ["results.confirmation_expired", "Confirmación vencida"],
  ["teams.external_club_connected", "Club asociado"],
  ["competitions.paused", "Competición pausada"],
  ["competitions.finished", "Competición finalizada"],
  ["competitions.archived", "Competición archivada"],
  ["competitions.draft_deleted", "Borrador eliminado"],
  ["game_data.sync_queued", "Sincronización solicitada"],
  ["game_data.sync_completed", "Sincronización completada"],
])("translates the audit action %s", (action, label) => {
  show({ kind: "ready", data: { entries: [{ ...entry, action }], nextCursor: null } });
  const history = screen.getByRole("region", { name: "Historial de auditoría" });
  expect(within(history).getByRole("button", { name: "Ver detalle de " + label })).toBeTruthy();
});

it("filters by an exact actor ID from the advanced search, not from the actor picker", async () => {
  const user = userEvent.setup();
  const { onFilter } = show({ kind: "ready", data: { entries: [entry], nextCursor: null } });
  await user.click(screen.getByRole("combobox", { name: "Actor" }));
  expect(await screen.findByRole("option", { name: "María Torres" })).toBeTruthy();
  expect(screen.queryByRole("option", { name: /por ID/ })).toBeNull();
  await user.keyboard("{Escape}");

  await user.click(screen.getByRole("button", { name: "Búsqueda avanzada" }));
  await user.type(
    await screen.findByRole("textbox", { name: "ID del actor" }),
    " actor-former {Enter}",
  );
  expect(onFilter).toHaveBeenLastCalledWith({ actorId: "actor-former" });
});

it("keeps the actor ID editor open with a field error when the ID exceeds the contract limit", async () => {
  const user = userEvent.setup();
  const { onFilter } = show({ kind: "ready", data: { entries: [entry], nextCursor: null } });
  await user.click(screen.getByRole("button", { name: "Búsqueda avanzada" }));
  const input = await screen.findByRole("textbox", { name: "ID del actor" });
  await user.click(input);
  await user.paste("a".repeat(201));
  await user.keyboard("{Enter}");
  expect(onFilter).not.toHaveBeenCalled();
  expect(input).toHaveAttribute("aria-invalid", "true");
  expect(screen.getByText("El ID del actor admite hasta 200 caracteres.")).toBeTruthy();
  await user.clear(input);
  await user.paste("a".repeat(200));
  await user.keyboard("{Enter}");
  expect(onFilter).toHaveBeenLastCalledWith({ actorId: "a".repeat(200) });
});

it("offers competition-scoped permission changes in the competition audit action filter", async () => {
  const user = userEvent.setup();
  const { onFilter } = show(
    { kind: "ready", data: { entries: [entry], nextCursor: null } },
    { competitionId: "competition-1" },
  );
  await user.click(screen.getByRole("combobox", { name: "Acción" }));
  const search = await screen.findByPlaceholderText("Buscar en la lista");
  expect(screen.getByRole("group", { name: "Resultados y disputas" })).toBeTruthy();
  await user.type(search, "permiso concedido");
  const granted = await screen.findByRole("option", { name: "Permiso concedido" });
  expect(screen.queryByRole("group", { name: "Resultados y disputas" })).toBeNull();
  expect(onFilter).not.toHaveBeenCalled();
  expect(screen.getByRole("combobox", { name: "Acción" })).toBeTruthy();
  expect(screen.queryByRole("option", { name: "Rol de organización cambiado" })).toBeNull();
  await user.click(granted);
  expect(onFilter).toHaveBeenLastCalledWith({ action: "authorization.grant.created" });
});

it("rejects a reversed date range inside the date popover before applying filters", async () => {
  const user = userEvent.setup();
  const { onFilter } = show({ kind: "ready", data: { entries: [entry], nextCursor: null } });
  await user.click(screen.getByRole("button", { name: "Fechas" }));
  await user.type(await screen.findByLabelText("Desde (UTC)"), "2026-11-11");
  await user.type(screen.getByLabelText("Hasta (UTC)"), "2026-11-10");
  await user.click(screen.getByRole("button", { name: "Aplicar rango" }));
  expect(screen.getByText("La fecha final debe ser igual o posterior a la inicial.")).toBeTruthy();
  expect(screen.getByLabelText("Hasta (UTC)")).toHaveAttribute("aria-invalid", "true");
  expect(onFilter).not.toHaveBeenCalled();
});

it("keeps cached entries on a refresh error and offers recovery", async () => {
  const user = userEvent.setup();
  const retry = vi.fn();
  show({ kind: "ready", data: { entries: [entry], nextCursor: null }, refreshError: retry });
  expect(screen.getByRole("region", { name: "Historial de auditoría" })).toBeTruthy();
  expect(
    screen.getByText("No pudimos actualizar la auditoría. Ves la última lectura correcta."),
  ).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Reintentar" }));
  expect(retry).toHaveBeenCalledOnce();
});

it("offers the next page only when a cursor exists", async () => {
  const user = userEvent.setup();
  const { onNext } = show({ kind: "ready", data: { entries: [entry], nextCursor: "cursor-2" } });
  await user.click(screen.getByRole("button", { name: "Siguiente" }));
  expect(onNext).toHaveBeenCalledWith("cursor-2");
  expect(screen.getByRole("button", { name: "Anterior" })).toBeDisabled();
});

it("distinguishes permission denial from an empty history and provides a safe exit link", () => {
  show({ kind: "denied" }, { competitionId: "competition-1" });
  expect(screen.getByText("Auditoría no disponible")).toBeTruthy();
  expect(screen.queryByRole("form", { name: "Filtrar auditoría" })).toBeNull();
  expect(screen.getByRole("link", { name: "Volver al resumen" }).getAttribute("href")).toBe(
    "/orgs/org-1/competitions/competition-1",
  );
});

it("announces loading without exposing fake events", () => {
  show({ kind: "loading" });
  const status = screen.getByRole("status", { name: "Cargando auditoría" });
  expect(status.closest("[aria-busy='true']")).toBeNull();
  const busy = document.querySelector<HTMLElement>("[aria-busy='true']");
  expect(busy?.getAttribute("aria-label")).toBe("Cargando auditoría");
  expect(screen.queryByRole("region", { name: "Historial de auditoría" })).toBeNull();
  expect(screen.queryByRole("table")).toBeNull();

  expect(screen.getByRole("form", { name: "Filtrar auditoría" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Anterior" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Siguiente" })).toBeNull();
  expect(screen.queryByRole("button", { name: /Ver detalle de/ })).toBeNull();
});

it("announces a filter refetch on the same live region outside the busy skeleton", () => {
  const ready = { kind: "ready" as const, data: { entries: [entry], nextCursor: null } };
  const { renderState } = show(ready);
  const status = screen.getByRole("status");
  expect(status.getAttribute("aria-label")).toBeNull();
  expect(status.closest("[aria-busy='true']")).toBeNull();
  renderState({ kind: "loading" });
  expect(status.getAttribute("aria-label")).toBe("Cargando auditoría");
  expect(status.closest("[aria-busy='true']")).toBeNull();
  expect(document.querySelector("[aria-busy='true']")).toBeTruthy();
  expect(screen.queryByRole("region", { name: "Historial de auditoría" })).toBeNull();
  renderState(ready);
  expect(status.getAttribute("aria-label")).toBeNull();
  const history = screen.getByRole("region", { name: "Historial de auditoría" });
  expect(within(history).getByText("María Torres")).toBeTruthy();
});

/** The organization audit route as the app declares it, plus a resource the log links to. */
function auditRouter(initialEntry: string) {
  const root = createRootRoute({ component: Outlet });
  const auditRoute = createRoute({
    getParentRoute: () => root,
    path: "/orgs/$orgId/settings/audit",
    validateSearch: organizationAuditSearchSchema,
    component: function AuditRoute() {
      const { view, ...search } = organizationAuditSearchSchema.parse(auditRoute.useSearch());
      const navigate = auditRoute.useNavigate();
      return (
        <AuditPageRoute
          presentation={{
            grouped: view === "scope",
            onGroupChange: (grouped) =>
              void navigate({
                search: { ...search, view: grouped ? "scope" : undefined },
                replace: true,
                resetScroll: false,
              }),
          }}
          onSearchChange={(next, change) => {
            void navigate({
              search: { ...next, view },
              replace: true,
              resetScroll: change === "page",
            });
          }}
          organizationId="org-1"
          search={search}
        />
      );
    },
  });
  const sanctionsRoute = createRoute({
    getParentRoute: () => root,
    path: "/orgs/$orgId/competitions/$competitionId/sanctions",
    component: () => <h1>Sanciones</h1>,
  });
  return createRouter({
    routeTree: root.addChildren([auditRoute, sanctionsRoute]),
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
  });
}

function serveAudit(options?: {
  readonly initialEntry?: string;
  readonly deniedCompetitionId?: string;
  readonly deniedStatus?: number;
  /** A cursor the API refuses, as it does one it did not issue for these filters. */
  readonly refusedCursor?: string;
  readonly seed?: (client: QueryClient) => void;
}) {
  const calls: URL[] = [];
  let denied = false;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), "https://web.test");
      if (url.pathname === "/api/v1/authorization/effective-access")
        return Response.json({
          actorId: "organizer",
          scope: { organizationId: "org-1" },
          roles: [],
          permissions: [
            {
              permission: ORGANIZATION_PERMISSION.auditTrailRead,
              allowed: true,
              decidedAt: "organization",
            },
          ],
        });
      if (url.pathname === "/api/v1/organizations/org-1/audit") {
        calls.push(url);
        if (
          denied ||
          (options?.deniedCompetitionId &&
            url.searchParams.get("competitionId") === options.deniedCompetitionId)
        )
          return Response.json(
            { code: "authorization.forbidden", messageKey: "errors.authorization.forbidden" },
            { status: denied ? 403 : (options?.deniedStatus ?? 403) },
          );
        if (options?.refusedCursor && url.searchParams.get("cursor") === options.refusedCursor)
          return Response.json(
            { code: "api.validation_error", messageKey: "errors.api.validation_error" },
            { status: 400 },
          );
        return Response.json({
          entries: [{ ...entry, id: url.searchParams.get("cursor") ?? "first" }],
          nextCursor: url.searchParams.has("cursor") ? null : "page-2",
        });
      }
      return Response.json(
        { code: "api.not_found", messageKey: "errors.api.not_found" },
        { status: 404 },
      );
    }),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });
  options?.seed?.(client);
  const router = auditRouter(options?.initialEntry ?? "/orgs/org-1/settings/audit");
  render(
    <QueryClientProvider client={client}>
      <PresentationTestProvider initialLocale="es">
        <RouterProvider router={router} />
      </PresentationTestProvider>
    </QueryClientProvider>,
  );
  return {
    calls,
    client,
    router,
    deny: () => {
      denied = true;
    },
  };
}

it("lets the reader leave a competition filter whose audit is denied and reloads the global history", async () => {
  const user = userEvent.setup();
  const { calls } = serveAudit({
    deniedCompetitionId: "competition-2",
    seed: (client) =>
      client.setQueryData(queryKeys.competitions.byOrganization("org-1"), {
        competitions: [{ id: "competition-2", name: "Copa Invierno" }],
      }),
  });
  await screen.findByRole("region", { name: "Historial de auditoría" });
  await user.click(screen.getByRole("combobox", { name: "Competición" }));
  await user.click(await screen.findByRole("option", { name: "Copa Invierno" }));
  expect(await screen.findByText("Sin acceso a esta competición")).toBeTruthy();
  expect(screen.getByRole("form", { name: "Filtrar auditoría" })).toBeTruthy();
  const deniedCalls = calls.length;
  await user.click(screen.getByRole("button", { name: "Ver todas las competiciones" }));
  await screen.findByRole("region", { name: "Historial de auditoría" });
  expect(screen.getByRole("combobox", { name: "Competición" })).toHaveTextContent(
    "Todas las competiciones",
  );
  expect(screen.getByRole("button", { name: "Anterior" })).toBeDisabled();
  expect(calls.slice(deniedCalls).some((call) => call.searchParams.has("competitionId"))).toBe(
    false,
  );
});

it("treats an expired session on a competition filter as a general denial, not a competition one", async () => {
  const user = userEvent.setup();
  serveAudit({
    deniedCompetitionId: "competition-2",
    deniedStatus: 401,
    seed: (client) =>
      client.setQueryData(queryKeys.competitions.byOrganization("org-1"), {
        competitions: [{ id: "competition-2", name: "Copa Invierno" }],
      }),
  });
  await screen.findByRole("region", { name: "Historial de auditoría" });
  await user.click(screen.getByRole("combobox", { name: "Competición" }));
  await user.click(await screen.findByRole("option", { name: "Copa Invierno" }));
  expect(await screen.findByText("Auditoría no disponible")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Ver todas las competiciones" })).toBeNull();
});

it("does not offer cached member data once membership read access is gone", async () => {
  const user = userEvent.setup();
  serveAudit({
    seed: (client) =>
      client.setQueryData(queryKeys.organizations.members("org-1"), {
        kind: "data",
        members: [{ actorId: "actor-hidden", displayName: null, email: "ana@club.test" }],
      }),
  });
  await screen.findByRole("region", { name: "Historial de auditoría" });
  await user.click(screen.getByRole("combobox", { name: "Actor" }));
  expect(await screen.findByRole("option", { name: "María Torres" })).toBeTruthy();
  expect(screen.queryByRole("option", { name: "ana@club.test" })).toBeNull();
});

it("keeps applied filters on the next page and resets pagination when filters change", async () => {
  const user = userEvent.setup();
  const { calls } = serveAudit();
  await screen.findByRole("region", { name: "Historial de auditoría" });
  await user.click(screen.getByRole("combobox", { name: "Actor" }));
  await user.click(await screen.findByRole("option", { name: "María Torres" }));
  await screen.findByRole("region", { name: "Historial de auditoría" });
  await user.click(screen.getByRole("button", { name: "Siguiente" }));
  await screen.findByRole("region", { name: "Historial de auditoría" });
  expect(calls.at(-1)?.searchParams.get("actorId")).toBe("actor-organizer");
  expect(calls.at(-1)?.searchParams.get("cursor")).toBe("page-2");
  await user.click(screen.getByRole("button", { name: "Limpiar filtros" }));
  await screen.findByRole("region", { name: "Historial de auditoría" });
  expect(screen.getByRole("button", { name: "Anterior" })).toBeDisabled();
  expect(screen.getByRole("combobox", { name: "Actor" })).toHaveTextContent("Todos los actores");
});

it("follows an affected resource inside the app without also opening the detail", async () => {
  const user = userEvent.setup();
  const { router } = serveAudit();
  const history = await screen.findByRole("region", { name: "Historial de auditoría" });
  const load = vi.fn();
  router.subscribe("onBeforeLoad", load);
  await user.click(within(history).getByRole("link", { name: "Cóndor FC" }));
  await screen.findByRole("heading", { name: "Sanciones" });
  expect(load).toHaveBeenCalled();
  expect(router.state.location.pathname).toBe("/orgs/org-1/competitions/competition-1/sanctions");
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("removes cached entries after a refreshed read returns 403", async () => {
  const { client, deny } = serveAudit();
  await screen.findByRole("region", { name: "Historial de auditoría" });
  deny();
  await act(async () => {
    await client.invalidateQueries({
      queryKey: queryKeys.organizations.audit("org-1", {}).slice(0, 3),
    });
  });
  expect(await screen.findByText("Auditoría no disponible")).toBeTruthy();
  expect(screen.queryByText("María Torres")).toBeNull();
});

it("keeps filters and page in the URL, so Back from a resource reopens the same read", async () => {
  const user = userEvent.setup();
  const { calls, router } = serveAudit();
  await screen.findByRole("region", { name: "Historial de auditoría" });
  await user.click(screen.getByRole("combobox", { name: "Actor" }));
  await user.click(await screen.findByRole("option", { name: "María Torres" }));
  await screen.findByRole("region", { name: "Historial de auditoría" });
  await user.click(screen.getByRole("button", { name: "Siguiente" }));
  await waitFor(() => expect(calls.at(-1)?.searchParams.get("cursor")).toBe("page-2"));
  expect(router.state.location.search).toEqual({ actor: "actor-organizer", pages: ["page-2"] });

  await router.navigate({
    to: "/orgs/$orgId/competitions/$competitionId/sanctions",
    params: { orgId: "org-1", competitionId: "competition-1" },
  });
  await screen.findByRole("heading", { name: "Sanciones" });
  router.history.back();

  await screen.findByRole("region", { name: "Historial de auditoría" });
  expect(router.state.location.search).toEqual({ actor: "actor-organizer", pages: ["page-2"] });
  expect(screen.getByRole("combobox", { name: "Actor" })).toHaveTextContent("María Torres");
  expect(screen.getByRole("button", { name: "Anterior" })).toBeEnabled();
  expect(
    screen.getByRole("button", { name: "Quitar filtro Actor: María Torres" }),
  ).toBeInTheDocument();
  expect(calls.at(-1)?.searchParams.get("actorId")).toBe("actor-organizer");
  expect(calls.at(-1)?.searchParams.get("cursor")).toBe("page-2");
});

it("opens straight on the filters and page of a shared link, dropping values the API would refuse", async () => {
  const { calls } = serveAudit({
    initialEntry:
      "/orgs/org-1/settings/audit?action=sanctions.imposed&from=not-a-date&pages=%5B%22page-2%22%5D",
  });
  await screen.findByRole("region", { name: "Historial de auditoría" });
  expect(calls.at(-1)?.searchParams.get("action")).toBe("sanctions.imposed");
  expect(calls.at(-1)?.searchParams.get("cursor")).toBe("page-2");
  expect(calls.at(-1)?.searchParams.has("from")).toBe(false);
  expect(
    screen.getByRole("button", { name: "Quitar filtro Acción: Sanción impuesta" }),
  ).toBeInTheDocument();
});

it("removes one filter from its chip, back to the first page, and keeps the others", async () => {
  const user = userEvent.setup();
  const { calls, router } = serveAudit({
    initialEntry:
      "/orgs/org-1/settings/audit?action=sanctions.imposed&actor=actor-organizer&pages=%5B%22page-2%22%5D",
  });
  await screen.findByRole("region", { name: "Historial de auditoría" });

  await user.click(screen.getByRole("button", { name: "Quitar filtro Acción: Sanción impuesta" }));

  await waitFor(() => expect(router.state.location.search).toEqual({ actor: "actor-organizer" }));
  await waitFor(() => expect(calls.at(-1)?.searchParams.has("cursor")).toBe(false));
  expect(calls.at(-1)?.searchParams.has("action")).toBe(false);
  expect(screen.getByRole("button", { name: "Anterior" })).toBeDisabled();
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Quitar filtro Actor: María Torres" }),
    ),
  );
});

it("offers the first page, filters kept, when a link names a page the API refuses", async () => {
  const user = userEvent.setup();
  const { calls, router } = serveAudit({
    refusedCursor: "stale",
    initialEntry: "/orgs/org-1/settings/audit?action=sanctions.imposed&pages=%5B%22stale%22%5D",
  });
  await screen.findByText(
    "Esta página del historial ya no está disponible. Tus filtros se mantienen.",
  );
  expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();

  await user.click(screen.getByRole("button", { name: "Ir a la primera página" }));

  await screen.findByRole("region", { name: "Historial de auditoría" });
  expect(router.state.location.search).toEqual({ action: "sanctions.imposed" });
  expect(calls.at(-1)?.searchParams.has("cursor")).toBe(false);
  expect(calls.at(-1)?.searchParams.get("action")).toBe("sanctions.imposed");
});

it("keeps paging forward past the page history, and names the way back once pages were dropped", () => {
  const walked = Array.from({ length: 50 }, (_, index) => `page-${index + 2}`);
  let search = auditSearchAtPage({ actor: "actor-organizer" }, [...walked, "page-52"]);
  expect(search.actor).toBe("actor-organizer");
  expect(search.pages).toHaveLength(50);
  expect(search.pages?.at(-1)).toBe("page-52");
  expect(search.trimmed).toBe(true);
  // A shared link with the longer walk reads the same way.
  expect(
    auditSearchSchema.parse({ actor: "actor-organizer", pages: [...walked, "page-52"] }),
  ).toEqual(search);

  // «Anterior» walks the kept pages in order; only at the oldest one does it skip to page one.
  while ((search.pages?.length ?? 0) > 1) {
    expect(auditPreviousSkipsPages(search)).toBe(false);
    search = auditSearchAtPage(search, search.pages!.slice(0, -1));
  }
  expect(search.pages).toEqual(["page-3"]);
  expect(auditPreviousSkipsPages(search)).toBe(true);
  search = auditSearchAtPage(search, []);
  expect(search.pages).toBeUndefined();
  expect(search.trimmed).toBeUndefined();
});

it("labels «Anterior» as the first page when earlier pages were dropped from the link", async () => {
  const user = userEvent.setup();
  const { calls, router } = serveAudit({
    initialEntry: "/orgs/org-1/settings/audit?pages=%5B%22page-2%22%5D&trimmed=true",
  });
  await screen.findByRole("region", { name: "Historial de auditoría" });
  expect(screen.queryByRole("button", { name: "Anterior" })).toBeNull();

  await user.click(screen.getByRole("button", { name: "Ir a la primera página" }));

  await waitFor(() => expect(calls.at(-1)?.searchParams.has("cursor")).toBe(false));
  expect(router.state.location.search).toEqual({});
  expect(screen.getByRole("button", { name: "Anterior" })).toBeDisabled();
});

it("keeps unknown competitions separate and expands the destination scope on sheet navigation", async () => {
  const user = userEvent.setup();
  show({
    kind: "ready",
    data: {
      entries: [
        entry,
        { ...entry, id: "other", competitionId: "hidden", action: "sanctions.revoked" },
        { ...entry, id: "org", competitionId: null, action: "authorization.grant.created" },
      ],
      nextCursor: null,
    },
  });
  await user.click(screen.getByRole("button", { name: "Por ámbito" }));
  const competitions = screen.getAllByRole("button", { name: /Nombre no disponible/ });
  expect(competitions).toHaveLength(2);
  await user.click(competitions[0]!);
  expect(screen.queryByRole("button", { name: "Ver detalle de Sanción impuesta" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Ver detalle de Permiso concedido" }));
  const sheet = within(await screen.findByRole("dialog"));
  await user.click(sheet.getByRole("button", { name: "Siguiente" }));
  expect(sheet.getByText("Evento 2 de 3")).toBeTruthy();
  await user.keyboard("{Escape}");
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Ver detalle de Sanción impuesta" })).toHaveFocus(),
  );
});

it("keeps the scope view in the URL across pages and removes it without losing filters or cursor", async () => {
  const user = userEvent.setup();
  const { router, calls } = serveAudit({
    initialEntry: "/orgs/org-1/settings/audit?view=scope&actor=actor-organizer",
  });
  await screen.findByRole("region", { name: "Historial de auditoría" });
  expect(screen.getByRole("button", { name: "Por ámbito" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await user.click(screen.getByRole("button", { name: "Siguiente" }));
  await waitFor(() =>
    expect(router.state.location.search).toMatchObject({
      view: "scope",
      actor: "actor-organizer",
      pages: ["page-2"],
    }),
  );
  await user.click(screen.getByRole("button", { name: "Cronología" }));
  await waitFor(() =>
    expect(router.state.location.search).toEqual({ actor: "actor-organizer", pages: ["page-2"] }),
  );
  expect(calls.every((url) => !url.searchParams.has("view"))).toBe(true);
});
