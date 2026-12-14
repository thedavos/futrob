import type {
  GetPublicFixtureResponse,
  GetPublicResultResponse,
  PublicCalendarEntryDto,
} from "@futrob/api-contracts";
import type { PortalRead } from "./public-portal-model.ts";
import type { RoundSource } from "./round-share-button.tsx";

function unpack<T>(read: PortalRead<T>) {
  if (read.status === "error") throw new Error("Public match read failed");
  return read.status === "ready" ? read.data : null;
}

// The calendar carries distribution references. Only a matching public detail can
// supply the crest pair for the poster or the image version for the ZIP.
export async function readRoundMatch(
  { source, timeZone }: { readonly source: RoundSource; readonly timeZone: string },
  index: number,
  signal: AbortSignal,
) {
  const { matches, round, sharing } = source;
  const entry = round.entries[index]!;
  const matchesEntry = (
    match: GetPublicResultResponse["result"] | GetPublicFixtureResponse["fixture"],
  ) =>
    match.competitionName === sharing.competitionName &&
    match.roundNumber === round.roundNumber &&
    (!round.stageKind || match.stageKind === round.stageKind) &&
    match.home.name === entry.homeTeamName &&
    match.away.name === entry.awayTeamName;
  if (entry.status === "scheduled") {
    if (!matches.readFixture) return null;
    const match = unpack(await matches.readFixture(entry.fixtureRef, signal))?.fixture;
    return match &&
      matchesEntry(match) &&
      match.ref === entry.fixtureRef &&
      match.timeZone === timeZone &&
      match.scheduledStartAt === entry.scheduledStartAt
      ? match
      : null;
  }
  const data = unpack(await matches.readResult(entry.resultRef, signal));
  if (!data?.socialPreview) return null;
  const match = data.result;
  return matchesEntry(match) &&
    match.ref === entry.resultRef &&
    match.resultOrigin === entry.resultOrigin &&
    sameScore(match.score, entry.score)
    ? match
    : null;
}

export function sameScore(
  left: PublicCalendarEntryDto["score"],
  right: PublicCalendarEntryDto["score"],
) {
  if (!left || !right) return left === right;
  return (
    left.length === right.length &&
    left.every(
      (slot, i) => slot.homeGoals === right[i]?.homeGoals && slot.awayGoals === right[i]?.awayGoals,
    )
  );
}
