import { defaultSwissRounds, type CompetitionFormatDto } from "@futrob/api-contracts";
import type { Legs } from "./competition-format-copy.ts";

type PhaseCounts = {
  readonly rounds: number;
  readonly encounters: number;
};

/** Round-robin rounds and pairings. An odd field gives one bye each round. */
function roundRobin(teams: number, cycles: number): PhaseCounts {
  const encounters = (teams * (teams - 1)) / 2;
  const rounds = teams % 2 === 0 ? teams - 1 : teams;
  return { rounds: rounds * cycles, encounters: encounters * cycles };
}

/** Single-elimination series. One series removes one team, so n teams need n − 1 series. */
function knockout(teams: number): PhaseCounts {
  const rounds = Math.ceil(Math.log2(teams));
  return { rounds, encounters: teams - 1 };
}

function groupsAndKnockout(teams: number, cycles: number) {
  const groups = Math.max(1, Math.floor(teams / 4));
  const base = Math.floor(teams / groups);
  const extra = teams % groups;
  let encounters = 0;
  let rounds = 0;
  for (let index = 0; index < groups; index += 1) {
    const size = base + (index < extra ? 1 : 0);
    if (size < 2) continue;
    const stage = roundRobin(size, cycles);
    encounters += stage.encounters;
    rounds = Math.max(rounds, stage.rounds);
  }
  const advancers = groups * Math.min(2, base);
  const final = advancers >= 2 ? knockout(advancers) : { rounds: 0, encounters: 0 };
  return { opening: { rounds, encounters }, final };
}

function leagueThenPlayoffs(teams: number, cycles: number) {
  const league = roundRobin(teams, cycles);
  const playoffTeams = teams < 4 ? 2 : 2 ** Math.floor(Math.log2(teams / 2));
  const final = knockout(playoffTeams);
  return { opening: league, final };
}

/** ⌈log₂ n⌉ rounds of ⌊n/2⌋ encounters; an odd field gives one bye each round. */
function swiss(teams: number): PhaseCounts {
  const rounds = defaultSwissRounds(teams);
  return { rounds, encounters: rounds * Math.floor(teams / 2) };
}

const emptyPhase = { rounds: 0, encounters: 0 };

function phaseCounts(format: CompetitionFormatDto, teams: number, cycles: number) {
  switch (format) {
    case "league":
      return { opening: roundRobin(teams, cycles), final: emptyPhase };
    case "knockout":
      return { opening: emptyPhase, final: knockout(teams) };
    case "groups-knockout":
      return groupsAndKnockout(teams, cycles);
    case "league-playoffs":
      return leagueThenPlayoffs(teams, cycles);
    case "swiss":
      return { opening: swiss(teams), final: emptyPhase };
  }
}

export function estimateMatchCounts(
  format: CompetitionFormatDto,
  teams: number,
  legs: Legs,
  regularMatches: 1 | 2,
  knockoutMatches: 1 | 2,
) {
  if (!Number.isInteger(teams) || teams < 2 || teams > 256) return null;
  const { opening, final } = phaseCounts(format, teams, legs === "double" ? 2 : 1);
  return {
    rounds: opening.rounds + final.rounds,
    encounters: opening.encounters + final.encounters,
    matches: opening.encounters * regularMatches + final.encounters * knockoutMatches,
  };
}

export function parseExpectedTeams(value: string): number | null {
  if (!/^\d+$/.test(value.trim())) return null;
  const teams = Number(value.trim());
  return teams >= 2 && teams <= 256 ? teams : null;
}
