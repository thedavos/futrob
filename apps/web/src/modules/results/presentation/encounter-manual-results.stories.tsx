import { useMemo, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";
import * as stylex from "@stylexjs/stylex";
import type { ManualCandidateDto, OfficialSelectionViewDto } from "@futrob/api-contracts";
import { applyProps } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import {
  ShellActionBarHost,
  ShellActionBarProvider,
} from "@/shared/presentation/shell/shell-action-bar.tsx";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { DisputeReviewState } from "./dispute-review-section.tsx";
import { encounterView } from "./encounter-page.fixtures.ts";
import { EncounterPageView } from "./encounter-page.tsx";
import type { ManualRead } from "./manual-results-model.ts";
import type { ManualResultsState } from "./manual-results-queries.ts";
import {
  awayCapture,
  homeCaptures,
  manualCandidate,
  manualList,
  withManualReferences,
} from "./manual-results.fixtures.ts";
import {
  alternativeSelection,
  approvedSelection,
  noSelection,
  pendingSelection,
  reviewCase,
} from "./official-selection.fixtures.ts";
import type { TeamSelectionState, TeamSide } from "./team-selection-section.tsx";

const styles = stylex.create({
  frame: {
    minHeight: "100svh",
    backgroundColor: colors.background,
    paddingInline: { default: "1rem", [media.lg]: "2.5rem" },
    paddingBlock: "1.5rem",
  },
  actionBar: { position: "sticky", bottom: 0 },
  narrow: { width: 360, paddingInline: "1rem" },
});

const SCENARIOS = [
  "captainEntry",
  "scoreOnly",
  "singleMatch",
  "early",
  "refused",
  "rival",
  "alternative",
  "approved",
  "organizationEntry",
  "dispute",
  "reader",
  "loading",
  "error",
] as const;
type Scenario = (typeof SCENARIOS)[number];

type StoryArgs = {
  readonly scenario: Scenario;
  readonly locale: Locale;
  readonly narrow?: boolean;
};

const noop = () => undefined;
const ANSWERS = ["confirm", "reject", "propose_alternative", "open_dispute"] as const;
/** Far enough ahead that entry stays closed whenever the story is opened. */
const FUTURE = "2099-09-17T01:30:00.000Z";

type Fixture = {
  readonly list: ReturnType<typeof manualList>;
  readonly team?: { readonly side: TeamSide; readonly selection: OfficialSelectionViewDto };
  readonly operator?: OfficialSelectionViewDto;
};

function fixtureFor(scenario: Scenario): Fixture {
  const captured = manualList({ candidates: [...homeCaptures] });
  const captain = { side: "home", selection: noSelection() } as const;
  switch (scenario) {
    case "captainEntry":
    case "refused":
      return { list: manualList(), team: captain };
    case "scoreOnly":
      return { list: manualList({ playerStatsEnabled: false }), team: captain };
    case "singleMatch":
      return { list: manualList({ slots: manualList().slots.slice(0, 1) }), team: captain };
    case "early":
      return {
        list: manualList({
          slots: manualList().slots.map((slot) => ({ ...slot, scheduledStartAt: FUTURE })),
        }),
        team: captain,
      };
    case "rival":
      return {
        list: captured,
        team: { side: "away", selection: withManualReferences(pendingSelection([...ANSWERS])) },
      };
    case "alternative":
      return {
        list: manualList({ candidates: [awayCapture, ...homeCaptures] }),
        team: { side: "away", selection: withManualReferences(alternativeSelection()) },
      };
    case "approved":
      return {
        list: captured,
        team: { side: "away", selection: withManualReferences(approvedSelection()) },
      };
    case "organizationEntry":
      return { list: manualList(), operator: noSelection(["record_administrative_result"]) };
    case "dispute":
      return {
        list: manualList({ candidates: [awayCapture, ...homeCaptures] }),
        operator: withManualReferences(reviewCase()),
      };
    case "reader":
    case "loading":
    case "error":
      return { list: captured };
    default: {
      const exhaustive: never = scenario;
      return exhaustive;
    }
  }
}

const settle = <T,>(answer: T) =>
  new Promise<T>((resolve) => setTimeout(() => resolve(answer), 400));

/** Keeps what the form saves, so the proposal step finds it as it would after a refetch. */
function useStoryManualResults(scenario: Scenario): ManualResultsState {
  const { list } = fixtureFor(scenario);
  const [captured, setCaptured] = useState<readonly ManualCandidateDto[]>([]);
  const read = ((): ManualRead => {
    if (scenario === "loading") return { kind: "loading" };
    if (scenario === "error") return { kind: "error", retry: noop };
    if (scenario === "reader") return { kind: "forbidden" };
    return {
      kind: "ready",
      data: { ...list, candidates: [...captured, ...list.candidates] },
      updatedAt: Date.parse("2026-09-17T03:00:00.000Z"),
      refreshing: false,
      refreshFailed: false,
      refresh: noop,
    };
  })();
  return {
    read,
    capture: async ({ actingTeamId, slots }) => {
      if (scenario === "refused") {
        return settle({ ok: false, code: "game_data.manual_capture_slot_not_started" } as const);
      }
      const candidates = slots.map(({ awayGoals, homeGoals, officialSlot, players }) =>
        manualCandidate(
          `typed-${captured.length}-${officialSlot}`,
          officialSlot,
          [homeGoals, awayGoals],
          {
            capturedByTeamId: actingTeamId ?? null,
            players: players ?? [],
          },
        ),
      );
      await settle(null);
      setCaptured((current) => [...candidates, ...current]);
      return { ok: true, candidates };
    },
  };
}

function ScenarioPage({ scenario }: { readonly scenario: Scenario }) {
  const manualResults = useStoryManualResults(scenario);
  const { list, operator, team } = fixtureFor(scenario);
  const ready = (view: OfficialSelectionViewDto) =>
    ({
      kind: "ready",
      view,
      refreshing: false,
      refreshFailed: false,
      refresh: noop,
      submit: () => settle({ ok: true } as const),
    }) as const;
  const teamSelection: TeamSelectionState | undefined = team && {
    kind: "visible",
    acting: { side: team.side, sides: [team.side], choose: noop },
    read: ready(team.selection),
  };
  const disputeReview: DisputeReviewState | undefined = operator && {
    kind: "visible",
    read: ready(operator),
    voidResult: () => settle(undefined),
  };
  const single = list.slots.length === 1;
  return (
    <EncounterPageView
      candidates={{ kind: "loading" }}
      competitionId="competition-1"
      disputeReview={disputeReview}
      encounter={{
        kind: "ready",
        view: encounterView({
          home: { teamId: "team-home", name: "Cuervos FC", externalClub: null },
          away: { teamId: "team-away", name: "Maderas FC", externalClub: null },
          ...(single && {
            officialMatchCount: 1,
            resolutionMode: "independent_matches" as const,
            officialMatches: [...list.slots],
          }),
        }),
      }}
      manualResults={manualResults}
      organizationId="org-1"
      teamSelection={teamSelection}
    />
  );
}

const BASE = "/orgs/$orgId/competitions/$competitionId/encounters";

function ManualStory({ locale, narrow = false, scenario }: StoryArgs) {
  const router = useMemo(() => {
    const rootRoute = createRootRoute({ component: Outlet });
    return createRouter({
      routeTree: rootRoute.addChildren([
        createRoute({
          getParentRoute: () => rootRoute,
          path: `${BASE}/$encounterId`,
          component: () => <ScenarioPage scenario={scenario} />,
        }),
        createRoute({
          getParentRoute: () => rootRoute,
          path: BASE,
          component: () => <p>Enfrentamientos</p>,
        }),
      ]),
      history: createMemoryHistory({
        initialEntries: ["/orgs/org-1/competitions/competition-1/encounters/encounter-1"],
      }),
    });
  }, [scenario]);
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

const meta = {
  title: "Product/Competition/Encounter manual results",
  parameters: { layout: "fullscreen", a11y: { test: "error" } },
  args: { scenario: "captainEntry", locale: "es" },
  argTypes: {
    scenario: { control: "select", options: SCENARIOS },
    locale: { control: "inline-radio", options: ["es", "en"] },
  },
  render: (args) => <ManualStory key={`${args.scenario}-${args.locale}`} {...args} />,
} satisfies Meta<StoryArgs>;

export default meta;
type Story = StoryObj<StoryArgs>;

async function typeScores(canvasElement: HTMLElement, scores: readonly [string, string][]) {
  const canvas = within(canvasElement);
  for (const [index, goals] of scores.entries()) {
    const match = within(
      await canvas.findByRole("group", { name: new RegExp(`^Partido ${index + 1}`) }),
    );
    await userEvent.type(match.getByLabelText("Goles de Cuervos FC"), goals[0]);
    await userEvent.type(match.getByLabelText("Goles de Maderas FC"), goals[1]);
  }
}

export const Playground: Story = {};

export const CaptainEntry: Story = {
  name: "Capitán: cargar y proponer",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await typeScores(canvasElement, [
      ["2", "1"],
      ["0", "0"],
    ]);
    await userEvent.click(canvas.getAllByRole("button", { name: /Cuervos FC · 0 jugadores/ })[0]!);
    await userEvent.click(canvas.getByRole("checkbox", { name: "Ana10" }));
    await userEvent.type(canvas.getByRole("spinbutton", { name: "Goles" }), "2");
    await userEvent.click(canvas.getByRole("button", { name: "Guardar y revisar propuesta" }));
    const dialog = within(
      await screen.findByRole("dialog", { name: "Proponer el marcador al rival" }),
    );
    await waitFor(() => expect(dialog.getByText("Ana10: 2 goles")).toBeVisible());
  },
};

export const CaptainEntryEnglishNarrow: Story = {
  name: "Capitán · EN 360",
  args: { locale: "en", narrow: true },
};

export const ScoreOnly: Story = {
  name: "Sin estadísticas de jugadores",
  args: { scenario: "scoreOnly" },
};

export const SingleMatch: Story = { name: "Un partido", args: { scenario: "singleMatch" } };

export const InvalidScore: Story = {
  name: "Marcador incompleto",
  args: { scenario: "scoreOnly" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await typeScores(canvasElement, [["1", "0"]]);
    await userEvent.click(canvas.getByRole("button", { name: "Guardar y revisar propuesta" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(/de 0 a 99/);
  },
};

export const Early: Story = {
  name: "Antes del partido",
  args: { scenario: "early" },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText("Aún no puedes cargar el resultado"),
    ).toBeVisible();
  },
};

export const Refused: Story = {
  name: "Rechazado por horario",
  args: { scenario: "refused" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await typeScores(canvasElement, [
      ["1", "0"],
      ["0", "0"],
    ]);
    await userEvent.click(canvas.getByRole("button", { name: "Guardar y revisar propuesta" }));
    await expect(await canvas.findByText(/cuando haya llegado la hora de inicio/)).toBeVisible();
  },
};

export const Rival: Story = {
  name: "Rival: confirmar",
  args: { scenario: "rival" },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      await within(canvasElement).findByRole("button", { name: "Confirmar propuesta" }),
    );
    const dialog = within(await screen.findByRole("dialog"));
    await waitFor(() => expect(dialog.getByText("Ana10: 2 goles · 1 amarilla")).toBeVisible());
  },
};

export const RivalEnglishNarrow: Story = {
  name: "Rival · EN 360",
  args: { scenario: "rival", locale: "en", narrow: true },
};

export const RivalAlternative: Story = {
  name: "Rival: cargar otro marcador",
  args: { scenario: "rival" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "Cargar otro marcador" }));
    const form = await canvas.findByRole("form", { name: "Cargar otro marcador" });
    await waitFor(() => expect(form).toBeVisible());
  },
};

export const AlternativeSent: Story = {
  name: "Alternativa enviada",
  args: { scenario: "alternative" },
};

export const Approved: Story = { name: "Oficial", args: { scenario: "approved" } };

export const OrganizationEntry: Story = {
  name: "Organización: cargar y aprobar",
  args: { scenario: "organizationEntry" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole("button", { name: "Cargar resultado como organización" }),
    );
    await typeScores(canvasElement, [
      ["1", "0"],
      ["3", "3"],
    ]);
    await userEvent.click(canvas.getByRole("button", { name: "Guardar y aprobar" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Oficializar sin acuerdo de los equipos",
    });
    await waitFor(() => expect(dialog).toBeVisible());
  },
};

export const Dispute: Story = { name: "Organización: disputa", args: { scenario: "dispute" } };

export const Restricted: Story = { name: "Sin acceso", args: { scenario: "reader" } };

export const Loading: Story = { name: "Cargando", args: { scenario: "loading" } };

export const LoadError: Story = { name: "Error", args: { scenario: "error" } };
