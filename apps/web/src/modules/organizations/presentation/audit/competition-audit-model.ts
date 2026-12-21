import type { OrganizationAuditEntryDto as AuditEntry } from "@futrob/api-contracts";

export function auditResourceKey(entry: AuditEntry) {
  const { type, id, label } = entry.object;
  // Entry events carry the competition ID, with the team name in the label.
  // An unnamed entry cannot safely be linked to a different team's inscription.
  if (type === "competition" && entry.action.startsWith("competitions.entry_")) {
    return JSON.stringify([type, id, "entry", label || entry.id]);
  }
  return JSON.stringify([type, id]);
}

/** Map insertion order keeps the newest resource first and the API order within it. */
export function groupAuditEntries(
  entries: readonly AuditEntry[],
  getKey: (entry: AuditEntry) => string,
) {
  const grouped = new Map<string, AuditEntry[]>();
  for (const entry of entries) {
    const key = getKey(entry);
    const events = grouped.get(key);
    if (events) events.push(entry);
    else grouped.set(key, [entry]);
  }
  return Array.from(grouped, ([key, events]) => ({ key, events }));
}

export const AUDIT_DETAIL_TRIGGER = "data-audit-detail-trigger";
export function auditScopeKey(entry: AuditEntry) {
  return entry.competitionId ? "competition:" + entry.competitionId : "organization";
}

/** Use the ID, never the label. Missing catalog access must not merge unrelated competitions. */
export function groupAuditScopes(entries: readonly AuditEntry[]) {
  const scopes = groupAuditEntries(entries, auditScopeKey);
  return scopes.sort(
    (a, b) =>
      Number(Boolean(a.events[0]?.competitionId)) - Number(Boolean(b.events[0]?.competitionId)),
  );
}
