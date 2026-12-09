import type {
  ActorId,
  CompetitionId,
  EncounterId,
  OrganizationId,
  TeamId,
} from "@futrob/shared-kernel";
import type { ExternalReference, ProviderPlayerMatchStats } from "@futrob/game-data";

export type OfficialResultStatus = "approved" | "voided";

/**
 * How the snapshot became official. `administrative` is an operator decision recorded
 * without a Team agreement: a manual result, a walkover or an administrative defeat (#356).
 */
export type OfficialResultApprovalBasis =
  | "team_agreement"
  | "operator_resolution"
  | "administrative";

/** Where an official slot's score comes from. */
export type OfficialResultSlotSource = "provider" | "administrative";

/** A slot backed by a provider match. */
export interface ProviderOfficialResultSlot {
  readonly officialSlot: 1 | 2;
  /** Absent on rows that predate administrative slots; read as `provider`. */
  readonly source?: "provider";
  readonly providerMatchRef: ExternalReference;
  readonly homeExternalClubId: string;
  readonly awayExternalClubId: string;
  readonly homeGoals: number;
  readonly awayGoals: number;
  readonly occurredAt: Date;
  readonly gameEdition: string;
  readonly platform: string;
  readonly players: readonly ProviderPlayerMatchStats[];
  /**
   * Team each provider side's club stood for when the result was approved, so later
   * re-links of ExternalClubConnections cannot reinterpret it. Null when the club was not
   * connected to either Encounter team; absent on rows that predate it.
   */
  readonly homeTeamId?: TeamId | null;
  readonly awayTeamId?: TeamId | null;
}

/**
 * A slot whose score an operator decided. It has no provider match, clubs or player lines;
 * its sides are the Encounter's home and away Teams and it occurred at the slot's start.
 */
export interface AdministrativeOfficialResultSlot {
  readonly officialSlot: 1 | 2;
  readonly source: "administrative";
  readonly homeTeamId: TeamId;
  readonly awayTeamId: TeamId;
  readonly homeGoals: number;
  readonly awayGoals: number;
  readonly occurredAt: Date;
  /** Always empty: nobody's individual statistics come from an administrative slot. */
  readonly players: readonly ProviderPlayerMatchStats[];
}

export type OfficialResultSlotSnapshot =
  | ProviderOfficialResultSlot
  | AdministrativeOfficialResultSlot;

/** Score-only projection of a slot: goals and frozen Encounter Teams, without player lines. */
export interface OfficialResultScoreSlot {
  readonly officialSlot: 1 | 2;
  readonly homeTeamId?: TeamId | null;
  readonly awayTeamId?: TeamId | null;
  readonly homeGoals: number;
  readonly awayGoals: number;
}

/** Lightweight projection of an OfficialResult for calendars, brackets and encounter lists. */
export interface OfficialResultScoreSummary {
  readonly encounterId: EncounterId;
  readonly revision: number;
  readonly status: OfficialResultStatus;
  readonly slots: readonly OfficialResultScoreSlot[];
  readonly administrativeDecision?: AdministrativeDecision | null;
}

export function isAdministrativeSlot(
  slot: OfficialResultSlotSnapshot,
): slot is AdministrativeOfficialResultSlot {
  return slot.source === "administrative";
}

export function officialSlotSource(slot: OfficialResultSlotSnapshot): OfficialResultSlotSource {
  return isAdministrativeSlot(slot) ? "administrative" : "provider";
}

export type AdministrativeResultKind = "manual_result" | "walkover" | "administrative_defeat";

/** What the operator decided. `winningTeamId` is null only for a manual result. */
export interface AdministrativeDecision {
  readonly kind: AdministrativeResultKind;
  readonly winningTeamId: TeamId | null;
}

/** Decision elsewhere in the product that the administrative result carries out. */
export interface AdministrativeResultOrigin {
  readonly type: "schedule_change_request" | "sanction";
  readonly id: string;
}

export interface OfficialResult {
  readonly id: string;
  readonly encounterId: EncounterId;
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
  readonly revision: number;
  readonly status: OfficialResultStatus;
  readonly slots: readonly OfficialResultSlotSnapshot[];
  readonly approvedAt: Date;
  readonly approvedBy: ActorId;
  /** Negotiation that produced this revision; absent on rows that predate it. */
  readonly selectionId?: string | null;
  /** Null for an administrative result, which no Team proposed. */
  readonly proposalId?: string | null;
  readonly approvalBasis?: OfficialResultApprovalBasis | null;
  /** Set only when `approvalBasis` is `administrative`. */
  readonly administrativeDecision?: AdministrativeDecision | null;
}
