import { useRouter } from "../../../test/expo-router";
import { matchCenterFixtures as fx } from "@futrob/sdk/testing";
import { createMobileQueryClient } from "@/modules/query/create-query-client";
import { mockAppState } from "../../../test/app-state";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  EncounterViewDto,
  ListScheduleChangeRequestsResponse,
  ScheduleChangeRequestDto,
} from "@futrob/api-contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { clearSession, saveSession } from "@/modules/identity/session-store";
import { installFakeApi, type FakeRoute } from "../../../test/fake-api";
import { cleanupApp, renderApp } from "../../../test/render-app";

const ROUTE = "/orgs/org-1/competitions/competition-liga/encounters/encounter-1";
const REQUESTS = "/encounters/encounter-1/schedule-change-requests";
const PROPOSAL = `${REQUESTS}/request-1/proposals/proposal-1`;

const view: EncounterViewDto = {
  encounterId: "encounter-1",
  competition: {
    id: "competition-liga",
    organizationId: "org-1",
    name: "Liga Futrob",
    timeZone: "America/Lima",
  },
  round: { number: 4, total: 10 },
  scheduledStartAt: "2026-12-05T01:00:00.000Z",
  officialMatchCount: 1,
  home: { teamId: "team-cuervos", name: "Cuervos FC1", externalClub: null },
  away: { teamId: "team-tigres", name: "Tigres FC", externalClub: null },
  resolutionMode: "independent_matches",
  officialMatches: [{ officialSlot: 1, scheduledStartAt: "2026-12-05T01:00:00.000Z" }],
  score: null,
  administrativeDecision: null,
  officialSlotSources: [],
};

/** Cuervos proposed a new date; the reader answers for Tigres. */
function openRequest(overrides: Partial<ScheduleChangeRequestDto> = {}): ScheduleChangeRequestDto {
  return {
    id: "request-1",
    organizationId: "org-1",
    competitionId: "competition-liga",
    encounterId: "encounter-1",
    requestingTeamId: "team-cuervos",
    initiatedByActorId: "actor-cuervos",
    scope: { type: "entire_encounter" },
    status: "open",
    version: 1,
    currentProposalId: "proposal-1",
    proposals: [
      {
        id: "proposal-1",
        proposedStartAt: "2026-12-06T01:00:00.000Z",
        proposedByActorId: "actor-cuervos",
        proposedByTeamId: "team-cuervos",
        reason: "Medio equipo de viaje",
        createdAt: "2026-11-30T15:00:00.000Z",
        responseDeadline: "2026-12-01T15:00:00.000Z",
      },
    ],
    decisions: [],
    actions: [],
    allowedActions: ["accept", "reject", "counter"],
    respondAs: { authority: "rival_team", teamId: "team-tigres" },
    blockedActions: [],
    application: null,
    createdAt: "2026-11-30T15:00:00.000Z",
    updatedAt: "2026-11-30T15:00:00.000Z",
    ...overrides,
  };
}

function counteredByTigres(
  request: ScheduleChangeRequestDto,
  actorId: string,
): ScheduleChangeRequestDto {
  const next = {
    ...request.proposals[0]!,
    id: "proposal-2",
    proposedByTeamId: "team-tigres",
    proposedByActorId: actorId,
    proposedStartAt: "2026-12-11T02:30:00.000Z",
    reason: "Torneo local",
  };
  return {
    ...request,
    version: request.version + 1,
    currentProposalId: next.id,
    proposals: [...request.proposals, next],
  };
}

const NO_CREATION: ListScheduleChangeRequestsResponse["creation"] = {
  blockedReason: null,
  teams: [{ teamId: "team-tigres", blockedReason: null }],
  scopes: [
    {
      scope: { type: "entire_encounter" },
      currentStartAt: view.scheduledStartAt,
      blockedReason: "active_request_exists",
    },
  ],
};

const json = (data: unknown) => () => Response.json(data);

function encounterApi(list: ListScheduleChangeRequestsResponse, extra: Record<string, FakeRoute>) {
  const state = { list };
  const sent: { path: string; body: Record<string, unknown> }[] = [];
  const command =
    (path: string, after: (body: Record<string, unknown>) => ListScheduleChangeRequestsResponse) =>
    (_url: URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      sent.push({ path, body });
      state.list = after(body);
      return Response.json(
        init?.method === "POST" && path === REQUESTS
          ? state.list.requests[0]
          : { request: state.list.requests[0], replayed: false },
      );
    };
  const api = installFakeApi({
    "/identity/onboarding": json({
      completed: true,
      completedAt: "2026-09-01T00:00:00.000Z",
      version: 1,
      path: "player",
      currentStep: null,
    }),
    "/identity/account/deletion": json({ deletion: { status: "active" }, blockers: [] }),
    "/organizations/post-auth-destination": json({
      destination: { kind: "personal" },
      memberships: [],
    }),
    "/organizations/org-1/encounters/encounter-1": json(view),
    // The Match Center shares the route; this reader holds no selection or approval access.
    "/encounters/encounter-1/candidates": json({
      status: "ready",
      window: { from: "2026-12-04T23:00:00.000Z", to: "2026-12-05T04:00:00.000Z" },
      candidates: [],
    }),
    "/authorization/effective-access/batch": (_url, init) => fx.accessBatch(init),
    "/authorization/effective-access": (url) =>
      Response.json({
        actorId: "actor-tigres",
        scope: { organizationId: "org-1" },
        roles: [],
        permissions: [
          {
            permission: url.searchParams.get("permissions") ?? "",
            allowed:
              url.searchParams.get("permissions") === "encounters.read" &&
              url.searchParams.has("encounterId"),
            decidedAt: "organization",
          },
        ],
      }),
    [REQUESTS]: (url, init) =>
      init?.method === "POST" ? extra[REQUESTS]!(url, init) : Response.json(state.list),
    ...Object.fromEntries(Object.entries(extra).filter(([path]) => path !== REQUESTS)),
  });
  return { api, state, sent, command };
}

beforeEach(async () => {
  await saveSession({
    token: "session-token",
    user: { id: "actor-tigres", name: "Capi", email: "capi@example.com" },
  });
});

afterEach(async () => {
  cleanupApp();
  await clearSession();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("rescheduling on the Encounter route", () => {
  it.each(["player", "captain"])(
    "shows the schedule in %s mode and only accepts a proposal in the captain view",
    async (mode) => {
      const harness = encounterApi({ requests: [openRequest()], creation: NO_CREATION }, {});
      harness.api.routes[`${PROPOSAL}/accept`] = harness.command(`${PROPOSAL}/accept`, () => ({
        creation: NO_CREATION,
        requests: [
          openRequest({
            status: "accepted",
            version: 2,
            allowedActions: [],
            respondAs: null,
            blockedActions: [{ action: "accept", reason: "request_closed" }],
            application: {
              id: "application-1",
              proposalId: "proposal-1",
              requestVersion: 2,
              previousEncounterStartAt: view.scheduledStartAt,
              appliedEncounterStartAt: "2026-12-06T01:00:00.000Z",
              slots: [
                {
                  officialSlot: 1,
                  previousStartAt: view.scheduledStartAt,
                  appliedStartAt: "2026-12-06T01:00:00.000Z",
                },
              ],
              appliedAt: "2026-11-30T16:00:00.000Z",
              appliedByActorId: "actor-tigres",
            },
          }),
        ],
      }));
      const user = userEvent.setup();
      const list = vi.fn(() =>
        Response.json({
          competition: view.competition,
          encounters: [
            {
              encounterId: view.encounterId,
              round: {
                id: "round-4",
                number: 4,
                total: 10,
                stage: { id: "stage-1", kind: "league", order: 1 },
              },
              scheduledStartAt:
                harness.state.list.requests[0]?.application?.appliedEncounterStartAt ??
                view.scheduledStartAt,
              officialMatchCount: 1,
              resolutionMode: view.resolutionMode,
              home: view.home,
              away: view.away,
              status: "awaiting_result",
              score: null,
              administrativeKind: null,
            },
          ],
        }),
      );
      harness.api.routes["/organizations/org-1/competitions/competition-liga/encounters"] = list;
      const access = harness.api.routes["/authorization/effective-access"]!;
      harness.api.routes["/authorization/effective-access"] = (url, init) =>
        url.searchParams.has("encounterId")
          ? access(url, init)
          : Response.json({
              actorId: "actor-tigres",
              scope: { organizationId: "org-1", competitionId: "competition-liga" },
              roles: [],
              permissions: [
                { permission: "competitions.read", allowed: true, decidedAt: "competition" },
              ],
            });
      renderApp("/orgs/org-1/competitions/competition-liga/fixture", {
        queryClient: createMobileQueryClient(),
      });
      const row = await screen.findByRole("button", { name: /Cuervos FC1 vs Tigres FC/ });
      expect(screen.getByText(/4 dic 2026, 20:00/)).toBeTruthy();
      if (mode === "player") await user.click(row);
      else act(() => useRouter().push(ROUTE));

      expect(
        await screen.findByRole("heading", { name: "Cuervos FC1 VS Tigres FC" }),
      ).toBeInTheDocument();
      if (mode === "player") {
        expect(screen.queryByRole("button", { name: "Aceptar" })).toBeNull();
        expect(screen.queryByText("Respondes como Tigres FC")).toBeNull();
        await user.click(screen.getByRole("button", { name: "Volver" }));
        expect(await screen.findByText(/4 dic 2026, 20:00/)).toBeInTheDocument();
        expect(harness.sent).toEqual([]);
        return;
      }
      expect(await screen.findByText("Respondes como Tigres FC")).toBeInTheDocument();
      // The active request blocks a second one, as on web.
      expect(screen.queryByRole("button", { name: "Solicitar reprogramación" })).toBeNull();
      expect(
        screen.getByText("Ya hay una solicitud activa que incluye este horario."),
      ).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Aceptar" }));
      const dialog = screen.getByRole("dialog", { name: "Aceptar la propuesta" });
      await user.click(within(dialog).getByRole("button", { name: "Confirmar aceptación" }));

      expect(
        await screen.findByText(
          "Aceptación registrada. El estado de la solicitud indica si el horario ya cambió.",
        ),
      ).toBeInTheDocument();
      expect(await screen.findByText("Horario aplicado por consentimiento")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Aceptar" })).toBeNull();
      expect(harness.sent).toEqual([
        {
          path: `${PROPOSAL}/accept`,
          body: {
            expectedVersion: 1,
            responder: { authority: "rival_team", teamId: "team-tigres" },
            commandKey: expect.any(String),
          },
        },
      ]);
      await user.click(screen.getByRole("button", { name: "Volver" }));
      await screen.findByRole("button", { name: /Cuervos FC1 vs Tigres FC/ });
      expect(await screen.findByText(/5 dic 2026, 20:00/)).toBeTruthy();
      expect(list).toHaveBeenCalledTimes(2);
    },
  );

  it("sends a new request on the competition's wall clock after reauthorization", async () => {
    const appState = mockAppState();
    const creation: ListScheduleChangeRequestsResponse["creation"] = {
      blockedReason: null,
      teams: [{ teamId: "team-tigres", blockedReason: null }],
      scopes: [
        {
          scope: { type: "entire_encounter" },
          currentStartAt: view.scheduledStartAt,
          blockedReason: null,
        },
      ],
    };
    const harness = encounterApi({ requests: [], creation }, {});
    harness.api.routes[REQUESTS] = (url, init) =>
      init?.method === "POST"
        ? harness.command(REQUESTS, () => ({
            creation: NO_CREATION,
            requests: [openRequest({ requestingTeamId: "team-tigres" })],
          }))(url, init)
        : Response.json(harness.state.list);
    const user = userEvent.setup();
    renderApp(ROUTE);

    expect(await screen.findByText("Sin solicitudes de reprogramación")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Solicitar reprogramación" }));
    const dialog = screen.getByRole("dialog", { name: "Nueva solicitud de reprogramación" });
    await user.type(within(dialog).getByLabelText("Fecha"), "2026-12-10");
    await user.type(within(dialog).getByLabelText("Hora"), "21:30");
    await user.type(within(dialog).getByLabelText("Motivo para el rival"), "Torneo local");
    await act(async () => appState("background"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText("Sin solicitudes de reprogramación")).toBeNull();
    await act(async () => appState("active"));
    const resumed = within(await screen.findByRole("dialog"));
    expect(resumed.getByLabelText("Motivo para el rival")).toHaveProperty("value", "Torneo local");
    await user.click(resumed.getByRole("button", { name: "Enviar solicitud" }));

    expect(
      await screen.findByText("Solicitud enviada. El horario no cambia hasta que el rival acepte."),
    ).toBeInTheDocument();
    expect(harness.sent).toEqual([
      {
        path: REQUESTS,
        body: {
          requestingTeamId: "team-tigres",
          scope: { type: "entire_encounter" },
          proposedWallTime: { year: 2026, month: 12, day: 10, hour: 21, minute: 30, second: 0 },
          reason: "Torneo local",
          timeZone: "America/Lima",
          idempotencyKey: expect.any(String),
        },
      },
    ]);

    harness.state.list = {
      creation,
      requests: [
        openRequest({ status: "accepted", version: 2, allowedActions: [], respondAs: null }),
      ],
    };
    await user.click(screen.getByRole("button", { name: "Actualizar reprogramaciones" }));
    await screen.findByText("Horario aplicado por consentimiento");
    expect(screen.queryByText(/Solicitud enviada/)).toBeNull();
  });

  it("shows a disabled request with a reason when the result protects all kickoffs", async () => {
    const api = encounterApi(
      {
        requests: [],
        creation: {
          ...NO_CREATION,
          scopes: NO_CREATION.scopes.map((option) => ({
            ...option,
            blockedReason: "result_protected",
          })),
        },
      },
      {},
    );
    renderApp(ROUTE);
    await screen.findByText(/Hay una selección de resultados protegida/);
    const trigger = screen.getByRole("button", { name: "Solicitar reprogramación" });
    expect(trigger).toBeDisabled();
    trigger.click();
    expect(screen.queryByText("Nueva solicitud de reprogramación")).toBeNull();
    expect(api.sent).toEqual([]);
  });

  it("offers no command to a reader the server does not allow", async () => {
    encounterApi(
      {
        creation: { blockedReason: "permission", teams: [], scopes: [] },
        requests: [
          openRequest({
            allowedActions: [],
            respondAs: null,
            blockedActions: [
              { action: "accept", reason: "permission" },
              { action: "counter", reason: "permission" },
            ],
          }),
        ],
      },
      {},
    );
    renderApp(ROUTE);

    expect(
      await screen.findByText(
        "Solo el capitán rival o el organizador pueden responder a esta propuesta.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Solo el capitán de un equipo de este enfrentamiento puede solicitar una reprogramación.",
      ),
    ).toBeInTheDocument();
    for (const name of ["Aceptar", "Rechazar", "Contraproponer", "Solicitar reprogramación"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
  });

  it("lets the organizer resolve an escalated request", async () => {
    const escalated = openRequest({
      status: "escalated",
      allowedActions: ["resolve"],
      respondAs: null,
      blockedActions: [{ action: "accept", reason: "response_window_closed" }],
    });
    const harness = encounterApi({ requests: [escalated], creation: NO_CREATION }, {});
    const resolvePath = `${REQUESTS}/request-1/resolve`;
    harness.api.routes[resolvePath] = harness.command(resolvePath, () => ({
      creation: NO_CREATION,
      requests: [{ ...escalated, status: "resolved_by_organizer", allowedActions: [], version: 2 }],
    }));
    const user = userEvent.setup();
    renderApp(ROUTE);

    expect(await screen.findByText("Escalada al organizador")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Resolver solicitud escalada" }));
    const dialog = screen.getByRole("dialog", { name: "Resolver solicitud escalada" });
    await user.click(within(dialog).getByRole("radio", { name: "Conservar horario" }));
    await user.type(within(dialog).getByLabelText("Motivo de la resolución"), "Sin acuerdo");
    await user.click(within(dialog).getByRole("button", { name: "Guardar resolución" }));

    expect(await screen.findByText("Resuelta por el organizador")).toBeInTheDocument();
    expect(harness.sent).toEqual([
      {
        path: resolvePath,
        body: {
          proposalId: "proposal-1",
          expectedVersion: 1,
          commandKey: expect.any(String),
          resolution: { outcome: "schedule_kept", reason: "Sin acuerdo" },
        },
      },
    ]);
  });

  it("keeps a captain's counterproposal when only the organizer role is lost", async () => {
    const appState = mockAppState();
    const team = { authority: "rival_team", teamId: "team-tigres" } as const;
    const request = openRequest({
      version: 2,
      decisions: [
        {
          id: "consent-1",
          proposalId: "proposal-1",
          requestVersion: 1,
          kind: "consent",
          responder: team,
          actorId: "other-captain",
          reason: null,
          createdAt: "2026-11-30T16:00:00.000Z",
        },
      ],
      respondAs: { authority: "organizer" },
    });
    const harness = encounterApi({ requests: [request], creation: NO_CREATION }, {});
    const path = `${PROPOSAL}/counter`;
    harness.api.routes[path] = harness.command(path, () => ({
      creation: NO_CREATION,
      requests: [
        { ...counteredByTigres(request, "actor-tigres"), allowedActions: [], respondAs: null },
      ],
    }));
    const user = userEvent.setup();
    renderApp(ROUTE);
    await user.click(await screen.findByRole("button", { name: "Contraproponer" }));
    const form = within(screen.getByRole("dialog"));
    await user.type(form.getByLabelText("Fecha"), "2026-12-10");
    await user.type(form.getByLabelText("Hora"), "21:30");
    await user.type(form.getByLabelText("Motivo de la contrapropuesta"), "Torneo local");
    await act(async () => appState("background"));
    expect(screen.queryByRole("dialog")).toBeNull();
    harness.state.list = {
      creation: NO_CREATION,
      requests: [
        {
          ...request,
          respondAs: team,
          allowedActions: ["reject", "counter"],
          blockedActions: [{ action: "accept", reason: "already_consented" }],
        },
      ],
    };
    await act(async () => appState("active"));
    await screen.findByText("Respondes como Tigres FC");
    const resumed = within(screen.getByRole("dialog"));
    expect(resumed.getByText("Contrapropones como Tigres FC")).toBeTruthy();
    expect(harness.sent).toEqual([]);
    await user.click(resumed.getByRole("button", { name: "Enviar contrapropuesta" }));
    await screen.findByText(/Contrapropuesta enviada/);
    expect(harness.sent).toEqual([
      {
        path,
        body: {
          teamId: "team-tigres",
          expectedVersion: 2,
          reason: "Torneo local",
          timeZone: "America/Lima",
          proposedWallTime: { year: 2026, month: 12, day: 10, hour: 21, minute: 30, second: 0 },
          commandKey: expect.any(String),
        },
      },
    ]);
  });

  it("drops a counterproposal when the rival team changes even if counter is still offered", async () => {
    const appState = mockAppState();
    const request = openRequest({ respondAs: { authority: "organizer" } });
    const harness = encounterApi({ requests: [request], creation: NO_CREATION }, {});
    const user = userEvent.setup();
    renderApp(ROUTE);
    await user.click(await screen.findByRole("button", { name: "Contraproponer" }));
    await user.type(screen.getByLabelText("Motivo de la contrapropuesta"), "Private");
    await act(async () => appState("background"));
    harness.state.list = {
      creation: { ...NO_CREATION, teams: [{ teamId: "team-cuervos", blockedReason: null }] },
      requests: [counteredByTigres(request, "other-captain")],
    };
    await act(async () => appState("active"));
    const counter = await screen.findByRole("button", { name: "Contraproponer" });
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(counter);
    expect(screen.getByLabelText("Motivo de la contrapropuesta")).toHaveProperty("value", "");
    expect(harness.sent).toEqual([]);
  });

  it("restores an authorized reply but discards it when responding is revoked", async () => {
    const appState = mockAppState();
    const initial = { requests: [openRequest()], creation: NO_CREATION };
    const harness = encounterApi(initial, {});
    const user = userEvent.setup();
    renderApp(ROUTE);
    const reject = () => screen.findByRole("button", { name: "Rechazar" });
    const reason = () => screen.getByLabelText("Motivo (opcional)");
    await user.click(await reject());
    await user.type(reason(), "Private reply");
    await act(async () => appState("background"));
    expect(screen.queryByRole("dialog")).toBeNull();
    await act(async () => appState("active"));
    await screen.findByRole("dialog");
    expect(reason()).toHaveProperty("value", "Private reply");
    await act(async () => appState("background"));
    harness.state.list = {
      creation: { blockedReason: "permission", teams: [], scopes: [] },
      requests: [
        openRequest({
          allowedActions: [],
          respondAs: null,
          blockedActions: [{ action: "reject", reason: "permission" }],
        }),
      ],
    };
    await act(async () => appState("active"));
    await screen.findByText(
      "Solo el capitán rival o el organizador pueden responder a esta propuesta.",
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    harness.state.list = initial;
    await user.click(screen.getByRole("button", { name: "Actualizar reprogramaciones" }));
    const restored = await reject();
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(restored);
    expect(reason()).toHaveProperty("value", "");
    expect(harness.sent).toEqual([]);
  });

  it("closes a stale answer and explains it after a version conflict", async () => {
    const harness = encounterApi({ requests: [openRequest()], creation: NO_CREATION }, {});
    harness.api.routes[`${PROPOSAL}/reject`] = () =>
      Response.json(
        {
          code: "scheduling.schedule_change_version_conflict",
          messageKey: "errors.scheduling.schedule_change_version_conflict",
        },
        { status: 409 },
      );
    const user = userEvent.setup();
    renderApp(ROUTE);

    await user.click(await screen.findByRole("button", { name: "Rechazar" }));
    const dialog = screen.getByRole("dialog", { name: "Rechazar la propuesta" });
    await user.click(within(dialog).getByRole("button", { name: "Confirmar rechazo" }));

    expect(
      await screen.findByText(
        "La propuesta cambió. Revisa la propuesta actual antes de responder.",
      ),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("rereads the Encounter with the history so the header shows the new schedule", async () => {
    const harness = encounterApi({ requests: [openRequest()], creation: NO_CREATION }, {});
    const user = userEvent.setup();
    renderApp(ROUTE);

    // The header and the official match both show the kickoff.
    expect(await screen.findAllByText("4 dic 2026, 20:00")).not.toHaveLength(0);

    // Another captain's acceptance moved the Encounter while this screen was open.
    const moved = "2026-12-06T01:00:00.000Z";
    harness.api.routes["/organizations/org-1/encounters/encounter-1"] = json({
      ...view,
      scheduledStartAt: moved,
      officialMatches: [{ officialSlot: 1, scheduledStartAt: moved }],
    });
    harness.state.list = { requests: [], creation: NO_CREATION };
    await user.click(await screen.findByRole("button", { name: "Actualizar reprogramaciones" }));

    expect(await screen.findAllByText("5 dic 2026, 20:00")).not.toHaveLength(0);
    expect(screen.queryAllByText("4 dic 2026, 20:00")).toHaveLength(0);
  });

  it("does not show an Encounter from another competition", async () => {
    encounterApi({ requests: [], creation: NO_CREATION }, {});
    renderApp("/orgs/org-1/competitions/other-competition/encounters/encounter-1");

    expect(await screen.findByText("Enfrentamiento no disponible")).toBeInTheDocument();
    expect(screen.queryByText("Reprogramaciones")).toBeNull();
  });
});
