import { z } from "zod";
import {
  fixtureCalendarSearchFields,
  fixtureCalendarSearchSchema,
  type FixtureCalendarSearch,
} from "@/modules/scheduling/presentation/fixture-calendar-search.ts";
import { administrativeEntrySearchFields } from "./administrative-entry.ts";
import {
  competitionEncountersSearchSchema,
  type CompetitionEncountersSearch,
} from "./competition-encounters-model.ts";

/**
 * The lists that open a Match Center. Only these named routes are return targets, so the
 * search can never send the user to an arbitrary URL.
 */
export const encounterListOrigins = ["encounters", "matches", "player-matches"] as const;

export type EncounterListOrigin = (typeof encounterListOrigins)[number];

/** Match Center search: the list it was opened from and that list's filters. */
export const encounterDetailSearchSchema = competitionEncountersSearchSchema
  .extend(fixtureCalendarSearchFields)
  .extend({
    from: z
      .enum([...encounterListOrigins, "fixture"])
      .optional()
      .catch(undefined),
  })
  .extend(administrativeEntrySearchFields);

export type EncounterDetailSearch = z.infer<typeof encounterDetailSearchSchema>;

export function encounterLink(
  params: { orgId: string; competitionId: string; encounterId: string },
  search: EncounterDetailSearch,
) {
  return {
    to: "/orgs/$orgId/competitions/$competitionId/encounters/$encounterId",
    params,
    search,
  } as const;
}

export type EncounterListReturn =
  | { readonly from: EncounterListOrigin; readonly search: CompetitionEncountersSearch }
  | { readonly from: "fixture"; readonly search: FixtureCalendarSearch };

/** Each origin keeps only its own filters. A direct visit falls back to the staff list. */
export function encounterListReturn(search: EncounterDetailSearch): EncounterListReturn | null {
  const { from } = search;
  if (!from) return null;
  return from === "fixture"
    ? { from, search: fixtureCalendarSearchSchema.parse(search) }
    : { from, search: competitionEncountersSearchSchema.parse(search) };
}
