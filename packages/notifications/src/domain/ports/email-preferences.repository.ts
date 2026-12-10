import type { ActorId } from "@futrob/shared-kernel";
import type { EmailPreferences } from "../entities/email-preferences.ts";

export interface EmailPreferencesRepository {
  findByActor(actorId: ActorId): Promise<EmailPreferences | null>;
  /** The stored rows of these actors, in no order; an actor without one is left out. */
  findByActors(actorIds: readonly ActorId[]): Promise<readonly EmailPreferences[]>;
  findByUnsubscribeToken(token: string): Promise<EmailPreferences | null>;
  /** Stores `preferences` unless the actor has a row; returns the stored row either way. */
  insertIfAbsent(preferences: EmailPreferences): Promise<EmailPreferences>;
  save(preferences: EmailPreferences): Promise<EmailPreferences>;
}
