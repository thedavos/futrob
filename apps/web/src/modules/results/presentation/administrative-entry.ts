import type {
  AdministrativeResultKind,
  AdministrativeResultOriginDto,
} from "@futrob/api-contracts";
import { winnerAgainst, type AdministrativePrefill } from "@futrob/sdk";
import { z } from "zod";

/**
 * Match Center search that opens the administrative result already filled in (#356): a
 * reschedule the organizer closed as a walkover, or an administrative-defeat sanction. Every
 * field is optional and a bad value is dropped; the server checks the origin again.
 */
export const administrativeEntrySearchFields = {
  administrative: z.enum(["walkover", "administrative_defeat"]).optional().catch(undefined),
  winner: z.string().min(1).max(200).optional().catch(undefined),
  loser: z.string().min(1).max(200).optional().catch(undefined),
  originType: z.enum(["schedule_change_request", "sanction"]).optional().catch(undefined),
  originId: z.string().min(1).max(200).optional().catch(undefined),
};

export const administrativeEntrySearchSchema = z.object(administrativeEntrySearchFields);

export type AdministrativeEntrySearch = z.infer<typeof administrativeEntrySearchSchema>;

export type AdministrativeEntry = {
  readonly kind: Exclude<AdministrativeResultKind, "manual_result">;
  readonly winnerTeamId: string | null;
  readonly loserTeamId: string | null;
  readonly origin: AdministrativeResultOriginDto | null;
};

/** Null unless the search names a decision; any other Match Center search is untouched. */
export function administrativeEntryOf(
  search: AdministrativeEntrySearch,
): AdministrativeEntry | null {
  if (!search.administrative) return null;
  return {
    kind: search.administrative,
    winnerTeamId: search.winner ?? null,
    loserTeamId: search.loser ?? null,
    origin:
      search.originType && search.originId
        ? { type: search.originType, id: search.originId }
        : null,
  };
}

/** The draft's prefill once the Encounter's Teams are known; a stranger Team is dropped. */
export function administrativePrefillFor(
  entry: AdministrativeEntry | null,
  encounter: {
    readonly homeTeamId: string;
    readonly awayTeamId: string;
    readonly officialMatchCount: 1 | 2;
  },
): AdministrativePrefill | null {
  if (!entry) return null;
  const sides = [encounter.homeTeamId, encounter.awayTeamId];
  const winner =
    entry.winnerTeamId && sides.includes(entry.winnerTeamId)
      ? entry.winnerTeamId
      : entry.loserTeamId
        ? winnerAgainst(entry.loserTeamId, encounter)
        : null;
  return { kind: entry.kind, winningTeamId: winner, origin: entry.origin };
}

/** A reschedule the organizer closed as a walkover, as the administrative result it backs. */
export function walkoverEntry(walkover: {
  readonly requestId: string;
  readonly winningTeamId: string;
}): AdministrativeEntry {
  return {
    kind: "walkover",
    winnerTeamId: walkover.winningTeamId,
    loserTeamId: null,
    origin: { type: "schedule_change_request", id: walkover.requestId },
  };
}

/** Search for a link that opens the Match Center on the administrative result. */
export function administrativeEntrySearch(entry: AdministrativeEntry): AdministrativeEntrySearch {
  return {
    administrative: entry.kind,
    // Undefined keys stay out of the URL.
    winner: entry.winnerTeamId ?? undefined,
    loser: entry.loserTeamId ?? undefined,
    originType: entry.origin?.type,
    originId: entry.origin?.id,
  };
}
