import type {
  CaptureManualCandidatesRequest,
  EncounterCandidateDto,
  EncounterViewDto,
  ListManualCandidatesResponse,
  ManualCandidateDto,
  ManualPlayerLineDto,
} from "@futrob/api-contracts";
import { referenceKey, type OfficialSlot, type SlotAssignments } from "@futrob/sdk";
import type { CandidatesState } from "./encounter-candidates.tsx";

/*
 * Results typed in by hand (ADR-0035). A capture is only a candidate: it takes the same
 * proposal, confirmation and approval path as an EA match, so the Match Center reads it as
 * one. The Team stands in for the EA club on both sides of the comparison.
 */

const GOALS_MAX = 99;
const STAT_LIMITS = { goals: 99, assists: 99, yellowCards: 2, redCards: 1 } as const;

export type PlayerStat = keyof typeof STAT_LIMITS;
export const PLAYER_STATS = ["goals", "assists", "yellowCards", "redCards"] as const;
export const playerStatLimit = (stat: PlayerStat) => STAT_LIMITS[stat];

export type TeamSideKey = "home" | "away";
export const TEAM_SIDES = ["home", "away"] as const;

/** What the form holds for one player; an empty number counts as zero. */
export type PlayerDraft = { readonly played: boolean } & Readonly<Record<PlayerStat, string>>;

export type SlotCaptureDraft = {
  readonly officialSlot: OfficialSlot;
  readonly home: string;
  readonly away: string;
  readonly players: Readonly<Record<string, PlayerDraft>>;
};

/** One entry per official slot, in slot order. */
export type CaptureDraft = readonly SlotCaptureDraft[];

export const EMPTY_PLAYER: PlayerDraft = {
  played: false,
  goals: "",
  assists: "",
  yellowCards: "",
  redCards: "",
};

export const playerKey = (teamId: string, playerProfileId: string) =>
  `${teamId}:${playerProfileId}`;

export const manualCandidateKey = (candidate: ManualCandidateDto) =>
  referenceKey(candidate.reference);

function slotDraftOf(
  officialSlot: OfficialSlot,
  candidate: ManualCandidateDto | undefined,
): SlotCaptureDraft {
  if (!candidate) return { officialSlot, home: "", away: "", players: {} };
  const text = (value: number) => (value === 0 ? "" : String(value));
  return {
    officialSlot,
    home: String(candidate.home.goals),
    away: String(candidate.away.goals),
    players: Object.fromEntries(
      candidate.players.map((line) => [
        playerKey(line.teamId, line.playerProfileId),
        {
          played: true,
          goals: text(line.goals),
          assists: text(line.assists),
          yellowCards: text(line.yellowCards),
          redCards: text(line.redCards),
        },
      ]),
    ),
  };
}

/**
 * Where the form starts: the proposal being answered, else the last score the same side
 * entered, else empty. `actingTeamId` is null for the organization.
 */
export function captureDraftFrom(
  data: ListManualCandidatesResponse,
  answering: SlotAssignments | null,
  actingTeamId: string | null,
): CaptureDraft {
  return data.slots.map(({ officialSlot }) => {
    const answered = answering?.[officialSlot];
    const inSlot = data.candidates.filter((candidate) => candidate.officialSlot === officialSlot);
    return slotDraftOf(
      officialSlot,
      answered
        ? inSlot.find((candidate) => manualCandidateKey(candidate) === answered)
        : inSlot.find((candidate) => candidate.capturedByTeamId === actingTeamId),
    );
  });
}

export type CaptureIssue = {
  readonly officialSlot: OfficialSlot;
  readonly code:
    | "game_data.manual_capture_invalid_score"
    | "game_data.manual_capture_invalid_stats"
    | "game_data.manual_capture_invalid_totals";
  /** Team side whose fields need attention. */
  readonly side: TeamSideKey;
  /** Player whose numbers are out of range; null when the issue is the team's score. */
  readonly player: string | null;
};

export type CaptureCheck =
  | { readonly ok: true; readonly slots: CaptureManualCandidatesRequest["slots"] }
  | { readonly ok: false; readonly issue: CaptureIssue };

function wholeNumber(text: string, max: number): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,2}$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return value <= max ? value : null;
}

/** The same rules the API applies, so the form names the first problem before sending. */
export function checkCapture(
  draft: CaptureDraft,
  data: Pick<ListManualCandidatesResponse, "home" | "away" | "playerStatsEnabled">,
): CaptureCheck {
  const slots: CaptureManualCandidatesRequest["slots"] = [];
  for (const slot of draft) {
    const { officialSlot } = slot;
    const refuse = (code: CaptureIssue["code"], side: TeamSideKey, player: string | null) =>
      ({ ok: false, issue: { officialSlot, code, side, player } }) as const;
    const score = {
      home: wholeNumber(slot.home, GOALS_MAX),
      away: wholeNumber(slot.away, GOALS_MAX),
    };
    if (score.home === null) return refuse("game_data.manual_capture_invalid_score", "home", null);
    if (score.away === null) return refuse("game_data.manual_capture_invalid_score", "away", null);

    const players: ManualPlayerLineDto[] = [];
    if (data.playerStatsEnabled) {
      for (const side of TEAM_SIDES) {
        const { teamId, roster } = data[side];
        const teamGoals = side === "home" ? score.home : score.away;
        let goals = 0;
        let assists = 0;
        for (const { playerProfileId } of roster) {
          const key = playerKey(teamId, playerProfileId);
          const line = slot.players[key];
          if (!line?.played) continue;
          const read = (stat: PlayerStat) =>
            line[stat].trim() === "" ? 0 : wholeNumber(line[stat], STAT_LIMITS[stat]);
          const [scored, assisted, yellowCards, redCards] = PLAYER_STATS.map(read);
          if (scored == null || assisted == null || yellowCards == null || redCards == null)
            return refuse("game_data.manual_capture_invalid_stats", side, key);
          // Nobody assists their own goal: both together cannot exceed the team's goals.
          if (scored + assisted > teamGoals)
            return refuse("game_data.manual_capture_invalid_totals", side, key);
          goals += scored;
          assists += assisted;
          players.push({
            playerProfileId,
            teamId,
            goals: scored,
            assists: assisted,
            yellowCards,
            redCards,
          });
        }
        if (goals > teamGoals || assists > teamGoals)
          return refuse("game_data.manual_capture_invalid_totals", side, null);
      }
    }
    const entry: CaptureManualCandidatesRequest["slots"][number] =
      players.length > 0
        ? { officialSlot, homeGoals: score.home, awayGoals: score.away, players }
        : { officialSlot, homeGoals: score.home, awayGoals: score.away };
    slots.push(entry);
  }
  return { ok: true, slots };
}

/** The captured results on top of the list, as a new read would return them. */
export function withCaptured(
  data: ListManualCandidatesResponse,
  captured: readonly ManualCandidateDto[],
): ListManualCandidatesResponse {
  const known = new Set(data.candidates.map(manualCandidateKey));
  const added = captured.filter((candidate) => !known.has(manualCandidateKey(candidate)));
  return added.length > 0 ? { ...data, candidates: [...added, ...data.candidates] } : data;
}

function toEncounterCandidate(candidate: ManualCandidateDto): EncounterCandidateDto {
  const side = ({ teamId, name, goals }: ManualCandidateDto["home"]) => ({
    externalClubId: teamId,
    name,
    goals,
    imageUrl: null,
  });
  return {
    reference: candidate.reference,
    occurredAt: candidate.occurredAt,
    home: side(candidate.home),
    away: side(candidate.away),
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

/** The Encounter with each Team standing where its EA club would be. */
export function manualEncounterView(view: EncounterViewDto): EncounterViewDto {
  const side = (team: EncounterViewDto["home"]): EncounterViewDto["home"] => ({
    ...team,
    externalClub: {
      providerKey: "manual",
      externalClubId: team.teamId,
      name: team.name,
      platform: "manual",
      gameEdition: "manual",
      imageUrl: team.externalClub?.imageUrl ?? null,
    },
  });
  return { ...view, home: side(view.home), away: side(view.away) };
}

export type ManualRead =
  | { readonly kind: "loading" }
  | { readonly kind: "forbidden" }
  | { readonly kind: "error"; readonly retry: () => void }
  | {
      readonly kind: "ready";
      readonly data: ListManualCandidatesResponse;
      readonly updatedAt: number;
      readonly refreshing: boolean;
      readonly refreshFailed: boolean;
      readonly refresh: () => void;
    };

/** The manual read as the candidates every shared Match Center view already understands. */
export function manualCandidatesState(read: ManualRead): CandidatesState {
  if (read.kind !== "ready") return read;
  const windows = read.data.slots.map(({ scheduledStartAt }) => ({
    from: scheduledStartAt,
    to: scheduledStartAt,
  }));
  return {
    ...read,
    data: {
      status: "ready",
      window: { from: windows[0]!.from, to: windows.at(-1)!.to },
      windows,
      candidates: read.data.candidates.map(toEncounterCandidate),
    },
  };
}
