import { auditObjectHref } from "./audit-object-href.ts";
import type { ActorContactReader } from "@futrob/identity";
import type {
  OrganizationAuditEntry,
  OrganizationAuditReadQuery,
  OrganizationAuditReaderPort,
  OrganizationAuditSourcePort,
} from "@futrob/organizations";
import { compareTime } from "@futrob/shared-kernel";

export function compareAuditEntries(
  left: OrganizationAuditEntry,
  right: OrganizationAuditEntry,
): number {
  return (
    compareTime(right.occurredAt, left.occurredAt) ||
    (left.id < right.id ? 1 : left.id > right.id ? -1 : 0)
  );
}

export function filterAuditEntries(
  entries: readonly OrganizationAuditEntry[],
  query: OrganizationAuditReadQuery,
): OrganizationAuditEntry[] {
  const accessibleCompetitionIds = new Set(query.accessibleCompetitionIds);
  return entries
    .filter(
      (entry) =>
        entry.organizationId === query.organizationId &&
        (entry.competitionId === null || accessibleCompetitionIds.has(entry.competitionId)) &&
        (!query.competitionId || entry.competitionId === query.competitionId) &&
        (!query.actorId || entry.actorId === query.actorId) &&
        (!query.action || entry.action === query.action) &&
        (!query.from || compareTime(entry.occurredAt, query.from) >= 0) &&
        (!query.to || compareTime(entry.occurredAt, query.to) <= 0) &&
        (!query.cursor ||
          compareTime(entry.occurredAt, query.cursor.occurredAt) < 0 ||
          (compareTime(entry.occurredAt, query.cursor.occurredAt) === 0 &&
            entry.id < query.cursor.id)),
    )
    .sort(compareAuditEntries)
    .slice(0, query.limit + 1);
}

/** Bounds total concurrent audit source reads across all callers sharing a reader. */
export const DEFAULT_AUDIT_SOURCE_CONCURRENCY = 3;

export class SharedConcurrencyLimiter {
  private inFlight = 0;
  private readonly waiters: (() => void)[] = [];

  constructor(private readonly maxConcurrency: number) {
    if (!Number.isInteger(maxConcurrency) || maxConcurrency < 1) {
      throw new RangeError("maxConcurrency must be a positive integer");
    }
  }

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.inFlight < this.maxConcurrency) {
      this.inFlight += 1;
    } else {
      await new Promise<void>((resolve) => {
        this.waiters.push(resolve);
      });
    }
    try {
      return await task();
    } finally {
      const next = this.waiters.shift();
      if (next) {
        next();
      } else {
        this.inFlight -= 1;
      }
    }
  }
}

function sourceMatchesQuery(
  source: OrganizationAuditSourcePort,
  query: OrganizationAuditReadQuery,
): boolean {
  if (source.supportsQuery) return source.supportsQuery(query);
  if (query.action !== undefined && source.supportsAction) {
    return source.supportsAction(query.action);
  }
  return true;
}

export class UnifiedOrganizationAuditReader implements OrganizationAuditReaderPort {
  private readonly limiter: SharedConcurrencyLimiter;

  constructor(
    private readonly sources: readonly OrganizationAuditSourcePort[],
    private readonly contacts: ActorContactReader,
    options: { readonly maxConcurrency?: number } = {},
  ) {
    this.limiter = new SharedConcurrencyLimiter(
      options.maxConcurrency ?? DEFAULT_AUDIT_SOURCE_CONCURRENCY,
    );
  }

  async read(query: OrganizationAuditReadQuery) {
    const selectedSources = this.sources.filter((source) => sourceMatchesQuery(source, query));
    const entries = (
      await Promise.all(selectedSources.map((source) => this.limiter.run(() => source.read(query))))
    )
      .flat()
      .sort(compareAuditEntries);
    const page = entries.slice(0, query.limit);
    const actorIds = [...new Set(page.flatMap((entry) => (entry.actorId ? [entry.actorId] : [])))];
    const contacts = new Map(
      (await this.contacts.listByActorIds(actorIds)).map((contact) => [
        contact.actorId,
        contact.displayName,
      ]),
    );
    const last = page.at(-1);
    return {
      entries: page.map((entry) => ({
        ...entry,
        actorName: entry.actorId ? (contacts.get(entry.actorId) ?? null) : null,
        object: { ...entry.object, href: auditObjectHref(entry) },
      })),
      nextCursor:
        entries.length > query.limit && last ? { occurredAt: last.occurredAt, id: last.id } : null,
    };
  }
}
