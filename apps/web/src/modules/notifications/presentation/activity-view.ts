import type { ActivityEntryDto } from "@futrob/api-contracts";
import { encounterLink } from "@/modules/results/presentation/encounter-list-return.ts";
import { isActionable, isExpired } from "./activity-filters.ts";
import type { Icon } from "@futrob/ui";
import {
  AlarmIcon,
  CalendarDotsIcon,
  CheckSquareIcon,
  ClipboardTextIcon,
  ListMagnifyingGlassIcon,
  EnvelopeSimpleIcon,
  GavelIcon,
  MegaphoneSimpleIcon,
  SealCheckIcon,
  ShieldPlusIcon,
  SoccerBallIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import { getRelativeTimeFormat } from "@/shared/presentation/intl-formatters.ts";

/** Same tones as `QueueTaskItem`; the feed rows reuse them for icon colour. */
export type ActivityTone = "default" | "urgent" | "waiting" | "resolved";

/** Typed router destination of a row; `null` when the row has nowhere useful to go. */
export type ActivityDestination =
  | ReturnType<typeof encounterLink>
  | {
      readonly to:
        | "/orgs/$orgId/competitions/$competitionId/disputes"
        | "/orgs/$orgId/competitions/$competitionId/encounters"
        | "/orgs/$orgId/competitions/$competitionId/teams"
        | "/orgs/$orgId/competitions/$competitionId/sanctions"
        | "/orgs/$orgId/competitions/$competitionId";
      readonly params: { readonly orgId: string; readonly competitionId: string };
    }
  | {
      readonly to:
        | "/player/competitions/$competitionId/matches"
        | "/player/competitions/$competitionId/team"
        | "/player/competitions/$competitionId";
      readonly params: { readonly competitionId: string };
    }
  | { readonly to: "/invitations"; readonly params?: undefined }
  | {
      readonly to: "/entry-invitations/$invitationId";
      readonly params: { readonly invitationId: string };
    };

export interface ActivityRowView {
  readonly id: string;
  readonly icon: Icon;
  readonly titleKey: ParameterlessMessageKey;
  /** Names only, joined for display: who or what the fact is about. */
  readonly subtitle: string | null;
  readonly tone: ActivityTone;
  readonly at: Date;
  readonly destination: ActivityDestination | null;
  readonly pending: boolean;
}

function titleKey(entry: ActivityEntryDto, now: Date): ParameterlessMessageKey {
  const open = entry.status === "open";
  switch (entry.kind) {
    case "match_dispute":
      return open ? "activity.matchDispute.open" : "activity.matchDispute.closed";
    case "selection_confirmation":
      if (!open) return "activity.selection.closed";
      if (isExpired(entry, now)) return "activity.selection.expired";
      return entry.requiresAction ? "activity.selection.pending" : "activity.selection.watching";
    case "selection_review":
      return open ? "activity.selectionReview.open" : "activity.selectionReview.closed";
    case "official_result":
      return "activity.officialResult";
    case "ea_candidates":
      return "activity.eaCandidates";
    case "upcoming_match":
      return "activity.upcomingMatch";
    case "roster_invitation":
      if (!open) return "activity.invitation.closed";
      if (isExpired(entry, now)) return "activity.invitation.expired";
      return entry.requiresAction ? "activity.invitation.pending" : "activity.invitation.watching";
    case "competition_published":
      return "activity.competitionPublished";
    case "entry_invitation":
      if (!open) return "activity.entryInvitation.closed";
      if (isExpired(entry, now)) return "activity.entryInvitation.expired";
      return entry.requiresAction
        ? "activity.entryInvitation.pending"
        : "activity.entryInvitation.watching";
    case "schedule_change":
      if (!open) return "activity.scheduleChange.closed";
      if (isExpired(entry, now)) return "activity.scheduleChange.expired";
      if (entry.audience === "organization" && entry.requiresAction) {
        return "activity.scheduleChange.decide";
      }
      return entry.requiresAction
        ? "activity.scheduleChange.pending"
        : "activity.scheduleChange.watching";
    case "organizer_decision":
      return decisionTitleKey(entry.subject.outcome);
    case "competition_entry":
      if (!open) return "activity.competitionEntry.closed";
      return entry.requiresAction
        ? "activity.competitionEntry.pending"
        : "activity.competitionEntry.watching";
  }
}

function decisionTitleKey(
  outcome: ActivityEntryDto["subject"]["outcome"],
): ParameterlessMessageKey {
  switch (outcome) {
    case "entry_approved":
      return "activity.decision.entryApproved";
    case "entry_rejected":
      return "activity.decision.entryRejected";
    case "schedule_set":
      return "activity.decision.scheduleSet";
    case "schedule_kept":
      return "activity.decision.scheduleKept";
    case "walkover_intended":
      return "activity.decision.walkoverIntended";
    case "sanction_imposed":
      return "activity.decision.sanctionImposed";
    case "sanction_revoked":
      return "activity.decision.sanctionRevoked";
    case "result_voided":
      return "activity.decision.resultVoided";
    case "selection_reopened":
      return "activity.decision.selectionReopened";
    case null:
      return "activity.decision.generic";
  }
}

function icon(entry: ActivityEntryDto): Icon {
  switch (entry.kind) {
    case "match_dispute":
      return WarningCircleIcon;
    case "selection_confirmation":
      return CheckSquareIcon;
    case "selection_review":
      return ListMagnifyingGlassIcon;
    case "official_result":
      return SealCheckIcon;
    case "ea_candidates":
      return SoccerBallIcon;
    case "upcoming_match":
      return AlarmIcon;
    case "roster_invitation":
      return EnvelopeSimpleIcon;
    case "competition_published":
      return MegaphoneSimpleIcon;
    case "entry_invitation":
      return ShieldPlusIcon;
    case "schedule_change":
      return CalendarDotsIcon;
    case "organizer_decision":
      return GavelIcon;
    case "competition_entry":
      return ClipboardTextIcon;
  }
}

function tone(entry: ActivityEntryDto, now: Date): ActivityTone {
  if (entry.status === "closed" || isExpired(entry, now)) return "resolved";
  if (entry.kind === "match_dispute" || entry.kind === "selection_review") return "urgent";
  return entry.requiresAction ? "default" : "waiting";
}

/** The part of the snapshot a row leads with: the match, or the Team, it is about. */
function aboutOf(
  kind: ActivityEntryDto["kind"],
  subject: Pick<ActivityEntryDto["subject"], "encounterLabel" | "teamName">,
): string | null {
  switch (kind) {
    case "selection_confirmation":
    case "selection_review":
    case "match_dispute":
    case "schedule_change":
    case "official_result":
    case "ea_candidates":
    case "upcoming_match":
      return subject.encounterLabel;
    case "organizer_decision":
      return subject.encounterLabel ?? subject.teamName;
    case "roster_invitation":
    case "competition_entry":
      return subject.teamName;
    case "competition_published":
    case "entry_invitation":
      return null;
  }
}

function subtitle(entry: ActivityEntryDto): string | null {
  const { competitionName, encounterLabel, teamName } = entry.subject;
  const about = aboutOf(entry.kind, { encounterLabel, teamName });
  const parts = [about, competitionName].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(" · ") : null;
}

function destination(entry: ActivityEntryDto, pending: boolean): ActivityDestination | null {
  const competitionId = entry.competitionId;
  const isSanction =
    entry.kind === "organizer_decision" &&
    (entry.subject.outcome === "sanction_imposed" || entry.subject.outcome === "sanction_revoked");
  if (entry.audience === "actor") {
    if (entry.kind === "entry_invitation") {
      return { to: "/entry-invitations/$invitationId", params: { invitationId: entry.resourceId } };
    }
    // A sanctioned player reads it on the Team page that lists the competition's sanctions.
    if (isSanction && competitionId) {
      return { to: "/player/competitions/$competitionId/team", params: { competitionId } };
    }
    return entry.kind === "roster_invitation" ? { to: "/invitations" } : null;
  }
  if (!competitionId) return null;
  if (entry.audience === "team") {
    if (isSanction) {
      return { to: "/player/competitions/$competitionId/team", params: { competitionId } };
    }
    if (pending && entry.resourceType === "encounter" && entry.resourceId && entry.organizationId) {
      return encounterLink(
        { orgId: entry.organizationId, competitionId, encounterId: entry.resourceId },
        { from: "player-matches" },
      );
    }
    if (entry.resourceType === "competition" && entry.subject.outcome !== "entry_approved") {
      return { to: "/player/competitions/$competitionId", params: { competitionId } };
    }
    return { to: "/player/competitions/$competitionId/matches", params: { competitionId } };
  }
  const params = { orgId: entry.organizationId, competitionId };
  if (isSanction) return { to: "/orgs/$orgId/competitions/$competitionId/sanctions", params };
  switch (entry.kind) {
    case "match_dispute":
    case "selection_review":
      return { to: "/orgs/$orgId/competitions/$competitionId/disputes", params };
    case "selection_confirmation":
    case "schedule_change":
    case "official_result":
    case "ea_candidates":
    case "upcoming_match":
      return { to: "/orgs/$orgId/competitions/$competitionId/encounters", params };
    case "organizer_decision":
      return entry.resourceType === "encounter"
        ? { to: "/orgs/$orgId/competitions/$competitionId/encounters", params }
        : { to: "/orgs/$orgId/competitions/$competitionId/teams", params };
    case "roster_invitation":
    case "competition_entry":
      return { to: "/orgs/$orgId/competitions/$competitionId/teams", params };
    case "competition_published":
    case "entry_invitation":
      return { to: "/orgs/$orgId/competitions/$competitionId", params };
  }
}

/** Presentation of one activity row. Names come from the server snapshot, copy from i18n. */
export function activityRowView(entry: ActivityEntryDto, now: Date): ActivityRowView {
  const pending = isActionable(entry, now);
  return {
    id: entry.id,
    icon: icon(entry),
    titleKey: titleKey(entry, now),
    subtitle: subtitle(entry),
    tone: tone(entry, now),
    at: new Date(entry.lastEventAt),
    pending,
    destination: destination(entry, pending),
  };
}

/** Compact relative time for rows: «hace 3 h», «ayer». */
export function formatActivityTime(at: Date, locale: string, now: Date): string {
  const seconds = Math.round((at.getTime() - now.getTime()) / 1000);
  const format = getRelativeTimeFormat(locale, { numeric: "auto", style: "short" });
  if (Math.abs(seconds) < 60) return format.format(0, "minute");
  const minutes = Math.round(seconds / 60);
  if (Math.abs(minutes) < 60) return format.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return format.format(hours, "hour");
  return format.format(Math.round(hours / 24), "day");
}
