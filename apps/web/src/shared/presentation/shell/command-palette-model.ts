import { COMPETITION_PERMISSION } from "@futrob/competitions";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import type { CapabilityState } from "@/context/permissions.ts";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import {
  contextNavFor,
  generalNavFor,
  resolveActiveNavHref,
  type ShellNavIconId,
  type ShellNavItem,
} from "./nav-registry.ts";
import {
  WORKSPACE_SELECTION_KIND,
  isSameWorkspaceSelection,
  type WorkspaceSelection,
} from "./workspace-selection.ts";
import type {
  WorkspaceSelectorModel,
  WorkspaceSelectorOrgOption,
} from "./workspace-selector-model.ts";
import { workspaceRoleMessageKey } from "./workspace-role-icons.ts";

export type CommandPaletteGroupId =
  | "pages"
  | "competitionPages"
  | "organizationPages"
  | "spaces"
  | "actions";

export type CommandPaletteIconKind =
  | { readonly kind: "nav"; readonly icon: ShellNavIconId }
  | { readonly kind: "competition" }
  | { readonly kind: "organization" }
  | { readonly kind: "club" }
  | { readonly kind: "action" };

export type CommandPaletteAction =
  | {
      readonly kind: "navigate";
      readonly href: string;
      readonly selection?: WorkspaceSelection;
    }
  | { readonly kind: "select-workspace"; readonly selection: WorkspaceSelection }
  | { readonly kind: "select-club"; readonly externalClubId: string }
  | {
      readonly kind: "create-competition";
      readonly permittedHostOrganizations?: readonly WorkspaceSelectorOrgOption[];
    }
  | { readonly kind: "create-organization" }
  | { readonly kind: "add-club" };

export type CommandPaletteItem = {
  readonly id: string;
  readonly group: CommandPaletteGroupId;
  readonly label: string;
  readonly subtitle?: string;
  readonly workspaceRole?: string;
  readonly keywords: readonly string[];
  /** When true, at least one search token must match `label` (not only `subtitle`). */
  readonly requireLabelMatch?: boolean;
  readonly icon: CommandPaletteIconKind;
  readonly active?: boolean;
  readonly action: CommandPaletteAction;
};

export type CommandPaletteGroup = {
  readonly id: CommandPaletteGroupId;
  readonly category: "pages" | "spaces" | "actions";
  readonly label: string;
  readonly items: readonly CommandPaletteItem[];
};

export type CommandPaletteResult = {
  readonly groups: readonly CommandPaletteGroup[];
  readonly flatItems: readonly CommandPaletteItem[];
  readonly totalAvailable: number;
  readonly isLoadingScopes: boolean;
};

export type ScopeAccessMap = ReadonlyMap<string, CapabilityState>;

const GROUP_ORDER: readonly CommandPaletteGroupId[] = [
  "pages",
  "competitionPages",
  "organizationPages",
  "spaces",
  "actions",
];

const GROUP_LABELS = {
  pages: "shell.commandPalette.group.personal",
  competitionPages: "shell.commandPalette.group.competitions",
  organizationPages: "shell.commandPalette.group.organizations",
  spaces: "shell.commandPalette.group.spaces",
  actions: "shell.commandPalette.group.actions",
} as const satisfies Record<CommandPaletteGroupId, ParameterlessMessageKey>;

export function organizationScopeKey(organizationId: string): string {
  return `org:${organizationId}`;
}

export function competitionScopeKey(organizationId: string | null, competitionId: string): string {
  return `comp:${organizationId ?? ""}:${competitionId}`;
}

export function selectionScopeKey(selection: WorkspaceSelection): string {
  switch (selection.kind) {
    case WORKSPACE_SELECTION_KIND.personal:
      return "personal";
    case WORKSPACE_SELECTION_KIND.organization:
      return organizationScopeKey(selection.organizationId);
    case WORKSPACE_SELECTION_KIND.competition:
      return competitionScopeKey(selection.organizationId, selection.competitionId);
    default: {
      const _exhaustive: never = selection;
      return _exhaustive;
    }
  }
}

export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replaceAll(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

function matchesQuery(item: CommandPaletteItem, tokens: readonly string[]): boolean {
  if (tokens.length === 0) return true;
  const haystack = normalizeSearchText(
    [item.label, item.group === "pages" ? "" : (item.subtitle ?? ""), ...item.keywords].join(" "),
  );
  if (!tokens.every((token) => haystack.includes(token))) return false;
  if (item.requireLabelMatch) {
    const labelText = normalizeSearchText(item.label);
    return tokens.some((token) => labelText.includes(token));
  }
  return true;
}

type ActiveWorkspaceNav = {
  readonly items: readonly ShellNavItem[];
  readonly loading: boolean;
};

function activeWorkspaceNavItems(
  selection: WorkspaceSelection,
  activeCapability: CapabilityState,
  t: Translator,
): ActiveWorkspaceNav {
  if (selection.kind === WORKSPACE_SELECTION_KIND.personal) {
    return { items: generalNavFor(selection, undefined, t).items, loading: false };
  }
  if (activeCapability.status === "loading") {
    return { items: [], loading: true };
  }
  if (activeCapability.status === "unavailable") {
    return { items: [], loading: false };
  }
  const context = contextNavFor(selection, activeCapability.allowed, t);
  const items =
    context.items.length > 0
      ? context.items
      : generalNavFor(selection, activeCapability.allowed, t).items;
  return { items, loading: false };
}

/**
 * Builds the Command Palette sections reusing `WorkspaceSelectorModel` and `nav-registry`,
 * validating every gated destination against its scope's server-resolved `EffectiveAccess`.
 * Unresolved or failed scopes fail closed so denied destinations never appear.
 */
export function buildCommandPaletteResult(input: {
  readonly selection: WorkspaceSelection;
  readonly pathname: string;
  readonly model: WorkspaceSelectorModel;
  readonly activeCapability: CapabilityState;
  readonly scopeAccess: ScopeAccessMap;
  readonly query: string;
  readonly t: Translator;
}): CommandPaletteResult {
  const { selection, pathname, model, activeCapability, scopeAccess, query, t } = input;
  const normalizedQuery = normalizeSearchText(query);
  const tokens = normalizedQuery ? normalizedQuery.split(/\s+/).filter(Boolean) : [];
  const hasSearch = tokens.length > 0;

  let isLoadingScopes = false;
  const allItems: CommandPaletteItem[] = [];

  // 1. Active workspace pages from nav-registry (gated by active scope EffectiveAccess).
  const activeNav = activeWorkspaceNavItems(selection, activeCapability, t);
  if (activeNav.loading) isLoadingScopes = true;
  const activeHref = resolveActiveNavHref(pathname, activeNav.items);
  const club =
    selection.kind === "personal"
      ? (model.clubs.find((item) => item.externalClubId === selection.externalClubId) ??
        model.clubs[0])
      : undefined;
  for (const navItem of activeNav.items) {
    allItems.push({
      id: `page:active:${navItem.id}:${navItem.href}`,
      group: "pages",
      label: navItem.label,
      subtitle: navItem.id === "matches" || navItem.id === "statistics" ? club?.name : undefined,
      keywords: [navItem.id, navItem.href],
      icon: { kind: "nav", icon: navItem.icon ?? "home" },
      active: activeHref === navItem.href,
      action: { kind: "navigate", href: navItem.href },
    });
  }

  // 2. Competitions from WorkspaceSelectorModel (each validated against its own scope EffectiveAccess).
  for (const competition of model.competitions) {
    const compSelection: WorkspaceSelection = {
      kind: WORKSPACE_SELECTION_KIND.competition,
      competitionId: competition.competitionId,
      organizationId: competition.organizationId,
      label: competition.name,
    };
    const isCurrent = isSameWorkspaceSelection(selection, compSelection);
    const scopeKey = competitionScopeKey(competition.organizationId, competition.competitionId);
    const access = isCurrent ? activeCapability : scopeAccess.get(scopeKey);

    if (!access || access.status === "loading") {
      isLoadingScopes = true;
      continue;
    }
    if (access.status === "unavailable") continue;
    if (!access.allowed.has(COMPETITION_PERMISSION.read)) continue;

    const roleLabel = t(workspaceRoleMessageKey(competition.role));
    allItems.push({
      id: `comp:${competition.competitionId}`,
      group: "spaces",
      label: competition.name,
      subtitle: roleLabel,
      keywords: [roleLabel, t("shell.workspace.competitions")],
      icon: { kind: "competition" },
      active: isCurrent,
      action: { kind: "select-workspace", selection: compSelection },
    });

    // When searching, surface permitted sub-pages inside other competitions too.
    if (hasSearch && !isCurrent) {
      const subPages = contextNavFor(compSelection, access.allowed, t).items;
      for (const page of subPages) {
        if (page.id === "overview") continue;
        allItems.push({
          id: `page:comp:${competition.competitionId}:${page.id}`,
          group: "competitionPages",
          label: page.label,
          subtitle: competition.name,
          workspaceRole: roleLabel,
          keywords: [competition.name, page.id, page.href],
          requireLabelMatch: true,
          icon: { kind: "competition" },
          action: { kind: "navigate", href: page.href, selection: compSelection },
        });
      }
    }
  }

  // 3. Organizations from WorkspaceSelectorModel (validated against each org's EffectiveAccess).
  const permittedHostOrganizations: WorkspaceSelectorOrgOption[] = [];
  let hostAccessPending = false;

  for (const organization of model.organizations) {
    const orgSelection: WorkspaceSelection = {
      kind: WORKSPACE_SELECTION_KIND.organization,
      organizationId: organization.organizationId,
      label: organization.name,
    };
    const isCurrent = isSameWorkspaceSelection(selection, orgSelection);
    const scopeKey = organizationScopeKey(organization.organizationId);
    const access = isCurrent ? activeCapability : scopeAccess.get(scopeKey);

    if (!access || access.status === "loading") {
      isLoadingScopes = true;
      if (
        model.eligibleHostOrganizations.some(
          (candidate) => candidate.organizationId === organization.organizationId,
        )
      ) {
        hostAccessPending = true;
      }
      continue;
    }
    if (access.status === "unavailable") continue;

    if (access.allowed.has(COMPETITION_PERMISSION.update)) {
      permittedHostOrganizations.push(organization);
    }

    if (!access.allowed.has(ORGANIZATION_PERMISSION.read)) continue;

    const roleLabel = t(workspaceRoleMessageKey(organization.role));
    allItems.push({
      id: `org:${organization.organizationId}`,
      group: "spaces",
      label: organization.name,
      subtitle: roleLabel,
      keywords: [roleLabel, t("shell.workspace.organizations")],
      icon: { kind: "organization" },
      active: isCurrent,
      action: { kind: "select-workspace", selection: orgSelection },
    });

    // When searching, surface permitted sub-pages inside other organizations too.
    if (hasSearch && !isCurrent) {
      const subPages = generalNavFor(orgSelection, access.allowed, t).items;
      for (const page of subPages) {
        if (page.id === "home") continue;
        allItems.push({
          id: `page:org:${organization.organizationId}:${page.id}`,
          group: "organizationPages",
          label: page.label,
          subtitle: organization.name,
          workspaceRole: roleLabel,
          keywords: [organization.name, page.id, page.href],
          requireLabelMatch: true,
          icon: { kind: "organization" },
          action: { kind: "navigate", href: page.href, selection: orgSelection },
        });
      }
    }
  }

  // 4. Associated EA Clubs (personal space, not permission-gated).
  for (const club of model.clubs) {
    const isCurrent =
      selection.kind === WORKSPACE_SELECTION_KIND.personal &&
      selection.externalClubId === club.externalClubId;
    const roleLabel = t(workspaceRoleMessageKey(club.role));
    allItems.push({
      id: `club:${club.externalClubId}`,
      group: "spaces",
      label: club.name,
      subtitle: roleLabel,
      keywords: [roleLabel, t("shell.workspace.eaClubs"), club.externalClubId],
      icon: { kind: "club" },
      active: isCurrent,
      action: { kind: "select-club", externalClubId: club.externalClubId },
    });
  }

  // 5. Actions reused from WorkspaceSelector (create-competition gated by EffectiveAccess).
  if (model.createCompetitionIntent.kind === "create-organization") {
    allItems.push({
      id: "action:create-competition",
      group: "actions",
      label: t("shell.workspace.createCompetition"),
      keywords: [t("shell.workspace.competitions")],
      icon: { kind: "action" },
      action: { kind: "create-competition" },
    });
  } else if (!hostAccessPending && permittedHostOrganizations.length > 0) {
    allItems.push({
      id: "action:create-competition",
      group: "actions",
      label: t("shell.workspace.createCompetition"),
      keywords: [
        t("shell.workspace.competitions"),
        ...permittedHostOrganizations.map((org) => org.name),
      ],
      icon: { kind: "action" },
      action: { kind: "create-competition", permittedHostOrganizations },
    });
  }

  allItems.push({
    id: "action:create-organization",
    group: "actions",
    label: t("shell.workspace.createOrganization"),
    keywords: [t("shell.workspace.organizations")],
    icon: { kind: "action" },
    action: { kind: "create-organization" },
  });

  allItems.push({
    id: "action:add-club",
    group: "actions",
    label: t("shell.workspace.addClub"),
    keywords: [t("shell.workspace.eaClubs")],
    icon: { kind: "action" },
    action: { kind: "add-club" },
  });

  const filtered = allItems.filter((item) => matchesQuery(item, tokens));
  const groups: CommandPaletteGroup[] = [];
  for (const groupId of GROUP_ORDER) {
    const items = filtered.filter((item) => item.group === groupId);
    if (items.length > 0) {
      groups.push({
        id: groupId,
        category: groupId === "actions" || groupId === "spaces" ? groupId : "pages",
        label:
          groupId === "pages" && selection.kind !== "personal"
            ? selection.label?.trim() || t("shell.commandPalette.group.current")
            : t(GROUP_LABELS[groupId]),
        items,
      });
    }
  }

  const flatItems = groups.flatMap((group) => group.items);
  return {
    groups,
    flatItems,
    totalAvailable: allItems.length,
    isLoadingScopes,
  };
}
