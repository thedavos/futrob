import type { ComponentProps } from "react";
import type {
  ProviderHealthResponse,
  RosterInvitationStatusDto,
  CompetitionDisputeDto,
  DisputeRow,
  CompetitionEntryStatusDto,
  CompetitionEncounterStatusDto,
  CompetitionStatusDto,
} from "@futrob/api-contracts";
import type { Badge, Icon } from "@futrob/ui";
import {
  ArchiveIcon,
  ArrowCounterClockwiseIcon,
  CalendarBlankIcon,
  CheckCircleIcon,
  ClockIcon,
  FlagCheckeredIcon,
  PauseCircleIcon,
  PencilSimpleIcon,
  ScalesIcon,
  SealCheckIcon,
  TagIcon,
  TrophyIcon,
  UserPlusIcon,
  WarningCircleIcon,
  WarningIcon,
  XCircleIcon,
} from "@phosphor-icons/react";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";

export type StatusBadgeVariant = NonNullable<ComponentProps<typeof Badge>["variant"]>;
export type CompetitionDisputeStatus = CompetitionDisputeDto["status"];
export type SanctionStatus = "active" | "revoked";
export type PlanStatusKind = "default" | "active" | "trialing" | "past_due" | "lapsed";

export type StatusBadgeSpec<V extends StatusBadgeVariant = StatusBadgeVariant> = {
  readonly variant: V;
  readonly icon: Icon;
  readonly labelKey: ParameterlessMessageKey;
};

export type CompetitionBadgeVariant = "primary" | "info" | "neutral" | "warning" | "outline";

/** Exhaustive status map for competitions. */
export const COMPETITION_STATUS_BADGE = {
  draft: {
    variant: "outline",
    icon: PencilSimpleIcon,
    labelKey: "org.home.status.draft",
  },
  registration: {
    variant: "info",
    icon: UserPlusIcon,
    labelKey: "org.home.status.registration",
  },
  published: {
    variant: "primary",
    icon: TrophyIcon,
    labelKey: "org.home.status.published",
  },
  paused: {
    variant: "warning",
    icon: PauseCircleIcon,
    labelKey: "org.home.status.paused",
  },
  finished: {
    variant: "neutral",
    icon: FlagCheckeredIcon,
    labelKey: "org.home.status.finished",
  },
  archived: {
    variant: "outline",
    icon: ArchiveIcon,
    labelKey: "org.home.status.archived",
  },
} as const satisfies Record<CompetitionStatusDto, StatusBadgeSpec<CompetitionBadgeVariant>>;

/** Exhaustive status map for encounters. Only `official` uses `approved` (design.md). */
export const ENCOUNTER_STATUS_BADGE = {
  scheduled: {
    variant: "neutral",
    icon: CalendarBlankIcon,
    labelKey: "encounters.list.status.scheduled",
  },
  awaiting_result: {
    variant: "warning",
    icon: ClockIcon,
    labelKey: "encounters.list.status.awaiting_result",
  },
  official: {
    variant: "approved",
    icon: SealCheckIcon,
    labelKey: "encounters.list.status.official",
  },
} as const satisfies Record<CompetitionEncounterStatusDto, StatusBadgeSpec>;

/** Exhaustive status map for disputes / organizer review queue. */
export const DISPUTE_STATUS_BADGE = {
  disputed: {
    variant: "destructive",
    icon: ScalesIcon,
    labelKey: "disputes.list.status.disputed",
  },
  organizer_review: {
    variant: "warning",
    icon: ClockIcon,
    labelKey: "disputes.list.status.organizer_review",
  },
} as const satisfies Record<CompetitionDisputeStatus, StatusBadgeSpec>;

/** Exhaustive status map for disciplinary sanctions. */
export const SANCTION_STATUS_BADGE = {
  active: {
    variant: "warning",
    icon: WarningIcon,
    labelKey: "sanctions.status.active",
  },
  revoked: {
    variant: "outline",
    icon: ArrowCounterClockwiseIcon,
    labelKey: "sanctions.status.revoked",
  },
} as const satisfies Record<SanctionStatus, StatusBadgeSpec>;

/** Exhaustive status map for organization billing plans (`approved` reserved for official results). */
export const PLAN_STATUS_BADGE = {
  default: {
    variant: "neutral",
    icon: TagIcon,
    labelKey: "billing.plan.status.default",
  },
  active: {
    variant: "primary",
    icon: CheckCircleIcon,
    labelKey: "billing.plan.status.active",
  },
  trialing: {
    variant: "info",
    icon: ClockIcon,
    labelKey: "billing.plan.status.trialingShort",
  },
  past_due: {
    variant: "warning",
    icon: WarningCircleIcon,
    labelKey: "billing.plan.status.past_due",
  },
  lapsed: {
    variant: "outline",
    icon: ArrowCounterClockwiseIcon,
    labelKey: "billing.plan.status.lapsedShort",
  },
} as const satisfies Record<PlanStatusKind, StatusBadgeSpec>;

export const ENTRY_STATUS_BADGE = {
  pending: { variant: "warning", icon: ClockIcon, labelKey: "org.teams.entry.pending" },
  approved: { variant: "primary", icon: CheckCircleIcon, labelKey: "org.teams.entry.approved" },
  rejected: { variant: "destructive", icon: XCircleIcon, labelKey: "org.teams.entry.rejected" },
} as const satisfies Record<CompetitionEntryStatusDto, StatusBadgeSpec>;

export const INVITATION_STATUS_BADGE = {
  pending: { variant: "warning", icon: ClockIcon, labelKey: "player.invitations.status.pending" },
  accepted: {
    variant: "primary",
    icon: CheckCircleIcon,
    labelKey: "player.invitations.status.accepted",
  },
  declined: {
    variant: "destructive",
    icon: XCircleIcon,
    labelKey: "player.invitations.status.declined",
  },
  expired: { variant: "neutral", icon: ClockIcon, labelKey: "player.invitations.status.expired" },
  revoked: {
    variant: "outline",
    icon: ArrowCounterClockwiseIcon,
    labelKey: "player.invitations.status.revoked",
  },
} as const satisfies Record<RosterInvitationStatusDto, StatusBadgeSpec>;

const BILLING_DISPUTE_STATUS = {
  open: { variant: "warning", icon: ClockIcon, labelKey: "billing.disputes.open" },
  review: { variant: "info", icon: ScalesIcon, labelKey: "billing.disputes.review" },
  won: { variant: "primary", icon: CheckCircleIcon, labelKey: "billing.disputes.won" },
  lost: { variant: "destructive", icon: XCircleIcon, labelKey: "billing.disputes.lost" },
  closed: { variant: "neutral", icon: ArchiveIcon, labelKey: "billing.disputes.closed" },
} as const satisfies Record<DisputeRow["status"], StatusBadgeSpec>;

const PROVIDER_HEALTH_STATUS = {
  healthy: { variant: "primary", icon: CheckCircleIcon, labelKey: "providerHealth.status.healthy" },
  degraded: {
    variant: "warning",
    icon: WarningCircleIcon,
    labelKey: "providerHealth.status.degraded",
  },
  unavailable: {
    variant: "destructive",
    icon: XCircleIcon,
    labelKey: "providerHealth.status.unavailable",
  },
  unknown: { variant: "neutral", icon: ClockIcon, labelKey: "providerHealth.status.unknown" },
} as const satisfies Record<ProviderHealthResponse["status"], StatusBadgeSpec>;

export type StatusBadgeTarget =
  | { readonly domain: "invitation"; readonly status: RosterInvitationStatusDto }
  | { readonly domain: "providerHealth"; readonly status: ProviderHealthResponse["status"] }
  | { readonly domain: "billingDispute"; readonly status: DisputeRow["status"] }
  | { readonly domain: "entry"; readonly status: CompetitionEntryStatusDto }
  | { readonly domain: "competition"; readonly status: CompetitionStatusDto }
  | { readonly domain: "encounter"; readonly status: CompetitionEncounterStatusDto }
  | { readonly domain: "dispute"; readonly status: CompetitionDisputeStatus }
  | { readonly domain: "sanction"; readonly status: SanctionStatus }
  | { readonly domain: "plan"; readonly status: PlanStatusKind };

export type StatusBadgeDomain = StatusBadgeTarget["domain"];

export function statusBadgeSpec(target: StatusBadgeTarget): StatusBadgeSpec {
  switch (target.domain) {
    case "providerHealth":
      return PROVIDER_HEALTH_STATUS[target.status];
    case "billingDispute":
      return BILLING_DISPUTE_STATUS[target.status];
    case "invitation":
      return INVITATION_STATUS_BADGE[target.status];
    case "entry":
      return ENTRY_STATUS_BADGE[target.status];
    case "competition":
      return COMPETITION_STATUS_BADGE[target.status];
    case "encounter":
      return ENCOUNTER_STATUS_BADGE[target.status];
    case "dispute":
      return DISPUTE_STATUS_BADGE[target.status];
    case "sanction":
      return SANCTION_STATUS_BADGE[target.status];
    case "plan":
      return PLAN_STATUS_BADGE[target.status];
    default: {
      const _exhaustive: never = target;
      return _exhaustive;
    }
  }
}
