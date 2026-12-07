import { BILLING_PERMISSION } from "@futrob/billing";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import { RESULT_PERMISSION } from "@futrob/results";
import { ENCOUNTER_PERMISSION } from "@futrob/scheduling";
import { STATISTICS_PERMISSION } from "@futrob/statistics";
import { TEAM_PERMISSION } from "@futrob/teams";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";

/** Every permission the bounded contexts declare; the catalogs label each one. */
export const KNOWN_PERMISSIONS = [
  ...Object.values(ORGANIZATION_PERMISSION),
  ...Object.values(COMPETITION_PERMISSION),
  ...Object.values(ENCOUNTER_PERMISSION),
  ...Object.values(RESULT_PERMISSION),
  ...Object.values(TEAM_PERMISSION),
  ...Object.values(STATISTICS_PERMISSION),
  ...Object.values(BILLING_PERMISSION),
] as const;

export type KnownPermission = (typeof KNOWN_PERMISSIONS)[number];

const KNOWN = new Set<string>(KNOWN_PERMISSIONS);

export type PermissionCopy = {
  readonly label: ParameterlessMessageKey;
  readonly description: ParameterlessMessageKey;
};

/**
 * Localized name and description of a permission. A permission this build does not know
 * (a newer API) gets a generic label, never its technical key.
 */
export function permissionCopy(permission: string): PermissionCopy {
  if (!isKnownPermission(permission)) {
    return { label: "permissions.unknown.label", description: "permissions.unknown.description" };
  }
  return {
    label: `permissions.${permission}.label`,
    description: `permissions.${permission}.description`,
  };
}

function isKnownPermission(permission: string): permission is KnownPermission {
  return KNOWN.has(permission);
}

/**
 * What an organizer may delegate to staff, grouped by the job it covers. Each permission
 * is granted on one competition or on the whole organization; the API re-checks authority.
 */
export const DELEGABLE_PERMISSION_GROUPS = [
  {
    label: "permissions.group.schedule",
    permissions: [ENCOUNTER_PERMISSION.scheduleManage, ENCOUNTER_PERMISSION.rescheduleResolve],
  },
  {
    label: "permissions.group.results",
    // Team representatives propose and answer selections; operators approve and settle disputes.
    permissions: [RESULT_PERMISSION.resultApprove],
  },
  {
    label: "permissions.group.entries",
    permissions: [
      COMPETITION_PERMISSION.participantsManage,
      COMPETITION_PERMISSION.invitationsManage,
    ],
  },
  {
    label: "permissions.group.sanctions",
    permissions: [COMPETITION_PERMISSION.sanctionsManage, COMPETITION_PERMISSION.sanctionsRead],
  },
  {
    label: "permissions.group.competition",
    permissions: [COMPETITION_PERMISSION.update, COMPETITION_PERMISSION.publish],
  },
] as const satisfies readonly {
  readonly label: ParameterlessMessageKey;
  readonly permissions: readonly KnownPermission[];
}[];

export type DelegablePermission =
  (typeof DELEGABLE_PERMISSION_GROUPS)[number]["permissions"][number];
