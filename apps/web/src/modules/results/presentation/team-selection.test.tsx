// @vitest-environment jsdom

import { matchCenterFixtures as fx } from "@futrob/sdk/testing";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { OfficialSelectionViewDto } from "@futrob/api-contracts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import {
  responseAccess,
  encounterView,
  laterWin,
  reversedWin,
  m1,
  m2,
  m3,
  readyCandidates,
} from "./encounter-page.fixtures.ts";
import { encounterListReturn, type EncounterListReturn } from "./encounter-list-return.ts";
import { EncounterRoute } from "./encounter-route.tsx";
import {
  alternativeReason,
  alternativeSelection,
  approvedSelection,
  commandResponse,
  disputedSelection,
  homeProposal,
  noSelection,
  pendingSelection,
  rejectionReason,
  reviewCase,
} from "./official-selection.fixtures.ts";
import { noCreation } from "@/modules/scheduling/presentation/schedule-changes.fixtures.ts";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...props }: { to: string; children?: ReactNode }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

const SELECTION = "/api/v1/organizations/org-1/encounters/encounter-1/official-selection";
const ANSWERS = ["confirm", "reject", "propose_alternative", "open_dispute"] as const;

type Team = "team-home" | "team-away";
type Post = { readonly path: string; readonly body: Record<string, unknown> };
type Handler = (post: Post) => Response | Promise<Response>;

let posts: Post[];
let reads: string[];

function selectionSection(
  speaksFor: readonly Team[],
  views: Partial<Record<Team, OfficialSelectionViewDto | Response>>,
  team: Team,
) {
  if (!speaksFor.includes(team)) return { status: "not_applicable" as const };
  const view = views[team];
  if (!view || (view instanceof Response && !view.ok)) {
    return { status: "forbidden" as const };
  }
  return { status: "ready" as const, data: view };
}

/**
 * Stands in for the BFF: composite Match Center read (effective access per Team +
 * Team selection views) and the command endpoints. Each test scripts the views and
 * what each command answers.
 */
function serve(config: {
  readonly speaksFor: readonly Team[];
  readonly views: Partial<Record<Team, OfficialSelectionViewDto | Response>>;
  readonly candidates?: (typeof m1)[];
  readonly resolve?: (url: URL) => Response;
  readonly commands?: Record<string, Handler>;
  readonly operatorSelection?:
    | OfficialSelectionViewDto
    | Response
    | (() => OfficialSelectionViewDto | Response);
  readonly canApproveResults?: boolean;
}) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), "https://web.test");
      const method = init?.method ?? "GET";
      if (url.pathname === "/api/v1/authorization/effective-access/batch")
        return fx.accessBatch(init);
      if (url.pathname === "/api/v1/authorization/effective-access") {
        if (url.searchParams.get("permissions") === "encounters.read") return responseAccess(url);
        return config.resolve?.(url) ?? responseAccess(url);
      }
      if (url.pathname === "/api/v1/organizations/org-1/encounters/encounter-1/match-center") {
        for (const team of config.speaksFor) {
          reads.push(team);
        }
        const canApprove = config.canApproveResults ?? config.operatorSelection !== undefined;
        const operator =
          typeof config.operatorSelection === "function"
            ? config.operatorSelection()
            : config.operatorSelection;
        return Response.json({
          encounter: encounterView(),
          candidates: { status: "ready", data: readyCandidates(config.candidates ?? [m1, m2, m3]) },
          scheduleChanges: { status: "ready", data: { requests: [], creation: noCreation } },
          providerSync: null,
          access: {
            homeCanPropose: config.speaksFor.includes("team-home"),
            awayCanPropose: config.speaksFor.includes("team-away"),
            canApproveResults: canApprove,
          },
          teamSelections: {
            home: selectionSection(config.speaksFor, config.views, "team-home"),
            away: selectionSection(config.speaksFor, config.views, "team-away"),
          },
          operatorSelection: !canApprove
            ? { status: "not_applicable" }
            : !operator || (operator instanceof Response && !operator.ok)
              ? { status: "forbidden" }
              : { status: "ready", data: operator },
        });
      }
      if (url.pathname.startsWith(SELECTION) && method === "POST") {
        const post = {
          path: url.pathname.slice(SELECTION.length),
          body: JSON.parse(String(init?.body)) as Record<string, unknown>,
        };
        posts.push(post);
        const handler = config.commands?.[post.path];
        return handler ? handler(post) : failure(404, "api.not_found");
      }
      return failure(404, "api.not_found");
    }),
  );
}

const failure = (status: number, code: string) =>
  Response.json({ code, messageKey: `errors.${code}` }, { status });

function renderEncounter(options: { readonly listReturn?: EncounterListReturn | null } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const result = render(
    <QueryClientProvider client={queryClient}>
      <I18nProvider initialLocale="es">
        <EncounterRoute
          competitionId="competition-1"
          encounterId="encounter-1"
          listReturn={options.listReturn ?? null}
          organizationId="org-1"
        />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return { ...result, client: queryClient };
}

const panel = () => within(screen.getByRole("region", { name: "Selección oficial" }));
const findPanel = async () =>
  within(await screen.findByRole("region", { name: "Selección oficial" }));
const dialog = (name: string) => within(screen.getByRole("dialog", { name }));
const proposal = (name: string) => within(panel().getByRole("listitem", { name }));

async function useIn(user: UserEvent, candidate: RegExp, slot: 1 | 2) {
  const row = await screen.findByRole("listitem", { name: candidate });
  await user.click(await within(row).findByRole("button", { name: `Usar en partido ${slot}` }));
}

const ALTERNATIVE_DESCRIPTION =
  "Si eliges los mismos partidos de la propuesta vigente, cuenta como confirmación. Si eliges otros, la selección pasa a disputa y la organización decide cuáles cuentan.";
const ALTERNATIVE_SENT =
  "Alternativa enviada. Si coincide con la propuesta vigente, cuenta como confirmación; si no, la organización resolverá la disputa.";

const M1 = /^Cuervos EA contra Maderas EA, lun, 14 sept, 20:05/;
const M2 = /^Maderas EA contra Cuervos EA/;
const M3 = /^Cuervos EA contra Maderas EA, lun, 14 sept, 20:50/;

beforeEach(() => {
  posts = [];
  reads = [];
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Team negotiation in the Match Center", () => {
  it("distinguishes repeated 2–1s, corrects the local choice and submits only the reviewed references", async () => {
    const user = userEvent.setup();
    const views = { "team-home": noSelection() };
    serve({
      speaksFor: ["team-home"],
      views,
      candidates: [m1, reversedWin, laterWin],
      commands: {
        "/proposals": () => {
          views["team-home"] = {
            ...pendingSelection(["open_dispute"]),
            proposals: [
              {
                ...homeProposal,
                slots: [
                  homeProposal.slots[0]!,
                  {
                    officialSlot: 2,
                    providerMatchRef: {
                      providerKey: "ea-clubs",
                      externalId: reversedWin.reference.externalId,
                    },
                  },
                ],
              },
            ],
          };
          return Response.json(commandResponse(views["team-home"]));
        },
      },
    });
    renderEncounter();
    const trigger = await screen.findByRole("button", { name: "Proponer selección" });
    expect(trigger).toHaveProperty("disabled", true);
    const row = within(screen.getByRole("listitem", { name: /^Maderas EA contra Cuervos EA/ }));
    expect(row.getByText("2–1")).toBeTruthy();
    expect(row.getByText(/Maderas EA 1–2 Cuervos EA/)).toBeTruthy();
    expect(row.getByText(/3 min después/)).toBeTruthy();
    expect(row.getByText(/ea-4821/)).toBeTruthy();
    await useIn(user, M1, 1);
    await useIn(user, /^Cuervos EA contra Maderas EA, mié/, 2);
    await user.click(trigger);
    const first = dialog("Proponer la selección al rival");
    expect(first.getByText(/ea-7630/)).toBeTruthy();
    expect(first.getByText(/Hubo desconexión/)).toBeTruthy();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await useIn(user, M2, 2);
    await user.click(trigger);
    const corrected = dialog("Proponer la selección al rival");
    expect(corrected.getByText(/ea-4821/)).toBeTruthy();
    expect(corrected.queryByText(/ea-7630/)).toBeNull();
    expect(corrected.queryByText(/Hubo desconexión/)).toBeNull();
    expect(corrected.getByText("3–1")).toBeTruthy();
    expect(posts).toEqual([]);
    await user.click(corrected.getByRole("button", { name: "Enviar propuesta" }));
    expect(await screen.findByText("Le toca responder a Maderas FC")).toBeTruthy();
    expect(screen.getByText(/Hasta jue, 17 sept, 22:00/)).toBeTruthy();
    expect(
      within(panel().getByRole("group", { name: "Global propuesto" })).getByText("3–1"),
    ).toBeTruthy();
    expect(proposal("Propuesta 1 · ronda 1").getByText(/ea-4821/)).toBeTruthy();
    expect(posts).toHaveLength(1);
    expect(posts[0]?.body.selections).toEqual([
      { officialSlot: 1, providerMatchRef: m1.reference },
      { officialSlot: 2, providerMatchRef: reversedWin.reference },
    ]);
  });

  it("keeps the rival from confirming an unavailable EA match while leaving rejection available", async () => {
    serve({
      speaksFor: ["team-away"],
      views: { "team-away": pendingSelection([...ANSWERS]) },
      candidates: [m1],
    });
    renderEncounter();
    const confirm = await screen.findByRole("button", { name: "Confirmar propuesta" });
    expect(confirm).toHaveProperty("disabled", true);
    expect(screen.getByText("Revisa la propuesta de Cuervos FC")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Rechazar" })).toHaveProperty("disabled", false);
    expect(posts).toEqual([]);
  });

  it("blocks rival responses when resolve is revoked while reviewing the proposal", async () => {
    const user = userEvent.setup();
    let allowed = true;
    serve({
      speaksFor: ["team-away"],
      views: { "team-away": pendingSelection([...ANSWERS]) },
      resolve: (url) =>
        responseAccess(
          url,
          allowed &&
            url.searchParams.get("teamId") === "team-away" &&
            url.searchParams.get("encounterId") === "encounter-1" &&
            url.searchParams.get("permissions") === "encounters.official-selection.resolve",
        ),
    });
    const { client } = renderEncounter();
    await user.click(await screen.findByRole("button", { name: "Confirmar propuesta" }));
    expect(dialog("Confirmar la propuesta del rival").getByText("1–2")).toBeTruthy();
    allowed = false;
    await act(() => client.invalidateQueries());
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByRole("button", { name: "Confirmar propuesta" })).toBeNull();
    expect(screen.getByRole("button", { name: "Abrir disputa" })).toBeTruthy();
    expect(posts).toEqual([]);
  });

  it("keeps the rejection draft when the permission check fails once", async () => {
    const user = userEvent.setup();
    let offline = false;
    serve({
      speaksFor: ["team-away"],
      views: { "team-away": pendingSelection([...ANSWERS]) },
      resolve: (url) => (offline ? failure(500, "api.internal") : responseAccess(url)),
    });
    const { client } = renderEncounter();
    await user.click(await screen.findByRole("button", { name: "Rechazar" }));
    await user.type(
      dialog("Rechazar la propuesta").getByRole("textbox"),
      "El segundo partido no es ese",
    );

    offline = true;
    await act(() => client.invalidateQueries());
    const send = () =>
      dialog("Rechazar la propuesta").getByRole("button", { name: "Rechazar propuesta" });
    await waitFor(() => expect(send()).toHaveAttribute("aria-disabled", "true"));
    expect(dialog("Rechazar la propuesta").getByRole("textbox")).toHaveValue(
      "El segundo partido no es ese",
    );

    offline = false;
    await act(() => client.invalidateQueries());
    await waitFor(() => expect(send()).not.toHaveAttribute("aria-disabled", "true"));
    expect(dialog("Rechazar la propuesta").getByRole("textbox")).toHaveValue(
      "El segundo partido no es ese",
    );
    expect(posts).toEqual([]);
  });

  it("closes the rejection draft when the permission is refused", async () => {
    const user = userEvent.setup();
    let revoked = false;
    serve({
      speaksFor: ["team-away"],
      views: { "team-away": pendingSelection([...ANSWERS]) },
      resolve: (url) => (revoked ? failure(403, "api.forbidden") : responseAccess(url)),
    });
    const { client } = renderEncounter();
    await user.click(await screen.findByRole("button", { name: "Rechazar" }));
    expect(dialog("Rechazar la propuesta").getByRole("textbox")).toBeInTheDocument();

    revoked = true;
    await act(() => client.invalidateQueries());
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(posts).toEqual([]);
  });

  it("A proposes m-1/m-2 and waits without a confirm; B confirms version 1 and sees the approved result", async () => {
    const user = userEvent.setup();
    const views: Partial<Record<Team, OfficialSelectionViewDto>> = { "team-home": noSelection() };
    serve({
      speaksFor: ["team-home"],
      views,
      commands: {
        "/proposals": () => {
          views["team-home"] = pendingSelection([...ANSWERS]);
          return Response.json(commandResponse(pendingSelection(["open_dispute"])));
        },
      },
    });
    const home = renderEncounter();
    const inbox = queryKeys.activities.mineFeed({ requiresAction: true });
    home.client.setQueryData(inbox, { pages: [], pageParams: [] });

    await screen.findByText("Aún no hay propuesta");
    await useIn(user, M1, 1);
    await useIn(user, M2, 2);
    await user.click(panel().getByRole("button", { name: "Proponer selección" }));
    const propose = dialog("Proponer la selección al rival");
    expect(propose.getByText("Partido 1: Cuervos FC 1–0 Maderas FC")).toBeTruthy();
    expect(propose.getByText("Partido 2: Cuervos FC 0–2 Maderas FC")).toBeTruthy();
    expect(propose.getByRole("region", { name: "Vista previa" })).toBeTruthy();
    expect(home.client.getQueryState(inbox)?.isInvalidated).toBe(false);
    await user.click(propose.getByRole("button", { name: "Enviar propuesta" }));

    expect(await screen.findByText("Propuesta enviada al rival.")).toBeTruthy();
    expect(home.client.getQueryState(inbox)?.isInvalidated).toBe(true);
    expect(posts).toEqual([
      {
        path: "/proposals",
        body: {
          actingTeamId: "team-home",
          expectedVersion: 0,
          commandKey: expect.any(String),
          selections: [
            { officialSlot: 1, providerMatchRef: { providerKey: "ea-clubs", externalId: "m-1" } },
            { officialSlot: 2, providerMatchRef: { providerKey: "ea-clubs", externalId: "m-2" } },
          ],
        },
      },
    ]);
    expect(await panel().findByText("Esperando confirmación del rival")).toBeTruthy();
    expect(screen.getByText("Le toca responder a Maderas FC")).toBeTruthy();
    expect(screen.getByText(/Si elegiste mal, abre una disputa/)).toBeTruthy();
    const pending = proposal("Propuesta 1 · ronda 1");
    expect(pending.getByText("Partido 1: Cuervos FC 1–0 Maderas FC")).toBeTruthy();
    expect(pending.getByText("Partido 2: Cuervos FC 0–2 Maderas FC")).toBeTruthy();
    expect(panel().getByRole("button", { name: "Abrir disputa" })).toBeTruthy();
    expect(panel().queryByRole("button", { name: "Confirmar propuesta" })).toBeNull();
    expect(panel().queryByRole("button", { name: "Rechazar" })).toBeNull();
    expect(screen.queryByText("Sin partido EA asignado")).toBeNull();
    expect(screen.queryByRole("button", { name: /Usar en partido/ })).toBeNull();
    views["team-home"] = approvedSelection();
    await user.click(panel().getByRole("button", { name: "Actualizar selección" }));
    expect(await panel().findByText("Versión 2")).toBeTruthy();
    expect(screen.queryByText("Propuesta enviada al rival.")).toBeNull();
    home.unmount();

    posts = [];
    const rival: Partial<Record<Team, OfficialSelectionViewDto>> = {
      "team-away": pendingSelection([...ANSWERS]),
    };
    serve({
      speaksFor: ["team-away"],
      views: rival,
      commands: {
        "/proposals/proposal-1/confirm": () => {
          rival["team-away"] = approvedSelection();
          return Response.json(commandResponse(approvedSelection()));
        },
      },
    });
    renderEncounter();
    await user.click(await screen.findByRole("button", { name: "Confirmar propuesta" }));
    const confirm = dialog("Confirmar la propuesta del rival");
    const target = within(confirm.getByRole("group", { name: "Propuesta a la que respondes" }));
    expect(target.getByText("Partido EA m-1 · jugado lun, 14 sept, 20:05")).toBeTruthy();
    expect(target.getByText("Partido EA m-2 · jugado mié, 16 sept, 20:40")).toBeTruthy();
    await user.click(confirm.getByRole("button", { name: "Confirmar" }));

    expect(await panel().findByText("Resultado oficial aprobado")).toBeTruthy();
    expect(screen.getByText(/Resultado oficial · Ya cuenta/)).toBeTruthy();
    expect(proposal("Propuesta 1 · ronda 1").getByText("Aprobada")).toBeTruthy();
    expect(posts).toEqual([
      {
        path: "/proposals/proposal-1/confirm",
        body: { actingTeamId: "team-away", expectedVersion: 1, commandKey: expect.any(String) },
      },
    ]);
  });

  it("explains a dispute opened elsewhere without claiming the new reason was recorded", async () => {
    const views = { "team-home": pendingSelection(["open_dispute"]) };
    serve({
      speaksFor: ["team-home"],
      views,
      commands: {
        "/disputes": () => {
          views["team-home"] = disputedSelection();
          return Response.json({
            ...commandResponse(views["team-home"]),
            actions: [],
            replayed: true,
          });
        },
      },
    });
    renderEncounter();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Abrir disputa" }));
    const open = dialog("Abrir una disputa");
    await user.type(open.getByRole("textbox"), "Otra referencia");
    await user.click(open.getByRole("button", { name: "Abrir disputa" }));
    expect(await panel().findByText("En disputa")).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByText("Disputa abierta.")).toBeNull();
    expect(panel().getByText("La disputa ya estaba abierta. No se añadió tu motivo.")).toBeTruthy();
    expect(posts).toHaveLength(1);
  });

  it("B rejects with a reason and the case is disputed, not official", async () => {
    const user = userEvent.setup();
    const views: Partial<Record<Team, OfficialSelectionViewDto>> = {
      "team-away": pendingSelection([...ANSWERS]),
    };
    serve({
      speaksFor: ["team-away"],
      views,
      commands: {
        "/proposals/proposal-1/reject": () => {
          views["team-away"] = disputedSelection();
          return Response.json(commandResponse(disputedSelection()));
        },
      },
    });
    renderEncounter();

    await user.click(await screen.findByRole("button", { name: "Rechazar" }));
    const reject = dialog("Rechazar la propuesta");
    await user.click(reject.getByRole("button", { name: "Rechazar propuesta" }));
    expect(reject.getByText("Escribe un motivo para continuar.")).toBeTruthy();
    expect(posts).toEqual([]);
    await user.click(reject.getByRole("textbox", { name: "Motivo" }));
    await user.paste(rejectionReason);
    expect(reject.queryByText("Escribe un motivo para continuar.")).toBeNull();
    await user.click(reject.getByRole("button", { name: "Rechazar propuesta" }));

    expect(await panel().findByText("En disputa")).toBeTruthy();
    expect(posts.map((post) => post.body.reason)).toEqual([rejectionReason]);
    const dispute = within(panel().getByRole("group", { name: "Disputa" }));
    expect(dispute.getByText(rejectionReason)).toBeTruthy();
    expect(dispute.getByText("Abierta por Maderas FC")).toBeTruthy();
    expect(
      panel().getByText("Todavía no es un resultado oficial y no genera estadísticas."),
    ).toBeTruthy();
    expect(panel().queryByText("Resultado oficial aprobado")).toBeNull();
  });

  it("an alternative m-1/m-3 sends both proposals to the organizer", async () => {
    const user = userEvent.setup();
    const alternative: Partial<Record<Team, OfficialSelectionViewDto>> = {
      "team-away": pendingSelection([...ANSWERS]),
    };
    serve({
      speaksFor: ["team-away"],
      views: alternative,
      commands: {
        "/proposals/proposal-1/alternative": () => {
          alternative["team-away"] = alternativeSelection();
          return Response.json(commandResponse(alternativeSelection()));
        },
      },
    });
    renderEncounter();
    await useIn(user, M1, 1);
    await useIn(user, M3, 2);
    expect(screen.getByText("Revisa tu alternativa antes de enviarla")).toBeTruthy();
    await user.click(await screen.findByRole("button", { name: "Proponer alternativa" }));
    const counter = dialog("Proponer otros partidos EA");
    expect(counter.getByText(ALTERNATIVE_DESCRIPTION)).toBeTruthy();
    await user.click(counter.getByRole("textbox", { name: "Motivo" }));
    await user.paste(alternativeReason);
    await user.click(counter.getByRole("button", { name: "Enviar alternativa" }));

    expect(await screen.findByText(ALTERNATIVE_SENT)).toBeTruthy();
    expect(posts).toEqual([
      {
        path: "/proposals/proposal-1/alternative",
        body: {
          actingTeamId: "team-away",
          expectedVersion: 1,
          commandKey: expect.any(String),
          reason: alternativeReason,
          selections: [
            { officialSlot: 1, providerMatchRef: { providerKey: "ea-clubs", externalId: "m-1" } },
            { officialSlot: 2, providerMatchRef: { providerKey: "ea-clubs", externalId: "m-3" } },
          ],
        },
      },
    ]);
    expect(await panel().findByText("En disputa")).toBeTruthy();
    const opened = within(panel().getByRole("group", { name: "Disputa" }));
    expect(opened.getByText("Disputa · Abierta")).toBeTruthy();
    expect(opened.getByText("Abierta por Maderas FC")).toBeTruthy();
    expect(opened.getByText(alternativeReason)).toBeTruthy();
    expect(
      panel().getByText("No hay acciones disponibles para tu equipo en este estado."),
    ).toBeTruthy();
    for (const name of ["Confirmar propuesta", "Rechazar", "Proponer alternativa"]) {
      expect(panel().queryByRole("button", { name })).toBeNull();
    }
    const first = proposal("Propuesta 1 · ronda 1");
    expect(first.getByText("Reemplazada")).toBeTruthy();
    expect(first.getByText("Partido 2: Cuervos FC 0–2 Maderas FC")).toBeTruthy();
    const second = proposal("Propuesta 2 · ronda 1");
    expect(second.getByText("Vigente")).toBeTruthy();
    expect(second.getByText("Partido 2: Cuervos FC 3–3 Maderas FC")).toBeTruthy();
  });

  it("an alternative the server takes as the same selection shows the confirmed result it serves", async () => {
    const user = userEvent.setup();
    const views: Partial<Record<Team, OfficialSelectionViewDto>> = {
      "team-away": pendingSelection([...ANSWERS]),
    };
    serve({
      speaksFor: ["team-away"],
      views,
      commands: {
        "/proposals/proposal-1/alternative": () => {
          views["team-away"] = approvedSelection();
          return Response.json(commandResponse(approvedSelection()));
        },
      },
    });
    renderEncounter();
    await useIn(user, M1, 1);
    await useIn(user, M2, 2);
    await user.click(await screen.findByRole("button", { name: "Proponer alternativa" }));
    const counter = dialog("Proponer otros partidos EA");
    await user.type(counter.getByRole("textbox", { name: "Motivo" }), "Son los mismos.");
    await user.click(counter.getByRole("button", { name: "Enviar alternativa" }));

    expect(await screen.findByText(ALTERNATIVE_SENT)).toBeTruthy();
    expect(await panel().findByText("Resultado oficial aprobado")).toBeTruthy();
    expect(panel().queryByText("En disputa")).toBeNull();
    expect(panel().queryByRole("group", { name: "Disputa" })).toBeNull();
  });

  it("a 409 reloads version 2, keeps the reason and resends nothing; the next submit is accepted once with a new key", async () => {
    const user = userEvent.setup();
    const views: Partial<Record<Team, OfficialSelectionViewDto>> = {
      "team-away": pendingSelection([...ANSWERS]),
    };
    let accepted = 0;
    serve({
      speaksFor: ["team-away"],
      views,
      commands: {
        "/proposals/proposal-1/reject": ({ body }) => {
          if (body.expectedVersion !== 2) {
            views["team-away"] = pendingSelection([...ANSWERS], 2);
            return failure(409, "results.selection_version_conflict");
          }
          accepted += 1;
          views["team-away"] = disputedSelection();
          return Response.json(commandResponse(disputedSelection()));
        },
      },
    });
    renderEncounter();

    await user.click(await screen.findByRole("button", { name: "Rechazar" }));
    const reject = dialog("Rechazar la propuesta");
    await user.type(reject.getByRole("textbox", { name: "Motivo" }), rejectionReason);
    await user.click(reject.getByRole("button", { name: "Rechazar propuesta" }));

    expect(
      await reject.findByText(
        "La selección cambió: leíste la versión 1 y ahora está en la 2. Revisa el estado actual; tu borrador se conserva y no se reenvió nada.",
      ),
    ).toBeTruthy();
    expect(panel().getByText("Versión 2")).toBeTruthy();
    expect(reject.getByRole<HTMLTextAreaElement>("textbox", { name: "Motivo" }).value).toBe(
      rejectionReason,
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(posts).toHaveLength(1);

    await user.click(reject.getByRole("button", { name: "Rechazar propuesta" }));

    expect(
      await screen.findByText("Propuesta rechazada. La selección queda en disputa."),
    ).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(accepted).toBe(1);
    expect(posts.map((post) => post.body.expectedVersion)).toEqual([1, 2]);
    expect(posts[1]?.body.commandKey).not.toBe(posts[0]?.body.commandKey);
  });

  it("after a 409 that leaves nothing to answer, keeps the text, focus and a disabled submit", async () => {
    const user = userEvent.setup();
    const views: Partial<Record<Team, OfficialSelectionViewDto>> = {
      "team-away": pendingSelection([...ANSWERS]),
    };
    serve({
      speaksFor: ["team-away"],
      views,
      commands: {
        "/proposals/proposal-1/reject": () => {
          views["team-away"] = disputedSelection();
          return failure(409, "results.selection_state_conflict");
        },
      },
    });
    renderEncounter();

    await user.click(await screen.findByRole("button", { name: "Rechazar" }));
    const reject = dialog("Rechazar la propuesta");
    await user.type(reject.getByRole("textbox", { name: "Motivo" }), rejectionReason);
    await user.click(reject.getByRole("button", { name: "Rechazar propuesta" }));

    expect(
      await reject.findByText("Esta acción ya no está disponible en el estado actual."),
    ).toBeTruthy();
    expect(reject.getByRole<HTMLTextAreaElement>("textbox", { name: "Motivo" }).value).toBe(
      rejectionReason,
    );
    const submit = reject.getByRole("button", { name: "Rechazar propuesta" });
    expect(submit.getAttribute("aria-disabled")).toBe("true");
    expect(document.activeElement).toBe(submit);
    await user.click(submit);
    expect(posts).toHaveLength(1);
  });

  it("retries a proposal lost to the network with the same key and version", async () => {
    const user = userEvent.setup();
    const views: Partial<Record<Team, OfficialSelectionViewDto>> = { "team-home": noSelection() };
    let attempts = 0;
    serve({
      speaksFor: ["team-home"],
      views,
      commands: {
        "/proposals": () => {
          attempts += 1;
          if (attempts === 1) throw new TypeError("Failed to fetch");
          views["team-home"] = pendingSelection(["open_dispute"]);
          return Response.json(commandResponse(pendingSelection(["open_dispute"])));
        },
      },
    });
    renderEncounter();

    await useIn(user, M1, 1);
    await useIn(user, M2, 2);
    await user.click(await screen.findByRole("button", { name: "Proponer selección" }));
    const propose = dialog("Proponer la selección al rival");
    await user.click(propose.getByRole("button", { name: "Enviar propuesta" }));
    expect(
      await propose.findByText(
        "No sabemos si se guardó porque falló la conexión. Reintentar envía la misma solicitud y no la duplica.",
      ),
    ).toBeTruthy();
    await user.click(propose.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByText("Propuesta enviada al rival.")).toBeTruthy();
    expect(posts).toHaveLength(2);
    expect(posts[1]?.body).toEqual(posts[0]?.body);
    expect(posts[0]?.body.expectedVersion).toBe(0);
  });

  it("shows no Team panel to a non-representative and no commands to a Team with none allowed", async () => {
    serve({ speaksFor: [], views: { "team-home": noSelection() } });
    const spectator = renderEncounter();
    await screen.findByText("Partidos EA candidatos", { selector: "h2" });
    await waitFor(() => expect(vi.mocked(fetch).mock.calls).toHaveLength(2));
    expect(screen.queryByRole("region", { name: "Selección oficial" })).toBeNull();
    expect(reads).toEqual([]);
    spectator.unmount();

    const user = userEvent.setup();
    serve({ speaksFor: ["team-home"], views: { "team-home": approvedSelection() } });
    const reader = renderEncounter();
    expect(
      await screen.findByRole("heading", { level: 2, name: "Resultado oficial aprobado" }),
    ).toBeTruthy();
    await user.click(screen.getByRole("tab", { name: /^Selección y candidatos EA/ }));
    expect(await (await findPanel()).findByText("Resultado oficial aprobado")).toBeTruthy();
    expect(
      panel().getByText("No hay acciones disponibles para tu equipo en este estado."),
    ).toBeTruthy();
    for (const name of ["Proponer selección", "Confirmar propuesta", "Rechazar", "Abrir disputa"]) {
      expect(panel().queryByRole("button", { name })).toBeNull();
    }
    expect(screen.queryByRole("button", { name: "Usar en partido 1" })).toBeNull();
    expect(screen.getByText("Oficial · Partido 1")).toBeTruthy();
    reader.unmount();

    serve({ speaksFor: ["team-home"], views: { "team-home": noSelection(["propose"]) } });
    renderEncounter();
    expect(
      await (await findPanel()).findByRole("button", { name: "Proponer selección" }),
    ).toBeTruthy();
    expect(reads).toEqual(["team-home", "team-home"]);
    expect(posts).toEqual([]);
  });

  it("collapses to the forbidden state when the server refuses the Team read", async () => {
    serve({
      speaksFor: ["team-home"],
      views: { "team-home": failure(403, "results.official_selection_forbidden") },
    });
    renderEncounter();

    expect(
      await (
        await findPanel()
      ).findByText("No puedes ver ni operar la selección oficial de este enfrentamiento."),
    ).toBeTruthy();
    expect(panel().queryByRole("button", { name: "Proponer selección" })).toBeNull();
    expect(panel().queryByText("Aún no hay propuesta")).toBeNull();
  });

  it("lets an actor representing both Teams choose which one acts", async () => {
    const user = userEvent.setup();
    serve({
      speaksFor: ["team-home", "team-away"],
      views: {
        "team-home": pendingSelection(["open_dispute"]),
        "team-away": pendingSelection([...ANSWERS]),
      },
    });
    renderEncounter();

    const actingAs = await (await findPanel()).findByRole("radiogroup", { name: "Actúas por" });
    expect(await panel().findByRole("button", { name: "Abrir disputa" })).toBeTruthy();
    expect(panel().queryByRole("button", { name: "Confirmar propuesta" })).toBeNull();
    await user.click(within(actingAs).getByRole("radio", { name: "Maderas FC" }));

    expect(await panel().findByRole("button", { name: "Confirmar propuesta" })).toBeTruthy();
    expect(reads).toEqual(["team-home", "team-away"]);
  });

  it("returns focus to the trigger when a dialog closes with Escape", async () => {
    const user = userEvent.setup();
    serve({ speaksFor: ["team-away"], views: { "team-away": pendingSelection([...ANSWERS]) } });
    renderEncounter();

    const trigger = await screen.findByRole("button", { name: "Abrir disputa" });
    await user.click(trigger);
    expect(screen.getByRole("dialog", { name: "Abrir una disputa" })).toBeTruthy();
    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
    expect(posts).toEqual([]);
  });

  it("exposes rival confirmation alongside the operator dossier when an organizer is also the away captain (#564)", async () => {
    const user = userEvent.setup();
    const views: Partial<Record<Team, OfficialSelectionViewDto | Response>> = {
      "team-home": failure(403, "results.official_selection_forbidden"),
      "team-away": pendingSelection([...ANSWERS]),
    };
    const operator: { current: OfficialSelectionViewDto } = {
      current: {
        ...reviewCase(),
        selection: pendingSelection([]).selection,
        activeDispute: null,
        allowedActions: [],
      },
    };
    serve({
      speaksFor: ["team-home", "team-away"],
      views,
      canApproveResults: true,
      operatorSelection: () => operator.current,
      commands: {
        "/proposals/proposal-1/confirm": () => {
          views["team-away"] = approvedSelection();
          operator.current = approvedSelection();
          return Response.json(commandResponse(approvedSelection()));
        },
      },
    });

    // Entry from personal matches (?from=player-matches) and after a full reload.
    const playerMatchesReturn = encounterListReturn({ from: "player-matches" });
    const firstVisit = renderEncounter({ listReturn: playerMatchesReturn });
    expect(await screen.findByRole("button", { name: "Confirmar propuesta" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Rechazar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Proponer alternativa" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /^Expediente/ })).toBeTruthy();
    expect(screen.queryByRole("radiogroup", { name: "Actúas por" })).toBeNull();

    // Overview description matches the actual rendered selection tab label ("Partidos EA").
    await user.click(screen.getByRole("tab", { name: /^Resumen/ }));
    expect(
      screen.getByText(/continúa en Partidos EA para proponer o confirmar el resultado oficial/i),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Ver selección y candidatos" }));
    expect(await screen.findByRole("button", { name: "Confirmar propuesta" })).toBeTruthy();
    firstVisit.unmount();

    // Fresh reload keeps the same rival confirmation actions and confirms as team-away.
    renderEncounter({ listReturn: playerMatchesReturn });
    await user.click(await screen.findByRole("button", { name: "Confirmar propuesta" }));
    const confirm = dialog("Confirmar la propuesta del rival");
    await user.click(confirm.getByRole("button", { name: "Confirmar" }));

    expect(await panel().findByText("Resultado oficial aprobado")).toBeTruthy();
    expect(screen.getByText(/Resultado oficial · Ya cuenta/)).toBeTruthy();
    expect(posts).toEqual([
      {
        path: "/proposals/proposal-1/confirm",
        body: { actingTeamId: "team-away", expectedVersion: 1, commandKey: expect.any(String) },
      },
    ]);
  });

  it("exposes home captain actions alongside the operator dossier when away is forbidden, and keeps non-representatives and denied resolvers blocked (#564)", async () => {
    // Dual-role organizer + home captain (proposing side): no rival confirmation, keeps open_dispute.
    serve({
      speaksFor: ["team-home", "team-away"],
      views: {
        "team-home": pendingSelection(["open_dispute"]),
        "team-away": failure(403, "results.official_selection_forbidden"),
      },
      canApproveResults: true,
      operatorSelection: {
        ...reviewCase(),
        selection: pendingSelection([]).selection,
        activeDispute: null,
        allowedActions: [],
      },
    });
    const homeOrganizer = renderEncounter();
    expect(await screen.findByRole("button", { name: "Abrir disputa" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Confirmar propuesta" })).toBeNull();
    expect(screen.getByRole("tab", { name: /^Expediente/ })).toBeTruthy();
    homeOrganizer.unmount();

    // Dual-role organizer + away captain whose resolve permission is explicitly denied.
    serve({
      speaksFor: ["team-home", "team-away"],
      views: {
        "team-home": failure(403, "results.official_selection_forbidden"),
        "team-away": pendingSelection([...ANSWERS]),
      },
      canApproveResults: true,
      operatorSelection: {
        ...reviewCase(),
        selection: pendingSelection([]).selection,
        activeDispute: null,
        allowedActions: [],
      },
      resolve: (url) => responseAccess(url, false),
    });
    const deniedResolver = renderEncounter();
    expect(
      await screen.findByText("No tienes permiso para responder por este equipo."),
    ).toBeTruthy();
    expect(panel().getByRole("button", { name: "Abrir disputa" })).toBeTruthy();
    expect(panel().queryByRole("button", { name: "Confirmar propuesta" })).toBeNull();
    expect(panel().queryByRole("button", { name: "Rechazar" })).toBeNull();
    expect(panel().queryByRole("button", { name: "Proponer alternativa" })).toBeNull();
    deniedResolver.unmount();

    // Pure organizer with no Team representation still gets no Team panel.
    serve({
      speaksFor: ["team-home", "team-away"],
      views: {
        "team-home": failure(403, "results.official_selection_forbidden"),
        "team-away": failure(403, "results.official_selection_forbidden"),
      },
      canApproveResults: true,
      operatorSelection: {
        ...reviewCase(),
        selection: pendingSelection([]).selection,
        activeDispute: null,
        allowedActions: [],
      },
    });
    renderEncounter();
    expect(await screen.findByRole("region", { name: "Revisión de la organización" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Selección oficial" })).toBeNull();
  });
});
