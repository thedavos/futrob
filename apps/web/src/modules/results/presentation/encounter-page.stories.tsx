import { useMemo } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { expect, userEvent, waitFor, within } from "storybook/test";
import * as stylex from "@stylexjs/stylex";
import { applyProps } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import {
  ShellActionBarProvider,
  ShellActionBarHost,
} from "@/shared/presentation/shell/shell-action-bar.tsx";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { ScheduleChangesState } from "@/modules/scheduling/presentation/schedule-changes-section.tsx";
import {
  captainCreation,
  noCreation,
  openScheduleChange,
} from "@/modules/scheduling/presentation/schedule-changes.fixtures.ts";
import {
  encounterView,
  reversedWin,
  laterWin,
  m1,
  m2,
  m3,
  m4,
  m5,
  readyCandidates,
} from "./encounter-page.fixtures.ts";
import type { CandidatesState } from "./encounter-candidates.tsx";
import { EncounterPageView, type EncounterState } from "./encounter-page.tsx";
import type { ProviderSyncState } from "./encounter-provider-sync-queries.ts";
import {
  REVIEW_SCENARIOS,
  useStoryDisputeReview,
  type ReviewScenario,
} from "./dispute-review.story-state.ts";
import {
  alternativeReason,
  approvalReason,
  disputeReason,
  rejectionReason,
} from "./official-selection.fixtures.ts";
import {
  SELECTION_SCENARIOS,
  useStoryTeamSelection,
  type SelectionScenario,
} from "./team-selection.story-state.ts";

const styles = stylex.create({
  frame: {
    minHeight: "100svh",
    backgroundColor: colors.background,
    paddingInline: { default: "1rem", [media.lg]: "2.5rem" },
    paddingBlock: "1.5rem",
  },
  actionBar: {
    position: "sticky",
    bottom: 0,
  },
  narrow: {
    width: 360,
    paddingInline: "1rem",
  },
});

type Scenario =
  | "rematches"
  | "aggregate"
  | "independent"
  | "singleMatch"
  | "modeUnknown"
  | "noCandidates"
  | "awayNotConnected"
  | "providerMismatch"
  | "candidatesRestricted"
  | "candidatesError"
  | "refreshFailed"
  | "loading"
  | "loadingFromList"
  | "notFound"
  | "forbidden"
  | "error";

type ScheduleScenario = "empty" | "locked" | "open";

const SYNC_SCENARIOS = [
  "idle",
  "syncing",
  "retrying",
  "cooldown",
  "failed",
  "quotaExhausted",
  "refused",
] as const;
type SyncScenario = (typeof SYNC_SCENARIOS)[number];

type StoryArgs = {
  readonly scenario: Scenario;
  readonly locale: Locale;
  readonly narrow?: boolean;
  /** Team panel of a representative; omitted for spectators. */
  readonly selection?: SelectionScenario;
  /** Organization review panel of a results approver; omitted for everyone else. */
  readonly review?: ReviewScenario;
  /** Rescheduling tab state; omitted when testing isolated selection/review views. */
  readonly schedule?: ScheduleScenario;
  /** «Sincronizar con EA» of an actor who may sync; omitted for everyone else. */
  readonly sync?: SyncScenario;
};

const noop = () => undefined;
const asyncNoop = async () => undefined;

function scheduleStateFor(
  scenario: ScheduleScenario | undefined,
): ScheduleChangesState | undefined {
  if (!scenario) return undefined;
  const commands = {
    create: async () => openScheduleChange(),
    accept: asyncNoop,
    reject: asyncNoop,
    counter: asyncNoop,
    resolve: asyncNoop,
  };
  switch (scenario) {
    case "empty":
      return {
        kind: "ready",
        requests: [],
        creation: captainCreation(),
        refreshing: false,
        refreshFailed: false,
        refresh: noop,
        commands,
      };
    case "locked": {
      const base = captainCreation();
      return {
        kind: "ready",
        requests: [],
        creation: {
          ...base,
          scopes: base.scopes.map((option) => ({ ...option, blockedReason: "result_protected" })),
        },
        refreshing: false,
        refreshFailed: false,
        refresh: noop,
        commands,
      };
    }
    case "open":
      return {
        kind: "ready",
        requests: [openScheduleChange()],
        creation: noCreation,
        refreshing: false,
        refreshFailed: false,
        refresh: noop,
        commands,
      };
    default: {
      const exhaustive: never = scenario;
      return exhaustive;
    }
  }
}
const updatedAt = Date.parse("2026-09-17T03:00:00.000Z");

function syncStateFor(scenario: SyncScenario | undefined): ProviderSyncState | undefined {
  if (!scenario) return undefined;
  const base = { requesting: false, failure: null, organizationId: "org-1", request: noop };
  switch (scenario) {
    case "idle":
      return { ...base, status: { state: "idle" } };
    case "syncing":
      return {
        ...base,
        status: { state: "syncing", lastCompletedAt: null, nextRetryAt: null, lastErrorCode: null },
      };
    case "retrying":
      return {
        ...base,
        status: {
          state: "syncing",
          lastCompletedAt: null,
          nextRetryAt: "2026-09-17T03:02:00.000Z",
          lastErrorCode: "game_data.ea_clubs_http_error",
        },
      };
    case "cooldown":
      return {
        ...base,
        status: {
          state: "succeeded",
          lastCompletedAt: "2026-09-17T03:00:00.000Z",
          cooldownUntil: "2026-09-17T03:05:00.000Z",
        },
      };
    case "failed":
      return {
        ...base,
        status: {
          state: "failed",
          lastCompletedAt: "2026-09-17T03:00:00.000Z",
          lastErrorCode: "game_data.provider_unavailable",
          cooldownUntil: null,
        },
      };
    case "quotaExhausted":
      return {
        ...base,
        status: { state: "idle" },
        failure: { upsell: "game_data.sync_quota_exhausted" },
      };
    case "refused":
      return {
        ...base,
        status: { state: "idle" },
        failure: { code: "game_data.encounter_sync_forbidden" },
      };
    default: {
      const exhaustive: never = scenario;
      return exhaustive;
    }
  }
}

function withSync(candidates: CandidatesState, sync: SyncScenario | undefined): CandidatesState {
  return candidates.kind === "ready" ? { ...candidates, sync: syncStateFor(sync) } : candidates;
}

const candidatesReady = (
  data: Extract<CandidatesState, { kind: "ready" }>["data"],
  refreshFailed = false,
): CandidatesState => ({
  kind: "ready",
  data,
  updatedAt,
  refreshing: false,
  refreshFailed,
  refresh: noop,
});

function stateFor(scenario: Scenario): {
  readonly encounter: EncounterState;
  readonly candidates: CandidatesState;
} {
  const ready = (view = encounterView()): EncounterState => ({ kind: "ready", view });
  const list = candidatesReady(readyCandidates([m1, m3, m2, m4, m5]));
  switch (scenario) {
    case "rematches":
      return {
        encounter: ready(),
        candidates: candidatesReady(readyCandidates([m1, reversedWin, laterWin])),
      };
    case "aggregate":
      return { encounter: ready(), candidates: list };
    case "independent":
      return {
        encounter: ready(encounterView({ resolutionMode: "independent_matches" })),
        candidates: list,
      };
    case "singleMatch":
      return {
        encounter: ready(
          encounterView({
            officialMatchCount: 1,
            resolutionMode: "independent_matches",
            officialMatches: [{ officialSlot: 1, scheduledStartAt: "2026-09-15T01:00:00.000Z" }],
          }),
        ),
        candidates: candidatesReady(readyCandidates([m1, m3])),
      };
    case "modeUnknown":
      return {
        encounter: ready(encounterView({ resolutionMode: null, round: null })),
        candidates: list,
      };
    case "noCandidates":
      return { encounter: ready(), candidates: candidatesReady(readyCandidates([])) };
    case "awayNotConnected":
      return {
        encounter: ready(),
        candidates: candidatesReady({ status: "clubs_not_connected", sides: ["away"] }),
      };
    case "providerMismatch":
      return { encounter: ready(), candidates: candidatesReady({ status: "provider_mismatch" }) };
    case "candidatesRestricted":
      return { encounter: ready(), candidates: { kind: "forbidden" } };
    case "candidatesError":
      return { encounter: ready(), candidates: { kind: "error", retry: noop } };
    case "refreshFailed":
      return { encounter: ready(), candidates: candidatesReady(readyCandidates([m1, m2]), true) };
    case "loadingFromList":
      return {
        encounter: { kind: "loading", header: { home: "Cuervos FC", away: "Maderas FC" } },
        candidates: { kind: "loading" },
      };
    case "loading":
      return { encounter: { kind: "loading" }, candidates: { kind: "loading" } };
    case "notFound":
      return { encounter: { kind: "not_found" }, candidates: { kind: "loading" } };
    case "forbidden":
      return { encounter: { kind: "forbidden" }, candidates: { kind: "loading" } };
    case "error":
      return { encounter: { kind: "error", retry: noop }, candidates: { kind: "loading" } };
    default: {
      const exhaustive: never = scenario;
      return exhaustive;
    }
  }
}

function ScenarioPage({
  review,
  scenario,
  schedule,
  selection,
  sync,
}: {
  readonly review?: ReviewScenario;
  readonly scenario: Scenario;
  readonly schedule?: ScheduleScenario;
  readonly selection?: SelectionScenario;
  readonly sync?: SyncScenario;
}) {
  const { candidates, encounter } = stateFor(scenario);
  return (
    <EncounterPageView
      competitionId="competition-1"
      disputeReview={useStoryDisputeReview(review)}
      organizationId="org-1"
      scheduleChanges={scheduleStateFor(schedule)}
      teamSelection={useStoryTeamSelection(selection)}
      encounter={encounter}
      candidates={withSync(candidates, sync)}
    />
  );
}

function EncounterStory({
  locale,
  narrow = false,
  review,
  scenario,
  schedule,
  selection,
  sync,
}: StoryArgs) {
  const router = useMemo(() => {
    const rootRoute = createRootRoute({ component: Outlet });
    const encounterRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/orgs/$orgId/competitions/$competitionId/encounters/$encounterId",
      component: () => (
        <ScenarioPage
          review={review}
          scenario={scenario}
          schedule={schedule}
          selection={selection}
          sync={sync}
        />
      ),
    });
    const listRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/orgs/$orgId/competitions/$competitionId/encounters",
      component: () => <p>Enfrentamientos</p>,
    });
    return createRouter({
      routeTree: rootRoute.addChildren([encounterRoute, listRoute]),
      history: createMemoryHistory({
        initialEntries: ["/orgs/org-1/competitions/competition-1/encounters/encounter-1"],
      }),
    });
  }, [review, scenario, schedule, selection, sync]);
  return (
    <I18nProvider initialLocale={locale} persistLocale={async () => undefined}>
      <ShellActionBarProvider>
        <div {...applyProps(undefined, undefined, styles.frame, narrow && styles.narrow)}>
          <RouterProvider router={router} />
        </div>
        <div {...applyProps(undefined, undefined, styles.actionBar)}>
          <ShellActionBarHost />
        </div>
      </ShellActionBarProvider>
    </I18nProvider>
  );
}

const scenarios: readonly Scenario[] = [
  "rematches",
  "aggregate",
  "independent",
  "singleMatch",
  "modeUnknown",
  "noCandidates",
  "awayNotConnected",
  "providerMismatch",
  "candidatesRestricted",
  "candidatesError",
  "refreshFailed",
  "loading",
  "loadingFromList",
  "notFound",
  "forbidden",
  "error",
];

const meta = {
  title: "Product/Competition/Encounter",
  parameters: { layout: "fullscreen" },
  args: { scenario: "aggregate", locale: "es" },
  argTypes: {
    scenario: { control: "select", options: scenarios },
    locale: { control: "inline-radio", options: ["es", "en"] },
    selection: { control: "select", options: [undefined, ...SELECTION_SCENARIOS] },
    review: { control: "select", options: [undefined, ...REVIEW_SCENARIOS] },
    schedule: { control: "select", options: [undefined, "empty", "locked", "open"] },
    sync: { control: "select", options: [undefined, ...SYNC_SCENARIOS] },
  },
  render: (args) => (
    <EncounterStory
      key={`${args.scenario}-${args.locale}-${args.selection}-${args.review}-${args.schedule}-${args.sync}`}
      {...args}
    />
  ),
} satisfies Meta<StoryArgs>;

export default meta;
type Story = StoryObj<StoryArgs>;

export const Playground: Story = {};

export const RepeatedScores: Story = {
  name: "Selección: dos victorias 2–1",
  args: { scenario: "rematches", selection: "none", sync: "cooldown", schedule: "empty" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const list = within(await canvas.findByRole("list", { name: "Partidos EA candidatos" }));
    const first = within(list.getByRole("listitem", { name: /m-1$/ }));
    const second = within(list.getByRole("listitem", { name: /ea-4821$/ }));
    await expect(second.getByText(/Maderas EA 1–2 Cuervos EA/)).toBeVisible();
    await userEvent.click(first.getByRole("button", { name: "Usar en partido 1" }));
    await userEvent.click(second.getByRole("button", { name: "Usar en partido 2" }));
    await expect(
      within(canvas.getByRole("group", { name: "Global" })).getByText("3–1"),
    ).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Proponer selección" })).toBeEnabled();
  },
};
export const RepeatedScoresEnglish: Story = {
  args: { scenario: "rematches", selection: "none", locale: "en", sync: "failed" },
};

export const AggregatePreview: Story = {
  name: "Vista previa agregada",
  args: { selection: "none" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("heading", { level: 1, name: "Cuervos FC vs Maderas FC" }),
    ).toBeInTheDocument();
    const rows = within(canvas.getByRole("list", { name: "Partidos EA candidatos" }));
    await userEvent.click(
      within(rows.getAllByRole("listitem")[0]!).getByRole("button", { name: "Usar en partido 1" }),
    );
    await userEvent.click(
      within(rows.getAllByRole("listitem")[2]!).getByRole("button", { name: "Usar en partido 2" }),
    );
    const aggregate = within(canvas.getByRole("group", { name: "Global" }));
    await expect(aggregate.getByText("1–2")).toBeVisible();
    await expect(aggregate.getByText("Gana Maderas FC")).toBeVisible();
  },
};

export const IndependentMatches: Story = { args: { scenario: "independent", selection: "none" } };

export const SingleMatch: Story = { args: { scenario: "singleMatch", selection: "none" } };

export const ResolutionUnknown: Story = { args: { scenario: "modeUnknown", selection: "none" } };

export const NoCandidates: Story = { args: { scenario: "noCandidates", selection: "none" } };

export const AwayClubNotConnected: Story = {
  args: { scenario: "awayNotConnected", sync: "idle" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText("Maderas FC no tiene un club EA conectado."),
    ).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Sincronizar con EA" })).toBeNull();
  },
};

export const SyncAvailable: Story = {
  name: "Sincronizar con EA, sin candidatos",
  args: { scenario: "noCandidates", sync: "idle" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("button", { name: "Sincronizar con EA" })).toBeEnabled();
    await expect(canvas.getByRole("button", { name: "Actualizar candidatos" })).toBeEnabled();
    await expect(canvas.getByText(/Sincronizar usa el cupo/)).toBeVisible();
    const disclosure = canvas.getByText("¿Qué actualiza cada acción?");
    await userEvent.click(disclosure);
    await expect(canvas.getByText(/sin gastar cupo/)).toBeVisible();
    await userEvent.click(disclosure);
    await expect(canvas.getByText(/sin gastar cupo/)).not.toBeVisible();
  },
};

export const SyncInProgress: Story = {
  args: { scenario: "noCandidates", sync: "syncing" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("button", { name: "Sincronizando con EA" }),
    ).toBeDisabled();
    await expect(canvas.getByRole("progressbar", { name: "Sincronizando con EA" })).toBeVisible();
  },
};

export const SyncRetryingAfterEaFailure: Story = {
  args: { scenario: "aggregate", sync: "retrying" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(/Reintento automático a las 22:02/)).toBeVisible();
    await expect(canvas.getByRole("button", { name: "En espera" })).toBeDisabled();
    await expect(canvas.getByRole("list", { name: "Partidos EA candidatos" })).toBeVisible();
  },
};

export const SyncCooldown: Story = {
  args: { scenario: "aggregate", sync: "cooldown" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("button", { name: "Sincronizar desde las 22:05" }),
    ).toBeDisabled();
    await expect(canvas.getByText("Sincronizado con EA a las 22:00")).toBeVisible();
  },
};

export const SyncFailedKeepsCandidates: Story = {
  args: { scenario: "aggregate", sync: "failed" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("button", { name: "Reintentar con EA" })).toBeEnabled();
    await expect(canvas.getByRole("list", { name: "Partidos EA candidatos" })).toBeVisible();
  },
};

export const SyncQuotaExhausted: Story = {
  args: { scenario: "noCandidates", sync: "quotaExhausted" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("link", { name: /plan/i })).toBeVisible();
  },
};

export const SyncRefused: Story = { args: { scenario: "aggregate", sync: "refused" } };

export const SyncEnglish: Story = {
  args: { scenario: "aggregate", sync: "failed", locale: "en" },
};

export const ProviderMismatch: Story = { args: { scenario: "providerMismatch" } };

export const CandidatesRestricted: Story = {
  args: { scenario: "candidatesRestricted", schedule: "open" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("heading", { name: "Estado del partido" })).toBeVisible();
    await expect(canvas.getByRole("button", { name: /Reprogramación/ })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await userEvent.click(canvas.getByRole("button", { name: /Partidos EA/ }));
    await expect(await canvas.findByText(/Solo los equipos del enfrentamiento/)).toBeVisible();
  },
};

export const CandidatesError: Story = { args: { scenario: "candidatesError" } };

export const RefreshFailedWithCachedCandidates: Story = { args: { scenario: "refreshFailed" } };

export const LoadingFromList: Story = {
  args: { scenario: "loadingFromList" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Cuervos FC vs Maderas FC")).toBeVisible();
    await expect(canvas.getByRole("main")).toHaveAttribute("aria-busy", "true");
    await expect(canvas.queryByRole("button")).toBeNull();
    await expect(canvas.queryByRole("list", { name: "Partidos EA candidatos" })).toBeNull();
  },
};

export const Loading: Story = {
  args: { scenario: "loading" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const main = await canvas.findByRole("main");
    await expect(main).toHaveAttribute("aria-busy", "true");
    await expect(
      await canvas.findByRole("heading", { level: 1, name: "Cargando enfrentamiento" }),
    ).toBeInTheDocument();
    const status = canvas.getByRole("status");
    await waitFor(() => expect(status).toHaveTextContent("Cargando enfrentamiento"));
    await expect(status.closest('[aria-busy="true"]')).toBeNull();
    await expect(canvas.getByRole("heading", { name: "Partidos oficiales" })).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "Vista previa" })).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "Partidos EA candidatos" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Enfrentamientos" })).toBeVisible();
    await expect(canvas.queryByRole("heading", { name: "Partido 1" })).toBeNull();
    await expect(canvas.queryByRole("heading", { name: "Partido 2" })).toBeNull();
    await expect(canvas.queryByText("Sin partido EA asignado")).toBeNull();
    await expect(canvas.queryByRole("heading", { name: "Cuervos FC vs Maderas FC" })).toBeNull();
    await expect(canvas.queryByRole("button", { name: /Usar en partido/ })).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Actualizar candidatos" })).toBeNull();
  },
};

export const LoadingNarrow360: Story = {
  name: "Cargando · 360 px",
  args: { scenario: "loading", narrow: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole("heading", { level: 1, name: "Cargando enfrentamiento" });
    const frame = canvasElement.firstElementChild as HTMLElement;
    await expect(frame.scrollWidth).toBeLessThanOrEqual(frame.clientWidth);
  },
};

export const NotFound: Story = { args: { scenario: "notFound" } };

export const Forbidden: Story = { args: { scenario: "forbidden" } };

export const ErrorState: Story = { args: { scenario: "error" } };

export const English: Story = { args: { scenario: "aggregate", locale: "en" } };

export const Narrow360: Story = {
  name: "360 px",
  args: { scenario: "aggregate", narrow: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole("heading", { level: 1, name: "Cuervos FC vs Maderas FC" });
    const frame = canvasElement.firstElementChild as HTMLElement;
    await expect(frame.scrollWidth).toBeLessThanOrEqual(frame.clientWidth);
  },
};

export const SelectionNotProposed: Story = {
  name: "Selección: sin propuesta",
  args: { selection: "none" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const panel = within(await canvas.findByRole("region", { name: "Selección oficial" }));
    await expect(panel.getByText("Aún no hay propuesta")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Proponer selección" })).toBeVisible();
  },
};

export const SelectionPendingAsProposer: Story = {
  name: "Selección: pendiente, como proponente",
  args: { selection: "pendingAsProposer" },
  play: async ({ canvasElement }) => {
    const panel = within(
      await within(canvasElement).findByRole("region", { name: "Selección oficial" }),
    );
    await expect(panel.getByText("Esperando confirmación del rival")).toBeVisible();
    await expect(
      within(canvasElement).queryByRole("button", { name: "Confirmar propuesta" }),
    ).toBeNull();
  },
};

export const SelectionPendingAsRival: Story = {
  name: "Selección: pendiente, como rival",
  args: { selection: "pendingAsRival" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole("region", { name: "Selección oficial" });
    for (const name of [
      "Confirmar propuesta",
      "Rechazar",
      "Proponer alternativa",
      "Abrir disputa",
    ]) {
      await expect(canvas.getByRole("button", { name })).toBeVisible();
    }
  },
};

export const SelectionConflictRecovery: Story = {
  name: "Selección: conflicto de versión",
  args: { selection: "conflict" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole("button", { name: "Rechazar" }));
    const dialog = within(await page.findByRole("dialog", { name: "Rechazar la propuesta" }));
    await userEvent.type(dialog.getByRole("textbox", { name: "Motivo" }), rejectionReason);
    await userEvent.click(dialog.getByRole("button", { name: "Rechazar propuesta" }));
    await expect(await dialog.findByText(/leíste la versión 1 y ahora está en la 2/)).toBeVisible();
    await expect(dialog.getByRole("textbox", { name: "Motivo" })).toHaveValue(rejectionReason);
  },
};

export const SelectionApproved: Story = {
  name: "Selección: aprobada",
  args: { selection: "approved" },
};

export const SelectionDisputed: Story = {
  name: "Selección: en disputa (solo lectura)",
  args: { selection: "disputed" },
  parameters: { a11y: { test: "error" } },
};

export const SelectionAlternativeDisputed: Story = {
  name: "Selección: alternativa distinta, en disputa",
  args: { selection: "alternative" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const panel = within(
      await within(canvasElement).findByRole("region", { name: "Selección oficial" }),
    );
    await expect(panel.getByText("En disputa")).toBeVisible();
    await expect(
      within(panel.getByRole("group", { name: "Disputa" })).getByText(alternativeReason),
    ).toBeVisible();
    await expect(panel.getByRole("listitem", { name: "Propuesta 1 · ronda 1" })).toBeVisible();
    await expect(panel.getByRole("listitem", { name: "Propuesta 2 · ronda 1" })).toBeVisible();
    await expect(
      within(canvasElement).queryByRole("button", { name: "Confirmar propuesta" }),
    ).toBeNull();
  },
};

export const SelectionUnderReviewWithFlags: Story = {
  name: "Selección: revisión con avisos",
  args: { selection: "underReview" },
};

export const SelectionReaderWithoutCommands: Story = {
  name: "Selección: sin acciones",
  args: { selection: "reader" },
};

export const SelectionBothSides: Story = {
  name: "Selección: representa a ambos equipos",
  args: { selection: "bothSides" },
};

export const SelectionForbidden: Story = {
  name: "Selección: sin acceso",
  args: { selection: "forbidden" },
};

export const SelectionLoading: Story = {
  name: "Selección: cargando",
  args: { selection: "loading" },
};

export const SelectionError: Story = {
  name: "Selección: error",
  args: { selection: "error" },
};

export const SelectionEnglish: Story = {
  name: "Selection: pending as rival (EN)",
  args: { selection: "pendingAsRival", locale: "en" },
};

export const SelectionNarrow360: Story = {
  name: "Selección: 360 px",
  args: { selection: "pendingAsRival", narrow: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole("region", { name: "Selección oficial" });
    const frame = canvasElement.firstElementChild as HTMLElement;
    await expect(frame.scrollWidth).toBeLessThanOrEqual(frame.clientWidth);
  },
};

const REVIEW = "Revisión de la organización";

export const ReviewLoading: Story = {
  name: "Revisión: cargando",
  args: { review: "loading" },
};

export const ReviewForbidden: Story = {
  name: "Revisión: sin acceso",
  args: { review: "forbidden" },
  play: async ({ canvasElement }) => {
    const panel = within(await within(canvasElement).findByRole("region", { name: REVIEW }));
    await expect(
      panel.getByText("No puedes revisar disputas de este enfrentamiento."),
    ).toBeVisible();
    await expect(panel.queryByRole("tab")).toBeNull();
  },
};

export const ReviewDisputed: Story = {
  name: "Revisión: en disputa, tomar el caso",
  args: { review: "disputed" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const panel = within(await within(canvasElement).findByRole("region", { name: REVIEW }));
    await expect(panel.getByText("En disputa")).toBeVisible();
    await expect(panel.getByText(disputeReason)).toBeVisible();
    await expect(panel.getByRole("button", { name: "Tomar el caso" })).toBeVisible();
  },
};

export const ReviewOrganizerReview: Story = {
  name: "Revisión: aprobar con avisos o devolver",
  args: { review: "organizerReview" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const panel = within(await within(canvasElement).findByRole("region", { name: REVIEW }));
    await expect(panel.getByRole("button", { name: "Devolver a selección" })).toBeVisible();
    await userEvent.click(panel.getByRole("button", { name: "Aprobar una propuesta" }));
    const dialog = within(await page.findByRole("dialog", { name: "Aprobar una propuesta" }));
    await userEvent.click(
      dialog.getByRole("radio", { name: "Propuesta 2 · ronda 1 · De Maderas FC" }),
    );
    await waitFor(() =>
      expect(dialog.getByText("Hubo desconexión en el partido EA m-3")).toBeVisible(),
    );
    await expect(
      dialog.getByRole("checkbox", {
        name: "Revisé los avisos de integridad y apruebo igualmente",
      }),
    ).toBeVisible();
  },
};

export const ReviewRematch: Story = {
  name: "Revisión: mismo marcador, otro partido EA",
  args: { review: "rematch" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const panel = within(await within(canvasElement).findByRole("region", { name: REVIEW }));
    await userEvent.click(panel.getByRole("button", { name: "Aprobar una propuesta" }));
    const dialog = within(await page.findByRole("dialog", { name: "Aprobar una propuesta" }));
    const first = dialog.getByRole("radio", { name: "Propuesta 1 · ronda 1 · De Cuervos FC" });
    const second = dialog.getByRole("radio", { name: "Propuesta 2 · ronda 1 · De Maderas FC" });
    await waitFor(() => expect(within(first).getByText(/^Partido EA m-2 · jugado/)).toBeVisible());
    await expect(within(second).getByText(/^Partido EA m-5 · jugado/)).toBeVisible();
  },
};

export const ReviewApproved: Story = {
  name: "Revisión: aprobada X/Z, con historial",
  args: { review: "approved" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("heading", { level: 2, name: "Resultado oficial aprobado" }),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("tab", { name: /^Expediente/ }));
    const panel = within(await canvas.findByRole("region", { name: REVIEW }));
    await waitFor(() =>
      expect(panel.getByRole("group", { name: "Partidos aprobados" })).toBeVisible(),
    );
    const event = panel.getByRole("button", { name: /Disputa resuelta con aprobación/ });
    await userEvent.click(event);
    await expect(event).toHaveAttribute("aria-expanded", "true");
    await waitFor(() => expect(panel.getByText("Disputa resuelta con aprobación")).toBeVisible());
  },
};

export const OrganizerApprovedMatchCenter: Story = {
  name: "Organizador: resultado oficial aprobado",
  args: {
    scenario: "aggregate",
    review: "approved",
    selection: "forbidden",
    schedule: "locked",
  },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("heading", { level: 2, name: "Resultado oficial aprobado" }),
    ).toBeVisible();
    await expect(canvas.getByText("Marcador global")).toBeVisible();
    await expect(canvas.queryByRole("radiogroup", { name: "Actúas por" })).toBeNull();
    await userEvent.click(canvas.getByRole("tab", { name: /^Partidos EA/ }));
    await waitFor(() => expect(canvas.getByText("Oficial · Partido 1")).toBeVisible());
    await expect(
      canvas.queryByText("No puedes ver ni operar la selección oficial de este enfrentamiento."),
    ).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Usar en partido 1" })).toBeNull();
    await userEvent.click(canvas.getByRole("tab", { name: /^Horario/ }));
    await waitFor(() =>
      expect(
        canvas.getByText(
          "Hay una selección de resultados protegida; su horario no se puede mover.",
        ),
      ).toBeVisible(),
    );
    await expect(
      canvas.getByRole("button", {
        name: "Solicitar reprogramación",
        description: /Hay una selección de resultados protegida/,
      }),
    ).toBeDisabled();
  },
};

export const ActiveRescheduleBanner: Story = {
  name: "Con solicitud de reprogramación activa",
  args: {
    scenario: "aggregate",
    selection: "pendingAsRival",
    schedule: "open",
  },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText("Hay 1 solicitud de reprogramación activa en este enfrentamiento."),
    ).toBeVisible();
    const scheduleTab = canvas.getByRole("tab", { name: /^Reprogramación/ });
    await userEvent.click(canvas.getByRole("button", { name: "Ver reprogramación" }));
    // The panel shows once the tab switch commits; wait for tab state, banner dismissal, and content.
    await waitFor(() => {
      expect(scheduleTab).toHaveAttribute("aria-selected", "true");
      expect(canvas.queryByRole("button", { name: "Ver reprogramación" })).toBeNull();
      expect(canvas.getByText("Dos titulares viajan el día del partido.")).toBeVisible();
    });
  },
};

export const ReviewReturned: Story = {
  name: "Revisión: devuelta a selección",
  args: { review: "returned" },
};

export const ReviewConflict: Story = {
  name: "Revisión: conflicto de versión",
  args: { review: "conflict" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const panel = within(await within(canvasElement).findByRole("region", { name: REVIEW }));
    await userEvent.click(panel.getByRole("button", { name: "Aprobar una propuesta" }));
    const dialog = within(await page.findByRole("dialog", { name: "Aprobar una propuesta" }));
    await userEvent.click(
      dialog.getByRole("radio", { name: "Propuesta 2 · ronda 1 · De Maderas FC" }),
    );
    await userEvent.type(dialog.getByRole("textbox", { name: "Motivo" }), approvalReason);
    await userEvent.click(dialog.getByRole("button", { name: "Aprobar propuesta" }));
    await expect(await dialog.findByText(/leíste la versión 4 y ahora está en la 5/)).toBeVisible();
    await expect(dialog.getByRole("textbox", { name: "Motivo" })).toHaveValue(approvalReason);
  },
};

export const ReviewServerFailure: Story = {
  name: "Revisión: fallo del servidor y reintento",
  args: { review: "failure" },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const panel = within(await within(canvasElement).findByRole("region", { name: REVIEW }));
    await userEvent.click(panel.getByRole("button", { name: "Devolver a selección" }));
    const dialog = within(
      await page.findByRole("dialog", { name: "Devolver el caso a selección" }),
    );
    await userEvent.type(dialog.getByRole("textbox", { name: "Motivo" }), "Fuera de horario.");
    await userEvent.click(dialog.getByRole("button", { name: "Devolver a selección" }));
    await expect(await dialog.findByRole("button", { name: "Reintentar" })).toBeVisible();
    await expect(dialog.getByRole("textbox", { name: "Motivo" })).toHaveValue("Fuera de horario.");
  },
};

export const ReviewEnglish: Story = {
  name: "Review: organizer review (EN)",
  args: { review: "organizerReview", locale: "en" },
};

export const ReviewNarrow360: Story = {
  name: "Revisión: 360 px",
  args: { review: "organizerReview", narrow: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole("region", { name: REVIEW });
    const frame = canvasElement.firstElementChild as HTMLElement;
    await expect(frame.scrollWidth).toBeLessThanOrEqual(frame.clientWidth);
  },
};
