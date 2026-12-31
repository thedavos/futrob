// @vitest-environment jsdom

import { matchCenterFixtures as fx } from "@futrob/sdk/testing";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { OfficialSelectionViewDto } from "@futrob/api-contracts";
import { I18nProvider, useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  responseAccess,
  encounterView,
  m1,
  m2,
  m3,
  m5,
  readyCandidates,
} from "./encounter-page.fixtures.ts";
import { proposalComparison } from "./encounter-comparison.ts";
import { CommandDialog } from "./selection-command-dialog.tsx";
import { EncounterRoute } from "./encounter-route.tsx";
import {
  approvalReason,
  alternativeReason,
  awayRematch,
  commandResponse,
  disputeCase,
  disputeReason,
  homeProposal,
  m3Disconnected,
  resolvedByApproval,
  returnedToSelection,
  returnReason,
  reviewCase,
  reviewReason,
} from "./official-selection.fixtures.ts";
import { noCreation } from "@/modules/scheduling/presentation/schedule-changes.fixtures.ts";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...props }: { to: string; children?: ReactNode }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

const MATCH_CENTER = "/api/v1/organizations/org-1/encounters/encounter-1/match-center";
const DOSSIER = "/api/v1/organizations/org-1/encounters/encounter-1/official-selection/disputes";

function operatorSection(
  approves: boolean,
  dossier: OfficialSelectionViewDto | Response | "unavailable",
) {
  if (!approves) return { status: "not_applicable" as const };
  if (dossier === "unavailable" || (dossier instanceof Response && !dossier.ok)) {
    return { status: "forbidden" as const };
  }
  return { status: "ready" as const, data: dossier };
}

function matchCenterPayload(input: {
  readonly encounter?: Record<string, unknown>;
  readonly candidates?: unknown;
  readonly approves?: boolean;
  readonly speaksForBothForbidden?: boolean;
  readonly alsoHome?: boolean;
  readonly dossier: OfficialSelectionViewDto | Response | "unavailable";
}) {
  const approves = input.approves ?? true;
  return {
    encounter: input.encounter ?? encounterView(),
    candidates: {
      status: "ready" as const,
      data: input.candidates ?? readyCandidates([m1, m2, m3, m5]),
    },
    scheduleChanges: { status: "ready" as const, data: { requests: [], creation: noCreation } },
    providerSync: null,
    access: {
      homeCanPropose: input.alsoHome || (input.speaksForBothForbidden ?? false),
      awayCanPropose: input.speaksForBothForbidden ?? false,
      canApproveResults: approves,
    },
    teamSelections: input.speaksForBothForbidden
      ? { home: { status: "forbidden" as const }, away: { status: "forbidden" as const } }
      : {
          home: input.alsoHome
            ? operatorSection(true, input.dossier)
            : { status: "not_applicable" as const },
          away: { status: "not_applicable" as const },
        },
    operatorSelection: operatorSection(approves, input.dossier),
  };
}

type Post = { readonly path: string; readonly body: Record<string, unknown> };
type Handler = (post: Post) => Response | Promise<Response>;

let posts: Post[];
let approverAsked: boolean;

/**
 * Stands in for the BFF: composite Match Center read (effective access, Encounter,
 * candidates, operator's dossier) and the review/resolve commands.
 */
function serve(config: {
  readonly alsoHome?: boolean;
  readonly candidates?: ReturnType<typeof readyCandidates>;
  readonly approves: boolean;
  readonly encounter?: ReturnType<typeof encounterView>;
  readonly dossier: { current: OfficialSelectionViewDto | Response };
  readonly commands?: Partial<Record<"/review" | "/resolve", Handler>>;
}) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), "https://web.test");
      if (url.pathname === "/api/v1/authorization/effective-access/batch")
        return fx.accessBatch(init);
      if (url.pathname === "/api/v1/authorization/effective-access") return responseAccess(url);
      const method = init?.method ?? "GET";
      if (url.pathname === MATCH_CENTER && method === "GET") {
        approverAsked = true;
        return Response.json(
          matchCenterPayload({
            encounter: config.encounter,
            alsoHome: config.alsoHome,
            candidates: config.candidates,
            approves: config.approves,
            dossier: config.dossier.current,
          }),
        );
      }
      if (url.pathname.startsWith(`${DOSSIER}/`) && method === "POST") {
        const post = {
          path: url.pathname.slice(DOSSIER.length),
          body: JSON.parse(String(init?.body)) as Record<string, unknown>,
        };
        posts.push(post);
        const handler = config.commands?.[post.path as "/review" | "/resolve"];
        return handler ? handler(post) : failure(404, "api.not_found");
      }
      return failure(404, "api.not_found");
    }),
  );
}

const failure = (status: number, code: string) =>
  Response.json({ code, messageKey: `errors.${code}` }, { status });

function renderEncounter() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, retryDelay: 0 } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <I18nProvider initialLocale="es">
        <EncounterRoute
          competitionId="competition-1"
          encounterId="encounter-1"
          organizationId="org-1"
        />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

const REVIEW = "Revisión de la organización";
const review = () => within(screen.getByRole("region", { name: REVIEW }));
const findReview = async () => within(await screen.findByRole("region", { name: REVIEW }));
const dialog = (name: string) => within(screen.getByRole("dialog", { name }));

const X_Y = "Propuesta 1 · ronda 1";
const X_Z = "Propuesta 2 · ronda 1";
const SLOT_2_OF_X_Y = "Partido 2: Cuervos FC 0–2 Maderas FC";
const SLOT_2_OF_X_Z = "Partido 2: Cuervos FC 3–3 Maderas FC";

async function approveXZ(user: UserEvent, reason: string) {
  await user.click(
    await (await findReview()).findByRole("button", { name: "Aprobar una propuesta" }),
  );
  const approve = dialog("Aprobar una propuesta");
  await user.click(approve.getByRole("radio", { name: `${X_Z} · De Maderas FC` }));
  await user.type(approve.getByRole("textbox", { name: "Motivo" }), reason);
  await user.click(approve.getByRole("button", { name: "Aprobar propuesta" }));
  return approve;
}

beforeEach(() => {
  posts = [];
  approverAsked = false;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Operator dispute review in the Match Center", () => {
  it("does not announce unavailability during submission or dismissal, but explains a lost action", () => {
    function ReturnDialog({ pending, open }: { pending: boolean; open: boolean }) {
      const { t } = useI18n();
      return (
        <CommandDialog
          available={false}
          description="Revisión"
          finalFocus={() => null}
          onClose={() => undefined}
          onSubmit={() => undefined}
          open={open}
          readVersion={5}
          submission={
            pending
              ? {
                  status: "pending",
                  attempt: { intent: {}, expectedVersion: 4, commandKey: "return" },
                }
              : { status: "idle" }
          }
          submitLabel="Devolver"
          t={t}
          title="Devolver"
          unknown={false}
        >
          Motivo
        </CommandDialog>
      );
    }
    const dialogState = (pending: boolean, open: boolean) => (
      <I18nProvider initialLocale="es">
        <ReturnDialog pending={pending} open={open} />
      </I18nProvider>
    );
    const warning = "Esta acción ya no está disponible en el estado actual.";
    const { rerender } = render(dialogState(true, true));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.queryByText(warning)).toBeNull();
    rerender(dialogState(false, true));
    expect(screen.getByText(warning)).toBeTruthy();
    rerender(dialogState(false, false));
    expect(screen.queryByText(warning)).toBeNull();
  });

  it("only pairs two proposals in the same round", () => {
    const view = disputeCase();
    const another = { ...homeProposal, id: "proposal-3", sequence: 3 };
    for (const proposals of [[homeProposal], [...view.proposals, another]]) {
      expect(proposalComparison(encounterView(), { ...view, proposals })).toBeNull();
    }
  });

  it("keeps older rounds outside the comparison", async () => {
    const view = disputeCase();
    const current = {
      ...view,
      selection: { ...view.selection!, round: 2 },
      proposals: [
        { ...homeProposal, id: "prior", reason: "Primera ronda cerrada." },
        ...view.proposals.map((proposal) => ({ ...proposal, round: 2 })),
      ],
    };
    serve({ approves: true, dossier: { current } });
    renderEncounter();
    const panel = await findReview();
    const prior = within(
      await panel.findByRole("list", { name: "Propuestas de rondas anteriores" }),
    );
    expect(prior.getByText("Primera ronda cerrada.")).toBeTruthy();
    expect(
      within(panel.getByRole("group", { name: "Propuestas" })).queryByText(
        "Primera ronda cerrada.",
      ),
    ).toBeNull();
  });

  it("retains the team workspace for an organizer who represents a team", async () => {
    serve({ approves: true, alsoHome: true, dossier: { current: disputeCase() } });
    renderEncounter();
    const panel = await findReview();
    expect(
      await panel.findByRole("heading", { name: "¿Qué registro corresponde al partido 2?" }),
    ).toBeTruthy();
    expect(panel.queryByRole("button", { name: "Contrastar fechas en EA" })).toBeNull();
    await userEvent.setup().click(screen.getByRole("tab", { name: /^Partidos EA/ }));
    expect(screen.getByRole("list", { name: "Partidos EA candidatos" })).toBeTruthy();
  });

  it("shows the offset without a date warning for a kickoff crossing local midnight", async () => {
    const first = { officialSlot: 1 as const, scheduledStartAt: "2026-09-15T04:45:00.000Z" };
    serve({
      approves: true,
      dossier: { current: disputeCase() },
      encounter: encounterView({
        scheduledStartAt: first.scheduledStartAt,
        officialMatches: [first, encounterView().officialMatches[1]!],
      }),
      candidates: readyCandidates([{ ...m1, occurredAt: "2026-09-15T05:10:00.000Z" }]),
    });
    renderEncounter();
    const panel = await findReview();
    await userEvent
      .setup()
      .click(await panel.findByRole("button", { name: "Contrastar fechas en EA" }));
    expect(screen.queryByText(/La fecha de EA difiere/)).toBeNull();
    expect(screen.getByText(/25 min después/, { selector: "summary span" })).toBeTruthy();
  });

  it("shows one proposed aggregate outside the reasons when every EA reference agrees", async () => {
    const view = disputeCase();
    const away = { ...view.proposals[1]!, slots: homeProposal.slots };
    serve({ approves: true, dossier: { current: { ...view, proposals: [homeProposal, away] } } });
    renderEncounter();
    const panel = await findReview();
    const comparison = within(await panel.findByRole("group", { name: "Propuestas" }));
    expect(comparison.getByText("Global propuesto")).toBeTruthy();
    expect(comparison.getAllByRole("button", { name: /Ambos coinciden/ })).toHaveLength(2);
    expect(
      comparison.getByRole("button", { name: "Motivos de los equipos", expanded: false }),
    ).toBeTruthy();
    expect(panel.queryByText("Global oficial")).toBeNull();
  });

  it("identifies both matches when the teams disagree on both records", async () => {
    const view = disputeCase();
    const away = view.proposals[1]!;
    const slots = away.slots.map((slot) =>
      slot.officialSlot === 1
        ? {
            ...slot,
            providerMatchRef: { ...slot.providerMatchRef, externalId: m5.reference.externalId },
          }
        : slot,
    );
    serve({
      approves: true,
      dossier: { current: { ...view, proposals: [homeProposal, { ...away, slots }] } },
    });
    renderEncounter();
    const panel = await findReview();
    const comparison = within(await panel.findByRole("group", { name: "Propuestas" }));
    for (const name of ["Partido 1", "Partido 2"]) {
      const match = within(comparison.getByRole("group", { name }));
      expect(match.getAllByRole("button")).toHaveLength(2);
    }
    expect(comparison.queryByText(/Ambos coinciden/)).toBeNull();
  });

  it("keeps the EA reference and explains a missing candidate without inventing a score", async () => {
    serve({
      approves: true,
      candidates: readyCandidates([m1, m2]),
      dossier: { current: disputeCase() },
    });
    renderEncounter();
    const panel = await findReview();
    const away = within(await panel.findByRole("group", { name: X_Z }));
    expect(away.getByText("Partido 2: ya no figura entre los candidatos")).toBeTruthy();
    expect(away.getByText("Partido EA m-3")).toBeTruthy();
    expect(away.queryByText(SLOT_2_OF_X_Z)).toBeNull();
    expect(
      away.getByRole("button", { name: /Marcador no disponible.*Global propuesto no disponible/ }),
    ).toBeTruthy();
    expect(panel.getByRole("button", { name: "Tomar el caso" })).toBeTruthy();
  });

  it("cross-checks proposals, EA dates and the schedule without making scores official", async () => {
    const user = userEvent.setup();
    serve({ approves: true, dossier: { current: disputeCase() } });
    renderEncounter();
    const panel = await findReview();
    const away = within(await panel.findByRole("group", { name: X_Z }));
    const record = away.getByRole("button", { name: /^Partido 2/ });
    await user.click(record);
    expect(away.getByText(/Horario más cercano · Partido 1/)).toBeTruthy();
    await user.click(record);
    const reasons = await panel.findByRole("button", { name: "Motivos de los equipos" });
    expect(panel.queryByText(alternativeReason)).toBeNull();
    await user.click(reasons);
    expect(panel.getByText(alternativeReason)).toBeTruthy();
    await user.click(reasons);
    await user.click(await panel.findByRole("button", { name: "Contrastar fechas en EA" }));
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: /^Partidos EA/ }));
    expect(screen.getByText("Ambos equipos · Partido 1")).toBeTruthy();
    expect(screen.getByText("Maderas FC · Partido 2")).toBeTruthy();
    expect(
      screen.getAllByText("La fecha de EA difiere de la programada para este partido."),
    ).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Usar en partido 1" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Volver al expediente" }));
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: /^Expediente/ }));
    expect(
      review().getByRole("heading", { name: "¿Qué registro corresponde al partido 2?" }),
    ).toBeTruthy();
    await user.click(screen.getByRole("tab", { name: /^Horario/ }));
    expect(screen.getByText("Horario programado")).toBeTruthy();
    expect(screen.getByText("Sin solicitudes de reprogramación")).toBeTruthy();
    await user.click(screen.getByRole("tab", { name: "Resumen" }));
    expect(screen.getByText("El partido 2 sigue en disputa")).toBeTruthy();
    expect(screen.getAllByText("Sin oficializar")).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Ver expediente" }));
    expect(review().getByRole("button", { name: "Tomar el caso" })).toBeTruthy();
    expect(posts).toEqual([]);
  });

  it.each(["aggregate_score", "independent_matches"] as const)(
    "keeps proposed totals separate from official scores for %s",
    async (resolutionMode) => {
      serve({
        approves: true,
        encounter: encounterView({ resolutionMode }),
        dossier: { current: reviewCase() },
      });
      renderEncounter();
      const panel = await findReview();
      const first = within(await panel.findByRole("group", { name: X_Y }));
      expect(first.getByText(SLOT_2_OF_X_Y)).toBeTruthy();
      const comparison = within(panel.getByRole("group", { name: "Propuestas" }));
      const records = comparison.getAllByRole("button", { name: /^Partido [12]/ });
      expect(records).toEqual([
        comparison.getByRole("button", { name: /^Partido 2\s*Cuervos FC/ }),
        comparison.getByRole("button", { name: /^Partido 2\s*Maderas FC/ }),
        comparison.getByRole("button", { name: /^Partido 1 · Ambos coinciden/ }),
      ]);
      expect(comparison.queryAllByRole("button", { name: /Global propuesto/ })).toHaveLength(
        resolutionMode === "aggregate_score" ? 2 : 0,
      );
      expect(panel.queryByText("Global oficial")).toBeNull();
    },
  );

  it("shows proposals X/Y and X/Z; approving X/Z makes X/Z's slots official, not X/Y's", async () => {
    const user = userEvent.setup();
    const dossier = { current: reviewCase() as OfficialSelectionViewDto | Response };
    serve({
      approves: true,
      dossier,
      commands: {
        "/resolve": () => {
          dossier.current = resolvedByApproval();
          return Response.json(commandResponse(resolvedByApproval()));
        },
      },
    });
    renderEncounter();

    const panel = await findReview();
    expect(await panel.findByText("En revisión de la organización")).toBeTruthy();
    expect(within(panel.getByRole("group", { name: X_Y })).getByText(SLOT_2_OF_X_Y)).toBeTruthy();
    expect(within(panel.getByRole("group", { name: X_Z })).getByText(SLOT_2_OF_X_Z)).toBeTruthy();

    await user.click(panel.getByRole("button", { name: "Aprobar una propuesta" }));
    const approve = dialog("Aprobar una propuesta");
    await user.click(approve.getByRole("button", { name: "Aprobar propuesta" }));
    expect(approve.getByText("Elige la propuesta que vas a aprobar.")).toBeTruthy();
    expect(approve.getByRole("radio", { name: `${X_Y} · De Cuervos FC` })).toBeTruthy();
    await user.click(approve.getByRole("radio", { name: `${X_Z} · De Maderas FC` }));
    expect(approve.queryByText("Elige la propuesta que vas a aprobar.")).toBeNull();
    const summary = within(approve.getByRole("group", { name: "Se aprobará" }));
    expect(summary.getByText(X_Z)).toBeTruthy();
    expect(summary.getByText(SLOT_2_OF_X_Z)).toBeTruthy();
    expect(summary.queryByText(SLOT_2_OF_X_Y)).toBeNull();
    await user.type(approve.getByRole("textbox", { name: "Motivo" }), approvalReason);
    await user.click(approve.getByRole("button", { name: "Aprobar propuesta" }));

    expect(await screen.findByText("Propuesta aprobada. El resultado ya es oficial.")).toBeTruthy();
    expect(posts).toEqual([
      {
        path: "/resolve",
        body: {
          expectedVersion: 4,
          commandKey: expect.any(String),
          reason: approvalReason,
          decision: { type: "approve_proposal", proposalId: "proposal-2" },
        },
      },
    ]);
    const official = within(review().getByRole("group", { name: "Partidos aprobados" }));
    expect(official.getByText(`${X_Z} · por resolución de la organización`)).toBeTruthy();
    expect(official.getByText(SLOT_2_OF_X_Z)).toBeTruthy();
    expect(official.queryByText(SLOT_2_OF_X_Y)).toBeNull();
    expect(review().getByText("Resultado oficial aprobado")).toBeTruthy();
    expect(review().queryByRole("button", { name: "Aprobar una propuesta" })).toBeNull();
    expect(review().queryByRole("button", { name: "Devolver a selección" })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("heading", { name: REVIEW })),
    );
  });

  it("tells apart proposals whose match 2 shares clubs and score by the EA match and its time", async () => {
    const user = userEvent.setup();
    serve({
      approves: true,
      dossier: { current: { ...reviewCase(), proposals: [homeProposal, awayRematch] } },
    });
    renderEncounter();

    const panel = await findReview();
    const M2 = "Partido EA m-2 · jugado mié, 16 sept, 20:40";
    const M5 = "Partido EA m-5 · jugado mié, 16 sept, 21:40";
    for (const [name, reference] of [
      [X_Y, M2],
      [X_Z, M5],
    ] as const) {
      const proposal = within(await panel.findByRole("group", { name }));
      const toggle = proposal.getByRole("button", { name: /^Partido 2/ });
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      await user.click(toggle);
      expect(proposal.getByText(reference)).toBeTruthy();
      await user.click(toggle);
      expect(proposal.queryByText(reference)).toBeNull();
    }

    await user.click(panel.getByRole("button", { name: "Aprobar una propuesta" }));
    const approve = dialog("Aprobar una propuesta");
    const xy = approve.getByRole("radio", { name: `${X_Y} · De Cuervos FC` });
    const xz = approve.getByRole("radio", { name: `${X_Z} · De Maderas FC` });
    expect(within(xy).getByText(M2)).toBeTruthy();
    expect(within(xy).queryByText(M5)).toBeNull();
    expect(within(xz).getByText(M5)).toBeTruthy();
    expect(within(xz).queryByText(M2)).toBeNull();
    expect(xy.textContent).not.toBe(xz.textContent);

    await user.click(xz);
    const summary = within(approve.getByRole("group", { name: "Se aprobará" }));
    expect(summary.getByText(M5)).toBeTruthy();
    expect(summary.queryByText(M2)).toBeNull();
  });

  it("returning needs a reason, then shows selection in progress with it; history keeps the rejection and the resolution", async () => {
    const user = userEvent.setup();
    const dossier = { current: reviewCase() as OfficialSelectionViewDto | Response };
    serve({
      approves: true,
      dossier,
      commands: {
        "/resolve": () => {
          dossier.current = returnedToSelection();
          return Response.json(commandResponse(returnedToSelection()));
        },
      },
    });
    renderEncounter();

    await user.click(
      await (await findReview()).findByRole("button", { name: "Devolver a selección" }),
    );
    const giveBack = dialog("Devolver el caso a selección");
    const closing = within(giveBack.getByRole("group", { name: "Propuestas que se cierran" }));
    expect(closing.getByText(SLOT_2_OF_X_Y)).toBeTruthy();
    expect(closing.getByText(SLOT_2_OF_X_Z)).toBeTruthy();
    await user.click(giveBack.getByRole("button", { name: "Devolver a selección" }));
    expect(giveBack.getByText("Escribe un motivo para continuar.")).toBeTruthy();
    expect(posts).toEqual([]);
    await user.type(giveBack.getByRole("textbox", { name: "Motivo" }), returnReason);
    expect(giveBack.queryByText("Escribe un motivo para continuar.")).toBeNull();
    await user.click(giveBack.getByRole("button", { name: "Devolver a selección" }));

    expect(await screen.findByText("Caso devuelto a selección.")).toBeTruthy();
    expect(posts).toEqual([
      {
        path: "/resolve",
        body: {
          expectedVersion: 4,
          commandKey: expect.any(String),
          reason: returnReason,
          decision: { type: "return_to_selection" },
        },
      },
    ]);
    expect(review().getByText("Selección en curso")).toBeTruthy();
    const decision = within(review().getByRole("group", { name: "Última resolución" }));
    expect(decision.getByText(returnReason)).toBeTruthy();
    expect(review().queryByText("Resultado oficial aprobado")).toBeNull();

    const history = within(review().getByRole("list", { name: "Historial de la selección" }));
    const rejection = within(history.getByText("Propuesta rechazada").closest("li")!);
    expect(rejection.queryByText(disputeReason)).toBeNull();
    await user.click(rejection.getByRole("button"));
    expect(rejection.getByText(disputeReason)).toBeTruthy();
    expect(rejection.getByText(SLOT_2_OF_X_Z)).toBeTruthy();
    expect(rejection.queryByText(SLOT_2_OF_X_Y)).toBeNull();
    await user.click(rejection.getByRole("button"));
    expect(rejection.queryByText(SLOT_2_OF_X_Z)).toBeNull();
    expect(posts).toHaveLength(1);
    const resolution = within(history.getByText("Devuelta a selección").closest("li")!);
    await user.click(resolution.getByRole("button"));
    expect(resolution.getByText(returnReason)).toBeTruthy();
    expect(resolution.getByText(/^Organización/)).toBeTruthy();
  });

  it("shows nothing to an actor without results authority; the approver sees the redacted case and takes it", async () => {
    const dossier = { current: disputeCase() as OfficialSelectionViewDto | Response };
    serve({ approves: false, dossier });
    const outsider = renderEncounter();
    await screen.findByText("Partidos EA candidatos", { selector: "h2" });
    await waitFor(() => expect(approverAsked).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByRole("region", { name: REVIEW })).toBeNull();
    expect(screen.queryByRole("button", { name: "Tomar el caso" })).toBeNull();
    expect(screen.queryByText(disputeReason)).toBeNull();
    outsider.unmount();

    const user = userEvent.setup();
    serve({
      approves: true,
      dossier,
      commands: {
        "/review": () => {
          dossier.current = reviewCase();
          return Response.json(commandResponse(reviewCase()));
        },
      },
    });
    const { container } = renderEncounter();
    const panel = await findReview();
    expect(await panel.findByText("En disputa")).toBeTruthy();
    const dispute = within(panel.getByRole("group", { name: "Disputa" }));
    expect(dispute.getByText(disputeReason)).toBeTruthy();
    expect(dispute.getByText("Abierta por Cuervos FC")).toBeTruthy();
    expect(container.querySelector("b")).toBeNull();

    await user.click(panel.getByRole("button", { name: "Tomar el caso" }));
    const take = dialog("Tomar el caso");
    expect(take.getByText(disputeReason)).toBeTruthy();
    await user.type(take.getByRole("textbox", { name: "Motivo" }), reviewReason);
    await user.click(take.getByRole("button", { name: "Tomar el caso" }));

    expect(
      await screen.findByText("Tomaste el caso. Está en revisión de la organización."),
    ).toBeTruthy();
    expect(posts).toEqual([
      {
        path: "/review",
        body: { expectedVersion: 3, commandKey: expect.any(String), reason: reviewReason },
      },
    ]);
    expect(review().getByRole("button", { name: "Aprobar una propuesta" })).toBeTruthy();
    expect(review().queryByRole("button", { name: "Tomar el caso" })).toBeNull();
  });

  it("brings the review into view once it loads when arriving through the dispute queue link", async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    try {
      serve({ approves: true, dossier: { current: disputeCase() } });
      const direct = renderEncounter();
      await findReview();
      expect(scrollIntoView).not.toHaveBeenCalled();
      direct.unmount();

      window.history.replaceState(null, "", "#encounter-review");
      renderEncounter();
      await findReview();
      const heading = screen.getByRole("heading", { name: REVIEW });
      await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));
      expect(scrollIntoView.mock.contexts[0]).toBe(heading);
      expect(document.activeElement).toBe(heading);
    } finally {
      window.history.replaceState(null, "", window.location.pathname);
      Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    }
  });

  it("collapses to a forbidden state that reveals nothing when the server refuses the dossier", async () => {
    serve({
      approves: true,
      dossier: { current: failure(403, "results.official_selection_forbidden") },
    });
    renderEncounter();

    expect(
      await (await findReview()).findByText("No puedes revisar disputas de este enfrentamiento."),
    ).toBeTruthy();
    expect(review().queryByRole("tab")).toBeNull();
    expect(review().queryByRole("button", { name: "Tomar el caso" })).toBeNull();
    expect(screen.queryByText(disputeReason)).toBeNull();
  });

  it("blocks approving a flagged proposal until acknowledged and sends the acknowledgement only then", async () => {
    const user = userEvent.setup();
    const dossier = {
      current: reviewCase({ integrityFlags: m3Disconnected }) as
        | OfficialSelectionViewDto
        | Response,
    };
    serve({
      approves: true,
      dossier,
      commands: {
        "/resolve": () => {
          dossier.current = resolvedByApproval();
          return Response.json(commandResponse(resolvedByApproval()));
        },
      },
    });
    renderEncounter();

    const approve = await approveXZ(user, approvalReason);
    expect(
      within(
        approve.getByRole("group", { name: "Avisos de integridad de esta propuesta" }),
      ).getByText("Hubo desconexión en el partido EA m-3"),
    ).toBeTruthy();
    expect(
      approve.getByText("Confirma que revisaste los avisos de integridad para aprobar."),
    ).toBeTruthy();
    expect(posts).toEqual([]);

    await user.click(
      approve.getByRole("checkbox", {
        name: "Revisé los avisos de integridad y apruebo igualmente",
      }),
    );
    expect(
      approve.queryByText("Confirma que revisaste los avisos de integridad para aprobar."),
    ).toBeNull();
    await user.click(approve.getByRole("button", { name: "Aprobar propuesta" }));

    expect(await screen.findByText("Propuesta aprobada. El resultado ya es oficial.")).toBeTruthy();
    expect(posts.map((post) => post.body.decision)).toEqual([
      { type: "approve_proposal", proposalId: "proposal-2", acknowledgeIntegrityFlags: true },
    ]);
  });

  it("returns focus to the trigger when a dialog closes with Escape and sends nothing", async () => {
    const user = userEvent.setup();
    serve({ approves: true, dossier: { current: disputeCase() } });
    renderEncounter();

    const trigger = await (await findReview()).findByRole("button", { name: "Tomar el caso" });
    await user.click(trigger);
    expect(screen.getByRole("dialog", { name: "Tomar el caso" })).toBeTruthy();
    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
    expect(posts).toEqual([]);
  });

  it("keeps the choice and reason after a server failure; retrying resends the same key and approves once", async () => {
    const user = userEvent.setup();
    const dossier = { current: reviewCase() as OfficialSelectionViewDto | Response };
    let accepted = 0;
    serve({
      approves: true,
      dossier,
      commands: {
        "/resolve": () => {
          if (posts.length === 1) return failure(503, "api.upstream_unavailable");
          accepted += 1;
          dossier.current = resolvedByApproval();
          return Response.json(commandResponse(resolvedByApproval()));
        },
      },
    });
    renderEncounter();

    const approve = await approveXZ(user, approvalReason);
    expect(
      await approve.findByText(
        "No sabemos si se guardó porque falló la conexión. Reintentar envía la misma solicitud y no la duplica.",
      ),
    ).toBeTruthy();
    expect(
      approve.getByRole("radio", { name: `${X_Z} · De Maderas FC` }).getAttribute("aria-checked"),
    ).toBe("true");
    expect(approve.getByRole<HTMLTextAreaElement>("textbox", { name: "Motivo" }).value).toBe(
      approvalReason,
    );
    expect(review().getByText("En revisión de la organización")).toBeTruthy();
    await user.click(approve.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByText("Propuesta aprobada. El resultado ya es oficial.")).toBeTruthy();
    expect(posts).toHaveLength(2);
    expect(posts[1]?.body).toEqual(posts[0]?.body);
    expect(accepted).toBe(1);
  });

  it("a 409 reloads version 5, keeps the reason and resends nothing; the next submit uses version 5 and a new key", async () => {
    const user = userEvent.setup();
    const dossier = { current: reviewCase() as OfficialSelectionViewDto | Response };
    serve({
      approves: true,
      dossier,
      commands: {
        "/resolve": ({ body }) => {
          if (body.expectedVersion !== 5) {
            dossier.current = reviewCase({ version: 5 });
            return failure(409, "results.selection_version_conflict");
          }
          dossier.current = resolvedByApproval();
          return Response.json(commandResponse(resolvedByApproval()));
        },
      },
    });
    renderEncounter();

    const approve = await approveXZ(user, approvalReason);
    expect(
      await approve.findByText(
        "La selección cambió: leíste la versión 4 y ahora está en la 5. Revisa el estado actual; tu borrador se conserva y no se reenvió nada.",
      ),
    ).toBeTruthy();
    expect(approve.getByRole<HTMLTextAreaElement>("textbox", { name: "Motivo" }).value).toBe(
      approvalReason,
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(posts).toHaveLength(1);

    await user.click(approve.getByRole("button", { name: "Aprobar propuesta" }));

    expect(await screen.findByText("Propuesta aprobada. El resultado ya es oficial.")).toBeTruthy();
    expect(posts.map((post) => post.body.expectedVersion)).toEqual([4, 5]);
    expect(posts[1]?.body.commandKey).not.toBe(posts[0]?.body.commandKey);
  });

  it("opens an approved encounter on Overview, suppresses forbidden team selection noise, and locks candidate draft buttons", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input), "https://web.test");
        if (url.pathname === "/api/v1/authorization/effective-access/batch")
          return fx.accessBatch(init);
        if (url.pathname === "/api/v1/authorization/effective-access") return responseAccess(url);
        if (url.pathname === MATCH_CENTER) {
          return Response.json(
            matchCenterPayload({
              candidates: readyCandidates([m1, m2, m3]),
              speaksForBothForbidden: true,
              dossier: resolvedByApproval(),
            }),
          );
        }
        return failure(404, "api.not_found");
      }),
    );

    renderEncounter();

    expect(
      await screen.findByRole("heading", { level: 2, name: "Resultado oficial aprobado" }),
    ).toBeTruthy();
    expect(screen.queryByRole("radiogroup", { name: "Actúas por" })).toBeNull();
    expect(
      screen.queryByText("No puedes ver ni operar la selección oficial de este enfrentamiento."),
    ).toBeNull();

    await user.click(screen.getByRole("tab", { name: /^Partidos EA/ }));
    expect(screen.queryByRole("radiogroup", { name: "Actúas por" })).toBeNull();
    expect(
      screen.queryByText("No puedes ver ni operar la selección oficial de este enfrentamiento."),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: "Usar en partido 1" })).toBeNull();
    expect(screen.getByText("Oficial · Partido 1")).toBeTruthy();
    expect(screen.getByText("Oficial · Partido 2")).toBeTruthy();
  });

  it("keeps per-slot and aggregate approved scores when a club is re-linked and candidates are unavailable", async () => {
    const user = userEvent.setup();
    const base = encounterView();
    const relinkedApprovedView = encounterView({
      home: {
        ...base.home,
        externalClub: {
          ...base.home.externalClub!,
          externalClubId: "club-cuervos-relinked",
          name: "Cuervos Nuevo EA",
        },
      },
      away: { ...base.away, externalClub: null },
      score: [
        { homeGoals: 1, awayGoals: 0 },
        { homeGoals: 3, awayGoals: 3 },
      ],
      approvedResultId: "result-1",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input), "https://web.test");
        if (url.pathname === "/api/v1/authorization/effective-access/batch")
          return fx.accessBatch(init);
        if (url.pathname === "/api/v1/authorization/effective-access") return responseAccess(url);
        if (url.pathname === MATCH_CENTER) {
          return Response.json(
            matchCenterPayload({
              encounter: relinkedApprovedView,
              candidates: { status: "clubs_not_connected", sides: ["away"] },
              speaksForBothForbidden: true,
              dossier: resolvedByApproval(),
            }),
          );
        }
        return failure(404, "api.not_found");
      }),
    );

    renderEncounter();

    expect(
      await screen.findByRole("heading", { level: 2, name: "Resultado oficial aprobado" }),
    ).toBeTruthy();
    expect(within(screen.getByRole("banner")).getByText("4–3")).toBeTruthy();
    expect(screen.getByText(/^0 reprogramaciones · \d+ eventos en historial$/)).toBeTruthy();
    const overviewTable = within(screen.getByRole("table"));
    expect(overviewTable.getByText("Marcador oficial 1 a 0")).toBeTruthy();
    expect(overviewTable.getByText("Marcador oficial 3 a 3")).toBeTruthy();
    expect(overviewTable.getByText("Marcador oficial 4 a 3")).toBeTruthy();
    expect(await overviewTable.findByText("Partido EA m-1")).toBeTruthy();
    expect(overviewTable.getByText("Partido EA m-3")).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: /^Partidos EA/ }));
    expect(
      within(screen.getByRole("listitem", { name: "Partido 1" })).getByText("1–0"),
    ).toBeTruthy();
    expect(
      within(screen.getByRole("listitem", { name: "Partido 2" })).getByText("3–3"),
    ).toBeTruthy();
    expect(screen.getByText("Maderas FC no tiene un club EA conectado.")).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: /^Expediente/ }));
    const official = within(
      await (await findReview()).findByRole("group", { name: "Partidos aprobados" }),
    );
    expect(official.getByText("Partido 1: Cuervos FC 1–0 Maderas FC")).toBeTruthy();
    expect(official.getByText("Partido 2: Cuervos FC 3–3 Maderas FC")).toBeTruthy();
  });

  it("Actualizar re-reads the official score: an Encounter voided elsewhere stops showing as approved", async () => {
    const user = userEvent.setup();
    const approvedView = encounterView({
      score: [
        { homeGoals: 1, awayGoals: 0 },
        { homeGoals: 3, awayGoals: 3 },
      ],
      approvedResultId: "result-1",
    });
    const approved = resolvedByApproval();
    let voided = false;
    let viewReads = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input), "https://web.test");
        if (url.pathname === "/api/v1/authorization/effective-access/batch")
          return fx.accessBatch(init);
        if (url.pathname === "/api/v1/authorization/effective-access") return responseAccess(url);
        if (url.pathname === MATCH_CENTER) {
          viewReads += 1;
          return Response.json(
            matchCenterPayload({
              encounter: voided ? encounterView({ score: null }) : approvedView,
              candidates: readyCandidates([m1, m2, m3]),
              speaksForBothForbidden: true,
              dossier: voided
                ? {
                    ...approved,
                    selection: { ...approved.selection!, status: "voided" },
                    approvedResultId: null,
                    allowedActions: [],
                  }
                : approved,
            }),
          );
        }
        return failure(404, "api.not_found");
      }),
    );

    renderEncounter();

    expect(
      await screen.findByRole("heading", { level: 2, name: "Resultado oficial aprobado" }),
    ).toBeTruthy();
    const readsBeforeRefresh = viewReads;

    voided = true;
    await user.click(screen.getByRole("button", { name: "Actualizar" }));

    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { level: 2, name: "Resultado oficial aprobado" }),
      ).toBeNull(),
    );
    expect(viewReads).toBeGreaterThan(readsBeforeRefresh);
  });

  it("Actualizar shows an Encounter approved elsewhere even when the dossier is restricted", async () => {
    const user = userEvent.setup();
    let approvedElsewhere = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input), "https://web.test");
        if (url.pathname === "/api/v1/authorization/effective-access/batch")
          return fx.accessBatch(init);
        if (url.pathname === "/api/v1/authorization/effective-access") return responseAccess(url);
        if (url.pathname === MATCH_CENTER) {
          return Response.json(
            matchCenterPayload({
              encounter: approvedElsewhere
                ? encounterView({
                    score: [
                      { homeGoals: 1, awayGoals: 0 },
                      { homeGoals: 3, awayGoals: 3 },
                    ],
                    approvedResultId: "result-1",
                    officialStateAt: "2026-09-17T09:00:00.000Z",
                  })
                : encounterView({ score: null }),
              candidates: readyCandidates([m1, m2, m3]),
              speaksForBothForbidden: true,
              dossier: approvedElsewhere ? "unavailable" : reviewCase(),
            }),
          );
        }
        return failure(404, "api.not_found");
      }),
    );

    renderEncounter();

    await (await findReview()).findByRole("button", { name: "Aprobar una propuesta" });
    expect(
      screen.queryByRole("heading", { level: 2, name: "Resultado oficial aprobado" }),
    ).toBeNull();

    approvedElsewhere = true;
    await user.click(screen.getByRole("button", { name: "Actualizar" }));

    expect(
      await screen.findByRole("heading", { level: 2, name: "Resultado oficial aprobado" }),
    ).toBeTruthy();
    await user.click(screen.getByRole("tab", { name: /^Expediente/ }));
    expect(
      await screen.findByText("No puedes revisar disputas de este enfrentamiento."),
    ).toBeTruthy();
  });

  it("keeps a void seen in the dossier when later refreshes fail", async () => {
    const user = userEvent.setup();
    const approved = resolvedByApproval();
    let phase: "approved" | "voided" | "down" = "approved";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input), "https://web.test");
        if (url.pathname === "/api/v1/authorization/effective-access/batch")
          return fx.accessBatch(init);
        if (url.pathname === "/api/v1/authorization/effective-access") return responseAccess(url);
        if (url.pathname === MATCH_CENTER) {
          if (phase === "down") return failure(503, "api.unavailable");
          return Response.json(
            matchCenterPayload({
              encounter:
                phase === "approved"
                  ? encounterView({
                      score: [
                        { homeGoals: 1, awayGoals: 0 },
                        { homeGoals: 3, awayGoals: 3 },
                      ],
                      approvedResultId: "result-1",
                    })
                  : encounterView({ score: null }),
              candidates: readyCandidates([m1, m2, m3]),
              speaksForBothForbidden: true,
              dossier:
                phase === "voided"
                  ? {
                      ...approved,
                      selection: { ...approved.selection!, status: "voided" },
                      approvedResultId: null,
                      allowedActions: [],
                    }
                  : approved,
            }),
          );
        }
        return failure(404, "api.not_found");
      }),
    );
    const official = () =>
      screen.queryByRole("heading", { level: 2, name: "Resultado oficial aprobado" });

    renderEncounter();
    expect(
      await screen.findByRole("heading", { level: 2, name: "Resultado oficial aprobado" }),
    ).toBeTruthy();

    phase = "voided";
    await user.click(screen.getByRole("button", { name: "Actualizar" }));
    await waitFor(() => expect(official()).toBeNull());

    phase = "down";
    await user.click(screen.getByRole("button", { name: "Actualizar" }));
    expect(
      await screen.findByText(
        "No pudimos actualizar el enfrentamiento. Ves los últimos datos cargados.",
      ),
    ).toBeTruthy();
    await user.click(await screen.findByRole("tab", { name: /^Expediente/ }));
    expect(
      await screen.findByText(
        "No pudimos actualizar el expediente. Los datos mostrados pueden haber cambiado.",
      ),
    ).toBeTruthy();
    await user.click(screen.getByRole("tab", { name: /^Resumen/ }));
    expect(official()).toBeNull();
  });

  describe("reconciling detail and dossier on Actualizar", () => {
    /** The selection's persisted `updatedAt` at each step, which both reads carry. */
    const APPROVED_AT = "2026-09-17T03:10:00.000Z";
    const VOIDED_AT = "2026-09-17T08:00:00.000Z";
    const LATER = "2026-09-17T09:00:00.000Z";
    const approvedScore = [
      { homeGoals: 1, awayGoals: 0 },
      { homeGoals: 3, awayGoals: 3 },
    ];
    const voidedCase = () => {
      const approved = resolvedByApproval();
      return {
        ...approved,
        selection: {
          ...approved.selection!,
          status: "voided" as const,
          updatedAt: VOIDED_AT,
        },
        approvedResultId: null,
        allowedActions: [],
      };
    };

    /** The first read answers at once; on refresh the composite waits for `release`. */
    function serveRefresh(next: {
      readonly dossier: OfficialSelectionViewDto | "unavailable";
      readonly detail: Record<string, unknown>;
      readonly initial?: {
        readonly dossier: OfficialSelectionViewDto;
        readonly detail: Record<string, unknown>;
      };
    }) {
      const initial = next.initial ?? {
        dossier: resolvedByApproval(),
        detail: encounterView({
          score: approvedScore,
          approvedResultId: "result-1",
          officialStateAt: APPROVED_AT,
        }),
      };
      let refreshed = false;
      let down = false;
      let release = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = new URL(String(input), "https://web.test");
          if (url.pathname === "/api/v1/authorization/effective-access/batch")
            return fx.accessBatch(init);
          if (url.pathname === "/api/v1/authorization/effective-access") return responseAccess(url);
          if (url.pathname === MATCH_CENTER) {
            if (!refreshed) {
              return Response.json(
                matchCenterPayload({
                  encounter: initial.detail,
                  candidates: readyCandidates([m1, m2, m3]),
                  speaksForBothForbidden: true,
                  dossier: initial.dossier,
                }),
              );
            }
            if (down) return failure(503, "api.unavailable");
            await held;
            return Response.json(
              matchCenterPayload({
                encounter: next.detail,
                candidates: readyCandidates([m1, m2, m3]),
                speaksForBothForbidden: true,
                dossier: next.dossier,
              }),
            );
          }
          return failure(404, "api.not_found");
        }),
      );
      return {
        refresh: async (user: UserEvent) => {
          refreshed = true;
          await user.click(screen.getByRole("button", { name: "Actualizar" }));
        },
        /** Reads fail from now on. */
        goDown: () => {
          down = true;
        },
        release,
      };
    }

    const official = () =>
      screen.queryByRole("heading", { level: 2, name: "Resultado oficial aprobado" });
    const settled = () =>
      waitFor(() =>
        expect(screen.getByRole<HTMLButtonElement>("button", { name: "Actualizar" }).disabled).toBe(
          false,
        ),
      );

    it("a score read just before the void does not revive it", async () => {
      const user = userEvent.setup();
      const server = serveRefresh({
        dossier: voidedCase(),
        detail: encounterView({ score: approvedScore, approvedResultId: "result-1" }),
      });
      renderEncounter();
      expect(
        await screen.findByRole("heading", { level: 2, name: "Resultado oficial aprobado" }),
      ).toBeTruthy();

      await server.refresh(user);
      server.release();
      await settled();

      expect(official()).toBeNull();
    });

    it("a detail from an API that predates score keeps an approved dossier official", async () => {
      const user = userEvent.setup();
      const { score: _score, approvedResultId: _id, ...legacyDetail } = encounterView();
      const server = serveRefresh({ dossier: resolvedByApproval(), detail: legacyDetail });
      renderEncounter();
      expect(
        await screen.findByRole("heading", { level: 2, name: "Resultado oficial aprobado" }),
      ).toBeTruthy();

      await server.refresh(user);
      server.release();
      await settled();

      expect(official()).toBeTruthy();
    });

    it("with the dossier down, a void persisted in the detail retires the official result", async () => {
      const user = userEvent.setup();
      const server = serveRefresh({
        dossier: "unavailable",
        detail: encounterView({ score: null, approvedResultId: null, officialStateAt: LATER }),
      });
      renderEncounter();
      expect(
        await screen.findByRole("heading", { level: 2, name: "Resultado oficial aprobado" }),
      ).toBeTruthy();

      await server.refresh(user);
      server.release();
      await settled();
      expect(official()).toBeNull();

      server.goDown();
      await user.click(screen.getByRole("button", { name: "Actualizar" }));
      await settled();
      expect(official()).toBeNull();
    });

    async function approveAfterVoid(score: typeof approvedScore | null) {
      const user = userEvent.setup();
      const server = serveRefresh({
        initial: {
          dossier: voidedCase(),
          detail: encounterView({ approvedResultId: null, officialStateAt: VOIDED_AT }),
        },
        dossier: "unavailable",
        detail: encounterView({ score, approvedResultId: "result-2", officialStateAt: LATER }),
      });
      renderEncounter();
      await screen.findByRole("tab", { name: /^Expediente/ });
      expect(official()).toBeNull();

      await server.refresh(user);
      server.release();
      await settled();
      await user.click(screen.getByRole("tab", { name: /^Resumen/ }));
      expect(
        await within(screen.getByRole("banner")).findByText("Resultado oficial aprobado"),
      ).toBeTruthy();
      return { user, server };
    }

    /** The voided revision's proposal used m-1 and m-3 for a 1–0, 3–3 series. */
    const voidedReferences = () => [
      screen.queryByText("Partido EA m-1"),
      screen.queryByText("Partido EA m-3"),
      screen.queryByText("Marcador oficial 1 a 0"),
    ];

    it("with the dossier down, a new approval after a void shows its own score, not the voided references, and survives a second failure", async () => {
      const { user, server } = await approveAfterVoid([
        { homeGoals: 2, awayGoals: 2 },
        { homeGoals: 0, awayGoals: 1 },
      ]);

      expect(official()).toBeTruthy();
      expect(screen.getByText("Marcador oficial 2 a 2")).toBeTruthy();
      expect(voidedReferences()).toEqual([null, null, null]);

      server.goDown();
      await user.click(screen.getByRole("button", { name: "Actualizar" }));
      await settled();
      expect(official()).toBeTruthy();
      expect(screen.getByText("Marcador oficial 2 a 2")).toBeTruthy();
    });

    it("with the dossier down, a new approval without an attributable score is not rebuilt from the voided proposal", async () => {
      await approveAfterVoid(null);

      expect(voidedReferences()).toEqual([null, null, null]);
    });
  });
});
