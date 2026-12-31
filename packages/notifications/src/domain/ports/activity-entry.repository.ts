import type { ActorId, OrganizationId } from "@futrob/shared-kernel";
import type {
  ActivityAudienceRef,
  ActivityAudienceScope,
  ActivityEntry,
  ActivityKind,
  ActivityResourceType,
  ActivitySource,
  ActivitySourceName,
  ActivityStatus,
} from "../entities/activity-entry.ts";

/** Keyset position: rows strictly after it in `lastEventAt DESC, id DESC` order. */
export interface ActivityPosition {
  readonly lastEventAt: Date;
  readonly id: string;
}

export interface ActivityQuery {
  /** Rows of any of these audiences, each within its competition when it names one. */
  readonly audiences: readonly ActivityAudienceScope[];
  readonly organizationId?: OrganizationId;
  readonly competitionId?: string;
  readonly status?: ActivityStatus;
  readonly requiresAction?: boolean;
  /** With `status: open`, rows whose `expiresAt` is not after `now` are left out. */
  readonly now: Date;
  readonly after?: ActivityPosition;
  readonly limit: number;
}

export interface CloseActivityCommand {
  readonly source: ActivitySource;
  /** Only this audience; every audience of the source when absent. */
  readonly audience?: ActivityAudienceRef;
  readonly closedAt: Date;
  readonly closedByActorId: ActorId | null;
}

export interface CloseResourceActivityCommand {
  readonly organizationId: OrganizationId;
  readonly kind: ActivityKind;
  readonly resource: { readonly type: ActivityResourceType; readonly id: string };
  readonly closedAt: Date;
  readonly closedByActorId: ActorId | null;
}

export interface RecordedSourcesQuery {
  readonly organizationId: OrganizationId;
  readonly sourceName: ActivitySourceName;
  readonly sourceIds: readonly string[];
  /** Distinct audiences the fact is for. */
  readonly audiences: readonly ActivityAudienceRef[];
}

/**
 * Lets a periodic writer skip facts it already told. Only a filter: `insertIfAbsent` still
 * decides, since another run can record the same fact after this read.
 */
export interface RecordedActivityReader {
  /**
   * The source ids that every one of the audiences already has a row for in the organization;
   * all of them when there is no audience to tell.
   */
  findRecordedSourceIds(query: RecordedSourcesQuery): Promise<ReadonlySet<string>>;
}

/**
 * Only writer of activity rows. Rows are unique per source and audience: inserting an
 * existing pair keeps the stored row, and closing a closed row keeps its first close.
 */
export interface ActivityEntryRepository {
  /** Stores the rows that do not exist yet; returns the stored row for every input, in order. */
  insertIfAbsent(entries: readonly ActivityEntry[]): Promise<readonly ActivityEntry[]>;
  /** Closes open rows of the source; returns how many changed. */
  close(command: CloseActivityCommand): Promise<number>;
  /** Closes the open rows of a kind about a resource, whatever their source. */
  closeByResource(command: CloseResourceActivityCommand): Promise<number>;
  /** Ordered by `lastEventAt DESC, id DESC`. */
  list(query: ActivityQuery): Promise<readonly ActivityEntry[]>;
}
