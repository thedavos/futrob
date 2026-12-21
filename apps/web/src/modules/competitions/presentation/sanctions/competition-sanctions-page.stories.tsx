import type { Meta, StoryObj } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import * as stylex from "@stylexjs/stylex";
import type { CompetitionSanctionDto } from "@futrob/api-contracts";
import { applyProps } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { LiveStatusRegion } from "@/shared/presentation/live-status-region.tsx";
import { withStubRouter } from "@/shared/presentation/stub-router.tsx";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  CompetitionSanctionsPageView,
  type CompetitionSanctionsState,
  type SanctionCommands,
} from "./competition-sanctions-page.tsx";
import { TeamSanctionsSectionView, type TeamSanctionsState } from "./team-sanctions-section.tsx";

const styles = stylex.create({
  frame: {
    minHeight: "100svh",
    backgroundColor: colors.background,
    paddingInline: { default: "1rem", [media.lg]: "2.5rem" },
    paddingBlock: "1.5rem",
  },
  narrow: {
    width: 360,
    paddingInline: "1rem",
  },
});

const audit = { imposedByActorId: "actor-organizer", requestId: "req-1" } as const;

const sanctions: readonly CompetitionSanctionDto[] = [
  {
    id: "sanction-1",
    competitionId: "competition-1",
    targetType: "team",
    teamId: "team-1",
    teamName: "Cuervos FC",
    playerProfileId: null,
    playerName: null,
    type: "points_deduction",
    pointsDeducted: 3,
    suspensionMatches: null,
    encounterId: null,
    reason: "Alineación indebida en la jornada 2.",
    imposedAt: "2026-10-14T18:00:00.000Z",
    revocation: null,
    ...audit,
  },
  {
    id: "sanction-2",
    competitionId: "competition-1",
    targetType: "player",
    teamId: "team-1",
    teamName: "Cuervos FC",
    playerProfileId: "player-1",
    playerName: "Diego Ramírez",
    type: "match_suspension",
    pointsDeducted: null,
    suspensionMatches: 2,
    encounterId: null,
    reason: "Conducta antideportiva reiterada en el chat del partido.",
    imposedAt: "2026-10-12T20:30:00.000Z",
    revocation: null,
    ...audit,
  },
  {
    id: "sanction-4",
    competitionId: "competition-1",
    targetType: "team",
    teamId: "team-2",
    teamName: "Club Atlético Halcones del Pacífico",
    playerProfileId: null,
    playerName: null,
    type: "administrative_defeat",
    pointsDeducted: null,
    suspensionMatches: null,
    encounterId: "encounter-1",
    reason: "El equipo no se presentó a la hora acordada.",
    imposedAt: "2026-10-11T18:00:00.000Z",
    revocation: null,
    ...audit,
  },
  {
    id: "sanction-3",
    competitionId: "competition-1",
    targetType: "team",
    teamId: "team-3",
    teamName: null,
    playerProfileId: null,
    playerName: null,
    type: "warning",
    pointsDeducted: null,
    suspensionMatches: null,
    encounterId: null,
    reason: "Llegó tarde al lobby.",
    imposedAt: "2026-10-10T01:00:00.000Z",
    revocation: {
      actorId: "actor-organizer",
      revokedAt: "2026-10-11T15:00:00.000Z",
      reason: "El retraso fue del servidor.",
      requestId: "req-2",
    },
    ...audit,
  },
  {
    id: "sanction-5",
    competitionId: "competition-1",
    targetType: "team",
    teamId: "team-1",
    teamName: "Cuervos FC",
    playerProfileId: null,
    playerName: null,
    type: "warning",
    pointsDeducted: null,
    suspensionMatches: null,
    encounterId: null,
    reason: "El equipo no confirmó su asistencia.",
    imposedAt: "2026-10-09T01:00:00.000Z",
    revocation: {
      actorId: "actor-organizer",
      revokedAt: "2026-10-10T15:00:00.000Z",
      reason: "El capitán presentó el comprobante de confirmación.",
      requestId: "req-2",
    },
    ...audit,
  },
];

type Scenario =
  | "ready"
  | "readOnly"
  | "empty"
  | "loading"
  | "forbidden"
  | "notFound"
  | "notFoundPersonal"
  | "error";

const STATES: Record<Scenario, CompetitionSanctionsState> = {
  ready: { kind: "ready", data: { sanctions: [...sanctions] } },
  readOnly: { kind: "ready", data: { sanctions: [...sanctions] } },
  empty: { kind: "ready", data: { sanctions: [] } },
  loading: { kind: "loading" },
  forbidden: { kind: "forbidden" },
  notFound: { kind: "not_found", canOpenOrganization: true },
  notFoundPersonal: { kind: "not_found", canOpenOrganization: false },
  error: { kind: "error", retry: () => undefined },
};

const commands: SanctionCommands = {
  impose: async () => undefined,
  revoke: async () => undefined,
};

type StoryArgs = {
  readonly scenario: Scenario;
  readonly locale: Locale;
  readonly narrow?: boolean;
};

function Frame({
  children,
  locale,
  narrow,
}: {
  readonly children: ReactNode;
  readonly locale: Locale;
  readonly narrow: boolean;
}) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { enabled: false } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <I18nProvider initialLocale={locale} persistLocale={async () => undefined}>
        <LiveStatusRegion />
        <div {...applyProps(undefined, undefined, styles.frame, narrow && styles.narrow)}>
          {children}
        </div>
      </I18nProvider>
    </QueryClientProvider>
  );
}

const meta = {
  title: "Product/Competition/Sanctions",
  parameters: { layout: "fullscreen" },
  decorators: [withStubRouter],
  args: { scenario: "ready", locale: "es" },
  argTypes: {
    scenario: {
      control: "select",
      options: [
        "ready",
        "readOnly",
        "empty",
        "loading",
        "forbidden",
        "notFound",
        "notFoundPersonal",
        "error",
      ] satisfies Scenario[],
    },
    locale: { control: "inline-radio", options: ["es", "en"] },
  },
  render: ({ locale, narrow = false, scenario }) => (
    <Frame key={`${scenario}-${locale}`} locale={locale} narrow={narrow}>
      <CompetitionSanctionsPageView
        commands={scenario === "readOnly" ? null : commands}
        competitionId="competition-1"
        organizationId="org-1"
        state={STATES[scenario]}
      />
    </Frame>
  ),
} satisfies Meta<StoryArgs>;

export default meta;
type Story = StoryObj<StoryArgs>;

export const Playground: Story = {};

export const Ready: Story = {
  name: "Con sanciones",
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const groups = await canvas.findByRole("region", { name: "Sanciones de la competición" });
    await expect(within(groups).getByText("−3 puntos")).toBeVisible();
    await expect(within(groups).getByText("Diego Ramírez")).toBeVisible();
    await userEvent.click(canvas.getByRole("tab", { name: /Revocadas/ }));
    await userEvent.click(await canvas.findByRole("button", { name: /Advertencia/ }));
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole("dialog"));
    await waitFor(() => expect(dialog.getByText("El retraso fue del servidor.")).toBeVisible());
    await expect(dialog.queryByRole("button", { name: "Revocar" })).toBeNull();
    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(within(canvasElement.ownerDocument.body).queryByRole("dialog")).toBeNull(),
    );
    await expect(canvas.getByRole("button", { name: "Sancionar" })).toBeVisible();
  },
};

export const ReadyEnglishNarrow: Story = {
  name: "Con sanciones · EN 360",
  args: { locale: "en", narrow: true },
  parameters: { a11y: { test: "error" } },
};

export const ReadOnly: Story = {
  name: "Solo lectura",
  args: { scenario: "readOnly" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole("region", { name: "Sanciones de la competición" });
    await expect(canvas.queryByRole("button", { name: "Sancionar" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: /Descuento de puntos/ }));
    const detail = within(await within(canvasElement.ownerDocument.body).findByRole("dialog"));
    await expect(detail.queryByRole("button", { name: "Revocar" })).toBeNull();
  },
};

export const Empty: Story = { name: "Sin sanciones", args: { scenario: "empty" } };

export const Loading: Story = {
  name: "Cargando",
  args: { scenario: "loading" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const status = await canvas.findByRole("status", { name: "Cargando sanciones" });
    await expect(status).toHaveTextContent("Cargando sanciones");
    await expect(status.closest("[aria-busy='true']")).toBeNull();
    await expect(canvas.queryByRole("searchbox")).toBeNull();
    await expect(canvas.queryByText("Sin sanciones")).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Sancionar" })).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Revocar" })).toBeNull();
    const busy = canvasElement.querySelector("[aria-busy='true']");
    await expect(busy).not.toBeNull();
  },
};

export const LoadingNarrow: Story = {
  name: "Cargando · 360",
  args: { scenario: "loading", narrow: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const status = await canvas.findByRole("status", { name: "Cargando sanciones" });
    await expect(status.closest("[aria-busy='true']")).toBeNull();
    await expect(canvas.queryByRole("searchbox")).toBeNull();
  },
};

export const Forbidden: Story = {
  name: "Sin permiso · 403",
  args: { scenario: "forbidden" },
  play: async ({ canvasElement }) => {
    const exit = within(canvasElement).getByRole("link", { name: "Volver a la competición" });
    await expect(exit).toHaveAttribute("href", "/orgs/org-1/competitions/competition-1");
  },
};

export const NotFound: Story = {
  name: "Competición no encontrada · 404",
  args: { scenario: "notFound" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Competición no encontrada")).toBeVisible();
    const personal = canvas.getByRole("link", { name: "Volver al espacio personal" });
    await expect(personal).toHaveAttribute("href", "/player");
    const exit = canvas.getByRole("link", { name: "Volver a la organización" });
    await expect(exit).toHaveAttribute("href", "/orgs/org-1");
  },
};

export const NotFoundPersonal: Story = {
  name: "Competición no encontrada sin acceso al inicio de la organización · 404",
  args: { scenario: "notFoundPersonal" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("link", { name: "Volver a la organización" })).toBeNull();
    const exit = canvas.getByRole("link", { name: "Volver al espacio personal" });
    await expect(exit).toHaveAttribute("href", "/player");
  },
};

export const LoadError: Story = { name: "Error", args: { scenario: "error" } };

const TEAM_STATES: Record<
  "ready" | "empty" | "forbidden" | "loading" | "error",
  TeamSanctionsState
> = {
  ready: {
    kind: "ready",
    data: { sanctions: sanctions.filter((sanction) => sanction.teamId === "team-1") },
  },
  empty: { kind: "ready", data: { sanctions: [] } },
  forbidden: { kind: "forbidden" },
  loading: { kind: "loading" },
  error: { kind: "error", retry: () => undefined },
};

export const TeamView: Story = {
  name: "Mi equipo · sanciones",
  render: ({ locale }) => (
    <Frame locale={locale} narrow={false}>
      <TeamSanctionsSectionView state={TEAM_STATES.ready} />
    </Frame>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = await canvas.findByRole("table", { name: "Sanciones del equipo" });
    await expect(within(table).queryByRole("button")).toBeNull();
  },
};

export const TeamViewEmpty: Story = {
  name: "Mi equipo · sin sanciones",
  render: ({ locale }) => (
    <Frame locale={locale} narrow={false}>
      <TeamSanctionsSectionView state={TEAM_STATES.empty} />
    </Frame>
  ),
};

export const TeamViewLoading: Story = {
  name: "Mi equipo · cargando",
  render: ({ locale }) => (
    <Frame locale={locale} narrow={false}>
      <TeamSanctionsSectionView state={TEAM_STATES.loading} />
    </Frame>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const status = await canvas.findByRole("status", {
      name: "Cargando las sanciones del equipo",
    });
    await expect(status).toHaveTextContent("Cargando las sanciones del equipo");
    await expect(status.closest("[aria-busy='true']")).toBeNull();
    await expect(canvasElement.querySelector("[aria-busy='true']")).not.toBeNull();
    await expect(canvas.findByRole("columnheader", { name: "Sanción" })).resolves.toBeVisible();
    await expect(canvas.queryByRole("columnheader", { name: "Acciones" })).toBeNull();
    const table = canvasElement.querySelector("[data-slot='table-container']");
    await expect(table).toHaveAttribute("tabindex", "-1");
  },
};

export const TeamViewLoadingNarrow: Story = {
  name: "Mi equipo · cargando · 390",
  globals: { viewport: { value: "phone390" } },
  parameters: {
    viewport: {
      options: { phone390: { name: "Phone 390", styles: { width: "390px", height: "800px" } } },
    },
  },
  render: ({ locale }) => (
    <Frame locale={locale} narrow={false}>
      <TeamSanctionsSectionView state={TEAM_STATES.loading} />
    </Frame>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const status = await canvas.findByRole("status", {
      name: "Cargando las sanciones del equipo",
    });
    await expect(status.closest("[aria-busy='true']")).toBeNull();
    await expect(canvasElement.querySelector("[aria-busy='true']")).not.toBeNull();
    const tableContainer = canvasElement.querySelector<HTMLElement>(
      "[data-slot='table-container']",
    );
    await expect(tableContainer).not.toBeNull();
    await expect(tableContainer!.scrollWidth).toBeGreaterThan(tableContainer!.clientWidth);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

export const TeamViewError: Story = {
  name: "Mi equipo · error",
  render: ({ locale }) => (
    <Frame locale={locale} narrow={false}>
      <TeamSanctionsSectionView state={TEAM_STATES.error} />
    </Frame>
  ),
};

export const TeamViewForbidden: Story = {
  name: "Mi equipo · sin permiso",
  render: ({ locale }) => (
    <Frame locale={locale} narrow={false}>
      <TeamSanctionsSectionView state={TEAM_STATES.forbidden} />
    </Frame>
  ),
};
