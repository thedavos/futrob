import type { TeamId } from "@futrob/shared-kernel";
import type { PublicCompetition } from "../domain/entities/public-competition.ts";
import type { PublicBracketSource } from "../domain/ports/public-bracket-reader.port.ts";
import type { PublicCalendarSourceEntry } from "../domain/ports/public-calendar-reader.port.ts";
import type { PublicStandingsSource } from "../domain/ports/public-standings-reader.port.ts";
import type {
  PublicTeamDirectoryPort,
  PublicTeamIdentity,
} from "../domain/ports/public-team-directory.port.ts";
import { hasBracketFormat } from "./public-competition-hero.ts";
import {
  isListedForSharing,
  type PublishedCompetitionSource,
} from "./resolve-published-competition.ts";

type Context = {
  source: PublishedCompetitionSource;
  bracket: PublicBracketSource | null;
  standings: PublicStandingsSource | null;
  calendar: readonly PublicCalendarSourceEntry[] | null;
  teams: ReadonlyMap<TeamId, PublicTeamIdentity>;
  directory: PublicTeamDirectoryPort | undefined;
  graphics: boolean;
};

function bracketWinner({ bracket }: Context) {
  const rounds = bracket?.stages.at(-1)?.rounds;
  const round = rounds && [...rounds].sort((a, b) => b.number - a.number)[0];
  if (!round || round.encounters.length !== 1) return null;
  const final = round.encounters[0]!;
  // A bye may explain advancement in the header, but is never a played final.
  if (final.home.kind === "team" && final.away.kind === "bye")
    return { teamId: final.home.teamId, revision: null };
  if (final.away.kind === "team" && final.home.kind === "bye")
    return { teamId: final.away.teamId, revision: null };
  if (!final.winner || !final.officialScore || final.closedWithoutResult) return null;
  const winner = final[final.winner];
  if (winner.kind !== "team") return null;
  const complete =
    final.home.kind === "team" &&
    final.away.kind === "team" &&
    final.officialScore.length === final.officialMatchCount;
  return {
    teamId: winner.teamId,
    revision: complete
      ? JSON.stringify([round.number, final.scheduledStartAt, final.winner, final.officialScore])
      : null,
  };
}

function standingsWinner({ standings, calendar, source }: Context) {
  const table = standings?.tables[0];
  const leader = table?.rows[0];
  if (!standings || !table || !leader || leader.position !== 1 || leader.swiss?.withdrawn)
    return null;
  // An organizer can finish early. Do not distribute an incomplete league as a final title.
  const complete =
    table.ref &&
    standings.tables.length === 1 &&
    !table.groupLabel &&
    table.stageKind !== "groups" &&
    leader.played > 0 &&
    !table.rows.slice(1).some((row) => row.position === 1) &&
    (source.format !== "swiss" || standings.swiss?.isFinal) &&
    calendar?.length &&
    calendar.every((entry) => entry.officialScore?.length);
  return {
    teamId: leader.teamId,
    revision: complete
      ? JSON.stringify([table.ref, standings.updatedAt, leader.points, leader.played])
      : null,
  };
}

export async function publicChampion(context: Context): Promise<{
  championName: string | null;
  championShare?: NonNullable<PublicCompetition["championShare"]>;
}> {
  const { source, teams, directory, graphics } = context;
  if (source.status !== "finished") return { championName: null };
  // Resolve the authoritative slot before projecting public names. Missing identities cannot change the winner.
  const winner = hasBracketFormat(source.format)
    ? bracketWinner(context)
    : standingsWinner(context);
  if (!winner) return { championName: null };
  const team = teams.get(winner.teamId);
  if (!team) return { championName: null };
  const header = { championName: team.name };
  if (!graphics || !winner.revision || !directory || !isListedForSharing(source)) return header;
  const profile = await directory.findByRef(source.scope, team.ref);
  if (!profile || profile.teamId !== winner.teamId || profile.name !== team.name) return header;
  return {
    ...header,
    championShare: {
      ref: team.ref,
      name: team.name,
      crestUrl: profile.crestUrl,
      revision: winner.revision,
    },
  };
}
