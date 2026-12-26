import type {
  CaptureManualCandidatesRequest,
  EncounterCandidateDto,
  EncounterViewDto,
  ListManualCandidatesResponse,
  ManualCandidateDto,
  ManualPlayerLineDto,
} from "@futrob/api-contracts";
import {
  candidateKey,
  referenceKey,
  type AdministrativeInput,
  type OfficialSlot,
} from "@futrob/sdk";
import type { ManualCopy } from "./manual-copy";

/*
 * Results typed in by hand (ADR-0035). A capture is only a candidate, so it is read as one: the
 * same draft, proposal and review models that EA matches use then work without a second flow.
 */

const MAX_YELLOW_CARDS = 2;
const MAX_RED_CARDS = 1;

export type ManualStat = "goals" | "assists" | "yellowCards" | "redCards";
export const MANUAL_STATS: readonly ManualStat[] = ["goals", "assists", "yellowCards", "redCards"];

/** Raw text of each field; an empty statistic counts as none. */
export type ManualLineDraft = Readonly<Record<ManualStat, string>>;
export type ManualSlotDraft = {
  readonly home: string;
  readonly away: string;
  /** Players who took part, by profile. */
  readonly lines: Readonly<Record<string, ManualLineDraft>>;
};
export type ManualDraft = Readonly<Partial<Record<OfficialSlot, ManualSlotDraft>>>;

export type ManualDraftEvent =
  | {
      readonly type: "score";
      readonly slot: OfficialSlot;
      readonly side: "home" | "away";
      readonly text: string;
    }
  | { readonly type: "toggle_player"; readonly slot: OfficialSlot; readonly playerId: string }
  | {
      readonly type: "stat";
      readonly slot: OfficialSlot;
      readonly playerId: string;
      readonly stat: ManualStat;
      readonly text: string;
    }
  | { readonly type: "fill"; readonly candidates: readonly ManualCandidateDto[] };

const EMPTY_LINE = {
  goals: "",
  assists: "",
  yellowCards: "",
  redCards: "",
} satisfies ManualLineDraft;
export const EMPTY_MANUAL_SLOT: ManualSlotDraft = { home: "", away: "", lines: {} };

export function manualDraftReducer(draft: ManualDraft, event: ManualDraftEvent): ManualDraft {
  if (event.type === "fill") {
    return Object.fromEntries(
      event.candidates.map((candidate) => [candidate.officialSlot, slotDraftOf(candidate)]),
    );
  }
  const slot = draft[event.slot] ?? EMPTY_MANUAL_SLOT;
  const update = (next: Partial<ManualSlotDraft>) => ({
    ...draft,
    [event.slot]: { ...slot, ...next },
  });
  switch (event.type) {
    case "score":
      return update({ [event.side]: event.text });
    case "toggle_player": {
      const { [event.playerId]: line, ...others } = slot.lines;
      return update({ lines: line ? others : { ...others, [event.playerId]: EMPTY_LINE } });
    }
    case "stat": {
      const line = slot.lines[event.playerId] ?? EMPTY_LINE;
      return update({
        lines: { ...slot.lines, [event.playerId]: { ...line, [event.stat]: event.text } },
      });
    }
    default: {
      const exhaustive: never = event;
      return exhaustive;
    }
  }
}

function slotDraftOf(candidate: ManualCandidateDto): ManualSlotDraft {
  const text = (count: number) => (count === 0 ? "" : String(count));
  return {
    home: String(candidate.home.goals),
    away: String(candidate.away.goals),
    lines: Object.fromEntries(
      candidate.players.map((line) => [
        line.playerProfileId,
        {
          goals: text(line.goals),
          assists: text(line.assists),
          yellowCards: text(line.yellowCards),
          redCards: text(line.redCards),
        },
      ]),
    ),
  };
}

export type ManualIssue = {
  readonly slot: OfficialSlot;
  readonly kind: "score" | "stats" | "totals";
};
type CaptureSlots = CaptureManualCandidatesRequest["slots"];
export type ManualCheck =
  | { readonly ok: true; readonly slots: CaptureSlots }
  | { readonly ok: false; readonly issue: ManualIssue };

function count(text: string, max: number): number | null {
  const trimmed = text.trim();
  return /^\d{1,2}$/.test(trimmed) && Number(trimmed) <= max ? Number(trimmed) : null;
}

/** The slots a capture sends, or the first thing to fix. The server checks every rule again. */
export function buildManualSlots(
  draft: ManualDraft,
  form: Pick<ListManualCandidatesResponse, "slots" | "home" | "away" | "playerStatsEnabled">,
): ManualCheck {
  const slots: CaptureSlots = [];
  for (const { officialSlot } of form.slots) {
    const slot = draft[officialSlot] ?? EMPTY_MANUAL_SLOT;
    const issue = (kind: ManualIssue["kind"]) =>
      ({ ok: false, issue: { slot: officialSlot, kind } }) as const;
    const homeGoals = count(slot.home, 99);
    const awayGoals = count(slot.away, 99);
    if (homeGoals === null || awayGoals === null) return issue("score");
    if (!form.playerStatsEnabled) {
      slots.push({ officialSlot, homeGoals, awayGoals });
      continue;
    }
    const players: ManualPlayerLineDto[] = [];
    for (const side of ["home", "away"] as const) {
      const { teamId, roster } = form[side];
      const teamGoals = side === "home" ? homeGoals : awayGoals;
      const sum = { goals: 0, assists: 0 };
      for (const { playerProfileId } of roster) {
        const line = slot.lines[playerProfileId];
        if (!line) continue;
        const goals = count(line.goals || "0", 99);
        const assists = count(line.assists || "0", 99);
        const yellowCards = count(line.yellowCards || "0", MAX_YELLOW_CARDS);
        const redCards = count(line.redCards || "0", MAX_RED_CARDS);
        if (goals === null || assists === null || yellowCards === null || redCards === null)
          return issue("stats");
        // An assist needs a goal by somebody else.
        if (goals + assists > teamGoals) return issue("totals");
        sum.goals += goals;
        sum.assists += assists;
        players.push({ playerProfileId, teamId, goals, assists, yellowCards, redCards });
      }
      if (sum.goals > teamGoals || sum.assists > teamGoals) return issue("totals");
    }
    slots.push({ officialSlot, homeGoals, awayGoals, players });
  }
  return { ok: true, slots };
}

/** When the last slot starts, if any had not started at `now`: a capture needs all of them. */
export function manualCaptureOpensAt(
  slots: ListManualCandidatesResponse["slots"],
  now: number,
): string | null {
  const latest = slots
    .map((slot) => slot.scheduledStartAt)
    .filter((start) => Date.parse(start) > now)
    .sort((a, b) => Date.parse(b) - Date.parse(a))[0];
  return latest ?? null;
}

/** The scores a new capture can start from: the pending proposal, else the latest typed in. */
export function manualStartingPoint(
  data: ListManualCandidatesResponse,
  proposed: Readonly<Record<OfficialSlot, string | null>>,
): readonly ManualCandidateDto[] | null {
  const found = data.slots.flatMap(({ officialSlot }) => {
    const own = data.candidates.filter((entry) => entry.officialSlot === officialSlot);
    const pending = own.find((entry) => referenceKey(entry.reference) === proposed[officialSlot]);
    return pending ?? own[0] ?? [];
  });
  return found.length === data.slots.length ? found : null;
}

/** A capture as the candidate the shared models read, with each Team standing for its club. */
export function manualCandidateOf(candidate: ManualCandidateDto): EncounterCandidateDto {
  const team = (side: ManualCandidateDto["home"]) => ({
    externalClubId: side.teamId,
    name: side.name,
    goals: side.goals,
    imageUrl: null,
  });
  return {
    reference: candidate.reference,
    occurredAt: candidate.occurredAt,
    home: team(candidate.home),
    away: team(candidate.away),
    game: { edition: "manual", platform: "manual", mode: "manual" },
    metadata: {
      durationSeconds: null,
      wasDisconnected: false,
      winnerByForfeit: false,
      completeness: "complete",
    },
    playerObservationCount: candidate.players.length,
  };
}

/** Linked EA clubs play no part in a manual competition, so its Teams orient the scores. */
export function manualViewOf(view: EncounterViewDto): EncounterViewDto {
  const side = (team: EncounterViewDto["home"]) => ({
    ...team,
    externalClub: {
      providerKey: "manual" as const,
      externalClubId: team.teamId,
      name: team.name,
      platform: "manual",
      gameEdition: "manual",
      imageUrl: null,
    },
  });
  return { ...view, home: side(view.home), away: side(view.away) };
}

/** Scores an operator just typed in, on their way to the administrative result dialog. */
export type ManualSeed = {
  readonly key: string;
  readonly slots: AdministrativeInput["slots"];
  readonly caption: string;
  readonly clear: () => void;
};

export function manualSeedSlots(
  candidates: readonly ManualCandidateDto[],
): AdministrativeInput["slots"] {
  return candidates.map((candidate) => ({
    officialSlot: candidate.officialSlot,
    source: "provider",
    homeGoals: "",
    awayGoals: "",
    providerExternalId: candidate.reference.externalId,
  }));
}

type Roster = ListManualCandidatesResponse["home"]["roster"];

/** Players without a game account are told apart by their place in the roster. */
export function manualPlayerName(roster: Roster, playerId: string, copy: ManualCopy): string {
  const index = roster.findIndex((player) => player.playerProfileId === playerId);
  if (index < 0) return copy.playerGone;
  return roster[index]?.displayName ?? copy.playerUnnamed(index + 1);
}

/** What a typed-in score shows next to it, where an EA match shows its reference. */
export type ManualEvidence = {
  readonly slotOf: (candidate: EncounterCandidateDto) => OfficialSlot | null;
  readonly source: (candidate: EncounterCandidateDto) => string;
  /** One line per Team with recorded players. */
  readonly players: (candidate: EncounterCandidateDto) => readonly string[];
};

export function manualEvidence(
  data: ListManualCandidatesResponse,
  copy: ManualCopy,
  at: (iso: string) => string,
): ManualEvidence {
  const byKey = new Map(data.candidates.map((entry) => [referenceKey(entry.reference), entry]));
  const find = (candidate: EncounterCandidateDto) => byKey.get(candidateKey(candidate));
  return {
    slotOf: (candidate) => find(candidate)?.officialSlot ?? null,
    source: (candidate) => {
      const entry = find(candidate);
      if (!entry) return copy.typedIn;
      const team = [entry.home, entry.away].find((side) => side.teamId === entry.capturedByTeamId);
      return copy.capturedBy(team?.name ?? copy.organization, at(entry.capturedAt));
    },
    players: (candidate) => {
      const entry = find(candidate);
      if (!entry) return [];
      return (["home", "away"] as const).flatMap((side) => {
        const { teamId, name, roster } = data[side];
        const lines = entry.players.filter((line) => line.teamId === teamId);
        if (lines.length === 0) return [];
        const players = lines.map((line) => {
          const stats = MANUAL_STATS.filter((stat) => line[stat] > 0).map((stat) =>
            copy.statCount[stat](line[stat]),
          );
          return `${manualPlayerName(roster, line.playerProfileId, copy)} (${stats.join(", ") || copy.played})`;
        });
        return [`${name}: ${players.join("; ")}`];
      });
    },
  };
}
