import type { OrganizationAuditEntryDto } from "@futrob/api-contracts";
import type { MessageParamsByKey } from "@/shared/presentation/i18n/catalogs.ts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { getRelativeTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import { auditActionLabelKey, auditObjectMeta } from "./audit-labels.ts";

/** The `audit.narrative.*` headlines that take only the actor. */
type AuditNarrativeKey = {
  [K in keyof MessageParamsByKey]: K extends `audit.narrative.${string}`
    ? MessageParamsByKey[K] extends { readonly action: string }
      ? never
      : K
    : never;
}[keyof MessageParamsByKey];

/** «MT» for the avatar of «María Torres». */
export function auditActorInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((part) => part.length > 0);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]!.slice(0, 1)}${parts[1]!.slice(0, 1)}`.toUpperCase();
}

/** «María Torres» in running copy; never an opaque ID. */
export function auditActorSubject(entry: OrganizationAuditEntryDto, t: Translator): string {
  if (entry.actorName) return entry.actorName;
  return t(entry.actorId ? "audit.narrative.someone" : "audit.narrative.unrecorded");
}

/** The actor as a list cell reads it: the name, else «Actor no registrado». */
export function auditActorLabel(entry: OrganizationAuditEntryDto, t: Translator): string {
  return entry.actorName ?? entry.actorId ?? t("audit.systemActor");
}

/** The affected object by name, or by its kind («Sanción sin nombre»), never by its ID. */
export function auditObjectLabel(entry: OrganizationAuditEntryDto, t: Translator): string {
  if (entry.object.label) return entry.object.label;
  return t("audit.detail.unnamedObject", { type: auditObjectMeta(entry.object.type, t).label });
}

/**
 * Transitions the system decides while someone else's operation runs (a flagged confirmation, a
 * match already claimed, a migrated proposal) or on its own (an expiry, a finished sync). Their
 * headline names no one: the actor on record only started the operation.
 */
export const AUDIT_SYSTEM_DECIDED_ACTIONS: ReadonlySet<string> = new Set([
  "results.integrity_review_required",
  "results.reference_reuse_rejected",
  "results.legacy_review_required",
  "results.confirmation_expired",
  "game_data.sync_completed",
]);

/**
 * Heading over the actor on record. A migrated proposal's review keeps the ID of whoever made
 * the original proposal, not of anyone who started the review.
 */
export function auditActorHeadingKey(
  entry: OrganizationAuditEntryDto,
): "audit.detail.actor" | "audit.detail.triggeredBy" | "audit.detail.originalProposer" {
  if (!entry.actorId || !AUDIT_SYSTEM_DECIDED_ACTIONS.has(entry.action))
    return "audit.detail.actor";
  return entry.action === "results.legacy_review_required"
    ? "audit.detail.originalProposer"
    : "audit.detail.triggeredBy";
}

/** «María Torres impuso una sanción»: who did what, in the reader's language. */
export function auditHeadline(entry: OrganizationAuditEntryDto, t: Translator): string {
  const actor = auditActorSubject(entry, t);
  const labelKey = auditActionLabelKey(entry.action);
  if (!labelKey) return t("audit.narrative.unknown", { actor, action: entry.action });
  // SAFETY: every `audit.action.*` label of a known action has an `audit.narrative.*` twin
  // taking `{ actor }`; audit-page.test.tsx renders the headline of each known action.
  const key = labelKey.replace("audit.action.", "audit.narrative.") as AuditNarrativeKey;
  return t(key, { actor });
}

const RELATIVE_STEPS: readonly (readonly [Intl.RelativeTimeFormatUnit, number])[] = [
  ["second", 60],
  ["minute", 60],
  ["hour", 24],
  ["day", 7],
  ["week", 4.345],
  ["month", 12],
  ["year", Number.POSITIVE_INFINITY],
];

/** «hace 3 horas», «ayer», «hace 2 semanas»; under a minute reads «ahora». */
export function auditRelativeTime(occurredAt: string, now: Date, locale: string): string {
  const format = getRelativeTimeFormat(locale, { numeric: "auto" });
  let value = (Date.parse(occurredAt) - now.getTime()) / 1000;
  if (Math.abs(value) < 60) return format.format(0, "second");
  for (const [unit, size] of RELATIVE_STEPS) {
    if (Math.abs(value) < size) return format.format(Math.round(value), unit);
    value /= size;
  }
  return format.format(Math.round(value), "year");
}

/** One block support can search with: every ID the event carries, labelled. */
export function auditReference(entry: OrganizationAuditEntryDto, t: Translator): string {
  const notRecorded = t("audit.detail.notRecorded");
  return [
    [t("audit.detail.eventId"), entry.id],
    [t("audit.detail.actionCode"), entry.action],
    [t("audit.detail.occurredAtUtc"), entry.occurredAt],
    [t("audit.detail.actorId"), entry.actorId ?? notRecorded],
    [t("audit.detail.correlationId"), entry.requestId ?? notRecorded],
    [t("audit.detail.objectId"), `${entry.object.type}:${entry.object.id}`],
    ...(entry.competitionId ? [[t("audit.detail.competitionId"), entry.competitionId]] : []),
  ]
    .map(([label, value]) => `${label}: ${value}`)
    .join("\n");
}
