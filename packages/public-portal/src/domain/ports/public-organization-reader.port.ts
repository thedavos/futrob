import type { OrganizationId } from "@futrob/shared-kernel";
import type {
  CalendarDate,
  CompetitionCover,
  CompetitionExploreListing,
  CompetitionFormat,
  CompetitionStatus,
} from "@futrob/competitions";
import type { PublicCompetitionKey } from "../public-competition-key.ts";

export interface PublicOrganizationSource {
  readonly organizationId: OrganizationId;
  readonly slug: string;
  readonly name: string;
  /** Storage key of the uploaded logo; null for the monogram. Never published. */
  readonly logoKey: string | null;
}

/** One competition of the organization, in any status; the use case applies visibility. */
export interface PublicOrganizationCompetitionSource {
  readonly key: PublicCompetitionKey;
  readonly name: string;
  readonly status: CompetitionStatus;
  readonly format: CompetitionFormat;
  readonly startsOn: CalendarDate | null;
  readonly endsOn: CalendarDate | null;
  readonly cover: CompetitionCover;
  readonly exploreListing: CompetitionExploreListing;
  readonly updatedAt: Date;
}

export interface PublicOrganizationReaderPort {
  findBySlug(slug: string): Promise<PublicOrganizationSource | null>;
  listCompetitions(
    organizationId: OrganizationId,
  ): Promise<readonly PublicOrganizationCompetitionSource[]>;
}
