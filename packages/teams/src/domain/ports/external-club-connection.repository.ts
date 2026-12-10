import type { TeamId } from "@futrob/shared-kernel";
import type {
  ExternalClubConnection,
  ExternalClubConnectionDraft,
} from "../entities/external-club-connection.ts";

export interface ExternalClubConnectionRepository {
  findByTeam(teamId: TeamId): Promise<ExternalClubConnection | null>;
  /**
   * Saves the declared club. The stored crest survives only when provider, club, edition and
   * platform are unchanged; connecting any other club clears it in the same write.
   */
  upsert(connection: ExternalClubConnectionDraft): Promise<ExternalClubConnection>;
}
