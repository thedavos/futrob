import {
  ACTIVITY_SOURCE,
  type ActivityAudience,
  type ActivityOutcome,
  type EmailAudienceIntent,
  type EmailIntent,
  type EmailNames,
  type EnqueueEmailsInput,
  type RecordActivityInput,
} from "@futrob/notifications";

/** What an email says beyond the names of the row: facts the feed row does not store. */
export interface ActivityEmailDetails {
  /** `ea_candidates`: eligible matches found. */
  readonly candidateCount?: number;
  /** `upcoming_match`: the slot's current start. */
  readonly startsAt?: Date;
}

/** A fact for the feed and its email. The writer records the row and queues the email. */
export interface ActivityFact extends RecordActivityInput {
  readonly emailDetails?: ActivityEmailDetails;
}

function isMatchDecision(outcome: ActivityOutcome | null | undefined): boolean {
  return outcome === "result_voided" || outcome === "selection_reopened";
}

function isSanction(input: Pick<RecordActivityInput, "kind" | "subject">): boolean {
  const outcome = input.subject?.outcome;
  return (
    input.kind === "organizer_decision" &&
    (outcome === "sanction_imposed" || outcome === "sanction_revoked")
  );
}

/**
 * Web path of the call to action for an audience, the same page its activity row opens
 * (`apps/web/src/modules/notifications/presentation/activity-view.ts`). A sanction leads the
 * Team and the sanctioned player to their Team page, which lists the sanctions its roster may
 * read, never to an organizer page they cannot open.
 */
function pathFor(
  input: Pick<
    RecordActivityInput,
    "organizationId" | "competitionId" | "kind" | "resource" | "subject"
  >,
  audience: ActivityAudience,
): string {
  const competitionId = input.competitionId;
  if (!competitionId) return "/";
  if (audience !== "organization") {
    if (isSanction(input)) return `/player/competitions/${competitionId}/team`;
    return audience === "team" ? `/player/competitions/${competitionId}/matches` : "/";
  }
  const base = `/orgs/${input.organizationId}/competitions/${competitionId}`;
  if (isSanction(input)) return `${base}/sanctions`;
  switch (input.kind) {
    case "match_dispute":
    case "selection_review":
      return `${base}/disputes`;
    case "selection_confirmation":
    case "schedule_change":
    case "official_result":
    case "ea_candidates":
    case "upcoming_match":
      return `${base}/encounters`;
    case "organizer_decision":
      return input.resource.type === "encounter" ? `${base}/encounters` : `${base}/teams`;
    case "competition_entry":
    case "roster_invitation":
      return `${base}/teams`;
    case "competition_published":
    case "entry_invitation":
      return base;
  }
}

/** What each emailed kind says to one audience. `null`: that audience reads it on the web only. */
function intentFor(
  input: ActivityFact,
  audience: ActivityAudience,
  requiresAction: boolean,
  path: string,
): EmailIntent | null {
  const names: EmailNames & { readonly path: string } = {
    path,
    competitionName: input.subject?.competitionName ?? null,
    encounterLabel: input.subject?.encounterLabel ?? null,
    teamName: input.subject?.teamName ?? null,
  };
  switch (input.kind) {
    case "competition_entry":
      return { ...names, template: "registration", requiresAction };
    case "schedule_change":
      return {
        ...names,
        template: "reschedule",
        requiresAction,
        escalated: input.source.name === ACTIVITY_SOURCE.scheduleChangeEscalation,
      };
    case "selection_confirmation":
      return { ...names, template: "proposed_selection", requiresAction };
    case "match_dispute":
      return { ...names, template: "result_or_dispute", result: "disputed" };
    case "selection_review":
      return { ...names, template: "result_or_dispute", result: "review" };
    case "official_result":
      return audience === "team"
        ? { ...names, template: "result_or_dispute", result: "official" }
        : null;
    case "ea_candidates":
      return {
        ...names,
        template: "ea_candidates",
        candidateCount: input.emailDetails?.candidateCount ?? 0,
      };
    case "upcoming_match": {
      const startsAt = input.emailDetails?.startsAt;
      return startsAt
        ? { ...names, template: "upcoming_match", startsAt: startsAt.toISOString() }
        : null;
    }
    case "organizer_decision":
      // The operators took these decisions on the competition's matches: they read them on the web.
      if (audience === "organization" && isMatchDecision(input.subject?.outcome)) return null;
      if (input.subject?.outcome === "sanction_imposed" && audience !== "organization") {
        return { ...names, template: "sanction", target: audience === "actor" ? "player" : "team" };
      }
      return { ...names, template: "organizer_decision", outcome: input.subject?.outcome ?? null };
    case "roster_invitation":
    case "competition_published":
    case "entry_invitation":
      return null;
  }
}

/**
 * The email of an activity fact, or `null` when no audience reads it by email. One fact is
 * one `eventId`: its source. Audiences that must act come first, so an actor in two audiences
 * gets the email that asks them to act.
 */
export function activityEmail(input: ActivityFact): EnqueueEmailsInput | null {
  const audiences: EmailAudienceIntent[] = [];
  const ordered = [...input.recipients].sort(
    (left, right) => Number(right.requiresAction) - Number(left.requiresAction),
  );
  for (const recipient of ordered) {
    const intent = intentFor(
      input,
      recipient.audience,
      recipient.requiresAction,
      pathFor(input, recipient.audience),
    );
    if (!intent) continue;
    audiences.push({
      audience: {
        organizationId: input.organizationId,
        competitionId: input.competitionId,
        audience: recipient.audience,
        audienceId: recipient.audienceId,
      },
      intent,
    });
  }
  if (audiences.length === 0) return null;
  return {
    eventId: `activity:${input.source.name}:${input.source.id}`,
    organizationId: input.organizationId,
    actorId: input.actorId,
    audiences,
  };
}
