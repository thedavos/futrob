import { useLocation } from "@tanstack/react-router";
import {
  encounterDetailSearchSchema,
  encounterListReturn,
} from "@/modules/results/presentation/encounter-list-return.ts";
import { previewEncounter, assignmentsOf } from "@futrob/sdk";
import type {
  OfficialSelectionViewDto,
  EncounterViewDto,
  OfficialSelectionProposalDto,
} from "@futrob/api-contracts";
import { EncounterPageView } from "@/modules/results/presentation/encounter-page.tsx";
import {
  encounterView,
  m1,
  m2,
  m3,
  readyCandidates,
} from "@/modules/results/presentation/encounter-page.fixtures.ts";
import {
  approvedSelection,
  pendingSelection,
  disputeCase,
  disputeReason,
  noSelection,
  reviewCase,
  resolvedByApproval,
  administrativeApproval,
  returnedToSelection,
} from "@/modules/results/presentation/official-selection.fixtures.ts";
import {
  manualCandidate,
  manualList,
} from "@/modules/results/presentation/manual-results.fixtures.ts";
import type { TeamSelectionState } from "@/modules/results/presentation/team-selection-section.tsx";
import type { DisputeReviewState } from "@/modules/results/presentation/dispute-review-section.tsx";
import type { ManualResultsState } from "@/modules/results/presentation/manual-results-queries.ts";
import {
  captainCreation,
  noCreation,
  openScheduleChange,
} from "@/modules/scheduling/presentation/schedule-changes.fixtures.ts";
import type { ScheduleChangesState } from "@/modules/scheduling/presentation/schedule-changes-section.tsx";
import { useFlow, type League } from "./session.tsx";
import { swissFixture } from "@/modules/scheduling/presentation/competition-fixture.fixtures.ts";
import { leagueFixture } from "@/modules/scheduling/presentation/fixture-calendar.fixtures.ts";
import { overviewEncounters } from "@/modules/competitions/presentation/overview/competition-overview.fixtures.ts";

const matches = [m1, m2, m3];
// Keep the redaction and literal HTML example in the component stories.
const flowReason =
  "El segundo partido fue un amistoso. El encuentro oficial se disputó a las 20:40 y tenemos capturas que lo demuestran.";
function flowDispute(dispute: OfficialSelectionViewDto["disputes"][number]) {
  return dispute.openedReason === disputeReason
    ? { ...dispute, openedReason: flowReason }
    : dispute;
}

const read = (view: OfficialSelectionViewDto) =>
  ({
    kind: "ready",
    view: {
      ...view,
      activeDispute: view.activeDispute && flowDispute(view.activeDispute),
      disputes: view.disputes.map(flowDispute),
      actions: view.actions.map((action) =>
        action.reason === disputeReason ? { ...action, reason: flowReason } : action,
      ),
    },
    refreshing: false,
    refreshFailed: false,
    refresh: () => undefined,
  }) as const;
const updatedAt = Date.parse("2026-09-17T03:00:00Z");

function useSchedule(): ScheduleChangesState {
  const {
    league: { scheduleChange: request, games },
    update,
  } = useFlow();
  const creation = captainCreation();
  const proposal = (
    wall: { year: number; month: number; day: number; hour: number; minute: number },
    reason: string,
  ) => ({
    ...openScheduleChange().proposals[0]!,
    proposedStartAt: new Date(
      Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour + 5, wall.minute),
    ).toISOString(),
    reason,
  });
  function close(status: "accepted" | "rejected" | "resolved_by_organizer") {
    if (request)
      update({
        scheduleChange: { ...request, status, allowedActions: [], respondAs: null },
        ...(status === "accepted" && { kickoff: request.proposals.at(-1)!.proposedStartAt }),
      });
  }
  return {
    kind: "ready",
    requests: request ? [request] : [],
    creation:
      request?.status === "open"
        ? noCreation
        : { ...creation, scopes: creation.scopes.slice(0, games + 1) },
    refreshing: false,
    refreshFailed: false,
    refresh: () => undefined,
    commands: {
      create: async (body) => {
        const next = openScheduleChange({
          scope: body.scope,
          proposals: [proposal(body.proposedWallTime, body.reason)],
        });
        update({ scheduleChange: next });
        return next;
      },
      accept: async () => close("accepted"),
      reject: async () => close("rejected"),
      resolve: async () => close("resolved_by_organizer"),
      counter: async (_, body) => {
        if (!request) return;
        const id = "proposal-" + (request.version + 1);
        update({
          scheduleChange: {
            ...request,
            version: request.version + 1,
            currentProposalId: id,
            proposals: [
              ...request.proposals,
              {
                ...proposal(body.proposedWallTime, body.reason),
                id,
                proposedByTeamId: body.teamId,
              },
            ],
            respondAs: {
              authority: "rival_team",
              teamId: body.teamId === "team-away" ? "team-home" : "team-away",
            },
          },
        });
      },
    },
  };
}

/** Carry the clicked fixture into the web match center instead of showing the default pairing. */
function fromCalendar(path: string, l: League): Partial<EncounterViewDto> | undefined {
  const id = decodeURIComponent(path.split("/").at(-1) ?? "");
  const list = overviewEncounters.encounters.find((game) => game.encounterId === id);
  if (list)
    return {
      encounterId: id,
      home: { ...list.home, externalClub: null },
      away: { ...list.away, externalClub: null },
      round: list.round,
      scheduledStartAt: list.scheduledStartAt,
      score: list.score,
      officialMatchCount: list.officialMatchCount,
      resolutionMode: list.resolutionMode,
    };
  const swiss = path.includes("/season/");
  const data = swiss ? swissFixture : leagueFixture;
  const fixture = (swiss ? l.swiss : l.calendar) ?? data.fixture;
  if (!fixture) return;
  const team = (teamId: string) => ({
    teamId,
    name: data.teams.find((row) => row.teamId === teamId)?.name ?? teamId,
    externalClub: null,
  });
  for (const stage of fixture.stages)
    for (const round of stage.rounds) {
      const game = round.encounters.find((row) => row.id === id);
      if (!game || game.home.kind !== "team" || game.away.kind !== "team") continue;
      return {
        encounterId: id,
        round: { number: round.number, total: stage.rounds.length },
        home: team(game.home.teamId),
        away: team(game.away.teamId),
        competition: {
          id: fixture.competitionId,
          name: l.name,
          organizationId: "org-story",
          timeZone: fixture.timeZone,
        },
        scheduledStartAt: game.scheduledStartAt,
        officialMatchCount: game.officialMatchCount,
      };
    }
}

function withProposals(
  view: OfficialSelectionViewDto,
  proposals: OfficialSelectionProposalDto[],
): OfficialSelectionViewDto {
  return {
    ...view,
    proposals,
    selection: view.selection && {
      ...view.selection,
      currentProposalId: proposals.at(-1)?.id ?? null,
    },
  };
}

export function Match({ path }: { path: string }) {
  const { league: l, update, profile } = useFlow();
  const schedule = useSchedule();
  const search = useLocation({ select: (loc) => loc.search });
  const listReturn = encounterListReturn(encounterDetailSearchSchema.parse(search));
  const { seed, synced } = l;
  const linked = fromCalendar(path, l);
  const selection =
    path.endsWith("/dispute-1") && l.decision === "open" ? disputeCase() : l.selection;
  const manual = l.source === "manual";
  const operator =
    manual || (profile === "Organizer" && seed !== "new") || l.decision === "dispute";
  const rival = l.decision === "pending";
  const count = linked?.officialMatchCount ?? l.games;
  const single = count === 1;
  const base = encounterView();
  const side = rival ? "away" : "home";
  const view = encounterView({
    competition: { ...base.competition, name: l.name, organizationId: "org-story" },
    scheduledStartAt: l.kickoff,
    ...(l.decision === "official" && {
      score: l.proposal,
      approvedResultId: selection.approvedResultId,
    }),
    ...linked,
    officialMatches: base.officialMatches
      .slice(0, count)
      .map((slot) =>
        slot.officialSlot === 1
          ? { ...slot, scheduledStartAt: linked?.scheduledStartAt ?? l.kickoff }
          : slot,
      ),
    ...(single && {
      officialMatchCount: 1,
      resolutionMode: "independent_matches",
    }),
    ...(manual && {
      home: { ...base.home, externalClub: null },
      away: { ...base.away, externalClub: null },
    }),
  });
  function scores(slots: OfficialSelectionProposalDto["slots"]) {
    return previewEncounter(view, matches, assignmentsOf(slots)).slots.flatMap((row) =>
      row.kind === "scored" ? [{ homeGoals: row.score.home, awayGoals: row.score.away }] : [],
    );
  }
  function publish(next: OfficialSelectionViewDto, proposal = l.proposal) {
    update(
      {
        selection: next,
        decision: "official",
        home: view.home.name,
        away: view.away.name,
        proposal,
      },
      { action: "results.approved", reason: "Resultado oficial" },
    );
  }
  const team: TeamSelectionState = {
    kind: "visible",
    acting: { side, sides: [side], choose: () => undefined },
    read: {
      ...read(selection),
      submit: async ({ intent }) => {
        if (intent.kind === "propose") {
          const next = pendingSelection([
            "confirm",
            "reject",
            "open_dispute",
            "propose_alternative",
          ]);
          next.proposals = next.proposals.map((row) => ({ ...row, slots: [...intent.selections] }));
          const proposal = scores([...intent.selections]);
          update(
            { selection: next, proposal, decision: "pending" },
            { action: "results.proposed", reason: "Propuesta enviada" },
          );
        } else if (intent.kind === "confirm") {
          publish({ ...approvedSelection(), proposals: selection.proposals });
        } else {
          const next = disputeCase();
          const alternative =
            intent.kind === "propose_alternative"
              ? [{ ...next.proposals[1]!, slots: [...intent.selections] }]
              : [];
          update(
            {
              selection: withProposals(next, [...selection.proposals, ...alternative]),
              decision: "dispute",
            },
            { action: "results.dispute_opened", reason: "Disputa abierta" },
          );
        }
        return { ok: true };
      },
    },
  };
  const review: DisputeReviewState = {
    kind: "visible",
    read: {
      ...read(selection),
      submit: async ({ intent }) => {
        switch (intent.kind) {
          case "review_dispute":
            update({ selection: withProposals(reviewCase(), selection.proposals) });
            break;
          case "approve_proposal":
            {
              const chosen = selection.proposals.find((row) => row.id === intent.proposalId);
              if (chosen)
                publish(
                  { ...resolvedByApproval(chosen), proposals: selection.proposals },
                  scores(chosen.slots),
                );
            }
            break;
          case "return_to_selection":
            update({ selection: returnedToSelection(), decision: "open" });
            break;
          case "record_administrative_result":
            publish(
              administrativeApproval(),
              intent.request.slots.flatMap((row) =>
                row.source === "administrative"
                  ? [{ homeGoals: row.homeGoals, awayGoals: row.awayGoals }]
                  : [],
              ),
            );
            break;
        }
        return { ok: true };
      },
    },
    voidResult: async () => update({ selection: noSelection(), decision: "open", proposal: [] }),
  };
  const capture: ManualResultsState = {
    read: {
      kind: "ready",
      data: manualList({ candidates: l.captured }),
      updatedAt,
      refreshing: false,
      refreshFailed: false,
      refresh: () => undefined,
    },
    capture: async ({ slots, actingTeamId }) => {
      const candidates = slots.map((slot) =>
        manualCandidate(
          "typed-" + l.captured.length + "-" + slot.officialSlot,
          slot.officialSlot,
          [slot.homeGoals, slot.awayGoals],
          { capturedByTeamId: actingTeamId ?? null, players: slot.players ?? [] },
        ),
      );
      update({
        captured: [...candidates, ...l.captured],
        proposal: slots.map(({ homeGoals, awayGoals }) => ({ homeGoals, awayGoals })),
      });
      return { ok: true, candidates };
    },
  };
  return (
    <EncounterPageView
      key={operator ? "operator" : side}
      organizationId="org-story"
      competitionId={path.includes("/season/") ? "season" : "competition-1"}
      listReturn={listReturn}
      encounter={l.denied ? { kind: "forbidden" } : { kind: "ready", view }}
      candidates={
        linked
          ? { kind: "forbidden" }
          : {
              kind: "ready",
              data: readyCandidates(synced ? matches : []),
              updatedAt,
              refreshing: false,
              refreshFailed: false,
              refresh: () => undefined,
              sync: {
                organizationId: "org-story",
                requesting: false,
                failure: null,
                request: () => update({ synced: true }),
                status:
                  seed === "error" && !synced
                    ? {
                        state: "failed",
                        lastCompletedAt: "2026-09-17T03:00:00Z",
                        lastErrorCode: "game_data.provider_unavailable",
                        cooldownUntil: null,
                      }
                    : { state: "idle" },
              },
            }
      }
      manualResults={manual ? capture : undefined}
      teamSelection={operator || linked || profile === "Player" ? undefined : team}
      disputeReview={operator && !linked ? review : undefined}
      scheduleChanges={linked || profile === "Player" ? undefined : schedule}
    />
  );
}
