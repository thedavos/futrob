import type { ActivityEntryDto } from "@futrob/api-contracts";
import { encounterLink } from "@/modules/results/presentation/encounter-list-return.ts";
import { activityRowView } from "./activity-view.ts";

export function competitionActivityRow(entry: ActivityEntryDto, now: Date) {
  const view = activityRowView(entry, now);
  const { encounterLabel, teamName } = entry.subject;
  const { organizationId: orgId, competitionId, resourceId } = entry;
  const base = { ...view, subtitle: encounterLabel ?? teamName };
  if (!competitionId || !resourceId || entry.resourceType !== "encounter") return base;
  const dispute = view.destination?.to === "/orgs/$orgId/competitions/$competitionId/disputes";
  if (dispute && view.pending) {
    return { ...base, destination: { ...view.destination, search: { focus: resourceId } } };
  }
  // A closed dispute has left the queue. Its decision lives on the encounter.
  if (dispute || view.destination?.to === "/orgs/$orgId/competitions/$competitionId/encounters") {
    return {
      ...base,
      destination: encounterLink({ orgId, competitionId, encounterId: resourceId }, {}),
    };
  }
  return base;
}

export function competitionActivityAction(view: ReturnType<typeof competitionActivityRow>) {
  const to = view.destination?.to;
  if (to === "/orgs/$orgId/competitions/$competitionId/disputes")
    return "activity.competition.disputes";
  if (to === "/orgs/$orgId/competitions/$competitionId/encounters/$encounterId")
    return "activity.competition.encounter";
  if (to === "/orgs/$orgId/competitions/$competitionId/encounters")
    return "activity.competition.encounters";
  if (to === "/orgs/$orgId/competitions/$competitionId/teams") return "activity.competition.teams";
  if (to === "/orgs/$orgId/competitions/$competitionId/sanctions")
    return "activity.competition.sanctions";
  return "activity.competition.summary";
}
