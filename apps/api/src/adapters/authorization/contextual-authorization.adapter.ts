import { COMPETITION_ROLE_PERMISSIONS } from "@futrob/competitions";
import { ENCOUNTER_PERMISSION } from "@futrob/scheduling";
import { STATISTICS_PERMISSION } from "@futrob/statistics";
import type {
  ActorId,
  AuthorizationBatchPort,
  AuthorizationDecision,
  AuthorizationPort,
  AuthorizationScope,
  EffectiveAccess,
  OrganizationId,
  Permission,
} from "@futrob/shared-kernel";
import { Panic } from "@futrob/shared-kernel";
import { ROSTER_ROLE_PERMISSIONS, type CompetitionRosterMembership } from "@futrob/teams";
import type { EncounterScheduleSnapshot as EncounterAuthorizationSnapshot } from "@futrob/scheduling";
import type { AuthorizationRequestMemo } from "@/context/authorization-request-memo.ts";
import {
  openAuthorizationRequestMemo,
  readsMayOverlap,
  resolveOncePerRequest,
} from "./scope-resolution-memo.ts";

import {
  ALL_PERMISSIONS,
  contextualCompetitionRolePermissions,
  contextualOrganizationRolePermissions,
} from "./contextual-role-permissions.ts";
import {
  mostSpecificScope,
  resolvePermission,
  uniquePermissions,
  type Layer,
} from "./contextual-resolution.ts";
import {
  layerSources,
  siblingTeamsOf,
  startScopeReads,
  type AuthorizationSources,
  type LayerSources,
} from "./contextual-sources.ts";

export type { EncounterAuthorizationReader } from "./contextual-sources.ts";
export {
  ALL_PERMISSIONS,
  contextualCompetitionRolePermissions,
  contextualOrganizationRolePermissions,
} from "./contextual-role-permissions.ts";

type ResolvedLayers =
  | { readonly ok: true; readonly layers: readonly Layer[] }
  | { readonly ok: false; readonly reason: "scope-not-found" | "scope-mismatch" };

type Grants = Awaited<ReturnType<AuthorizationSources["grants"]["listForActorAndScopes"]>>;

/** Everything a decision on one scope needs: its layers and the actor's grants over them. */
type ScopeResolution =
  | { readonly ok: true; readonly layers: readonly Layer[]; readonly grants: Grants }
  | { readonly ok: false; readonly reason: "scope-not-found" | "scope-mismatch" };

export type ContextualAuthorizationOptions = Readonly<{
  /** Defaults to the open read-only request's memo, never inside a transaction. */
  requestMemo?: () => AuthorizationRequestMemo | undefined;
}>;

export class ContextualAuthorizationAdapter implements AuthorizationPort, AuthorizationBatchPort {
  constructor(
    private readonly deps: AuthorizationSources,
    private readonly options: ContextualAuthorizationOptions = {},
  ) {}

  async decide(request: {
    readonly actorId: ActorId;
    readonly permission: Permission;
    readonly scope: AuthorizationScope;
  }): Promise<AuthorizationDecision> {
    const [decision] = await this.decideEach({
      actorId: request.actorId,
      permission: request.permission,
      scopes: [request.scope],
    });
    if (!decision) throw new Panic("decideEach returned no decision for one scope");
    return decision;
  }

  async decideEach(input: {
    readonly actorId: ActorId;
    readonly permission: Permission;
    readonly scopes: readonly AuthorizationScope[];
  }): Promise<readonly AuthorizationDecision[]> {
    const resolutions = await this.resolveScopes(input.actorId, input.scopes);
    return input.scopes.map((scope, index): AuthorizationDecision => {
      const resolution = resolutions[index];
      if (!resolution?.ok) {
        return {
          allowed: false,
          permission: input.permission,
          scope,
          reason: resolution?.reason ?? "scope-not-found",
        };
      }
      const result = resolvePermission(input.permission, resolution.layers, resolution.grants);
      return {
        allowed: result.allowed,
        permission: input.permission,
        scope,
        reason: result.assigned ? (result.allowed ? "allowed" : "denied") : "no-assignment",
      };
    });
  }

  async getEffectiveAccess(input: {
    readonly actorId: ActorId;
    readonly scope: AuthorizationScope;
    readonly permissions?: readonly Permission[];
  }): Promise<EffectiveAccess> {
    const [access] = await this.getEffectiveAccessBatch({
      actorId: input.actorId,
      requests: [{ scope: input.scope, permissions: input.permissions }],
    });
    if (!access) throw new Panic("getEffectiveAccessBatch returned no access for one scope");
    return access;
  }

  async getEffectiveAccessBatch(input: {
    readonly actorId: ActorId;
    readonly requests: readonly {
      readonly scope: AuthorizationScope;
      readonly permissions?: readonly Permission[];
    }[];
  }): Promise<readonly EffectiveAccess[]> {
    if (input.requests.length === 0) return [];
    const resolutions = await this.resolveScopes(
      input.actorId,
      input.requests.map((request) => request.scope),
    );
    return input.requests.map((request, index): EffectiveAccess => {
      const resolved = resolutions[index];
      const requested = uniquePermissions(request.permissions ?? ALL_PERMISSIONS);
      if (!resolved?.ok) {
        const decidedAt = mostSpecificScope(request.scope);
        return {
          actorId: input.actorId,
          scope: request.scope,
          roles: [],
          permissions: requested.map((permission) => ({ permission, allowed: false, decidedAt })),
        };
      }
      return {
        actorId: input.actorId,
        scope: request.scope,
        roles: resolved.layers.flatMap((layer) => layer.roles),
        permissions: requested.map((permission) => {
          const { allowed, decidedAt } = resolvePermission(
            permission,
            resolved.layers,
            resolved.grants,
          );
          return { permission, allowed, decidedAt };
        }),
      };
    });
  }

  private resolveScopes(actorId: ActorId, scopes: readonly AuthorizationScope[]) {
    if (scopes.length === 0) return Promise.resolve([]);
    return resolveOncePerRequest({
      memo: (this.options.requestMemo ?? openAuthorizationRequestMemo)(),
      actorId,
      scopes,
      load: (missing) => this.loadScopes(actorId, missing),
    });
  }

  private async loadScopes(
    actorId: ActorId,
    scopes: readonly AuthorizationScope[],
  ): Promise<readonly ScopeResolution[]> {
    const sources = await this.sourcesFor(scopes);
    const resolved = await Promise.all(
      scopes.map((scope) => this.resolveLayers(actorId, scope, sources)),
    );
    const grants = await this.grantsFor(actorId, scopes, resolved);
    return scopes.map((scope, index): ScopeResolution => {
      const layers = resolved[index];
      if (!layers?.ok) return { ok: false, reason: layers?.reason ?? "scope-not-found" };
      return {
        ok: true,
        layers: layers.layers,
        grants: grants.get(scope.organizationId ?? null) ?? [],
      };
    });
  }

  /** Request-scoped reads: scopes sharing ancestors load them, their Encounters and their Teams once. */
  private async sourcesFor(scopes: readonly AuthorizationScope[]): Promise<LayerSources> {
    const encounterIds = [
      ...new Set(scopes.flatMap((scope) => (scope.encounterId ? [scope.encounterId] : []))),
    ];
    const snapshots =
      encounterIds.length > 1 && this.deps.encounters
        ? new Map(
            (await this.deps.encounters.findByIds(encounterIds)).map(
              (snapshot) => [snapshot.encounterId, snapshot] as const,
            ),
          )
        : null;
    return layerSources(this.deps, snapshots, siblingTeamsOf(scopes));
  }

  /** One grants read per organization, covering every layer of every resolved scope. */
  private async grantsFor(
    actorId: ActorId,
    scopes: readonly AuthorizationScope[],
    resolved: readonly ResolvedLayers[],
  ) {
    const layersByOrganization = new Map<OrganizationId | null, Map<string, Layer>>();
    scopes.forEach((scope, index) => {
      const entry = resolved[index];
      if (!entry?.ok) return;
      const organizationId = scope.organizationId ?? null;
      const layers = layersByOrganization.get(organizationId) ?? new Map<string, Layer>();
      for (const layer of entry.layers) layers.set(`${layer.scopeType}:${layer.scopeId}`, layer);
      layersByOrganization.set(organizationId, layers);
    });
    const grants = await Promise.all(
      [...layersByOrganization].map(
        async ([organizationId, layers]) =>
          [
            organizationId,
            await this.deps.grants.listForActorAndScopes(
              actorId,
              organizationId,
              [...layers.values()].map(({ scopeType, scopeId }) => ({ scopeType, scopeId })),
            ),
          ] as const,
      ),
    );
    return new Map(grants);
  }

  private async resolveLayers(
    actorId: ActorId,
    scope: AuthorizationScope,
    sources: LayerSources,
  ): Promise<ResolvedLayers> {
    if (scope.competitionId && !scope.organizationId)
      return { ok: false, reason: "scope-mismatch" };
    if (scope.teamId && !scope.organizationId) return { ok: false, reason: "scope-mismatch" };
    if (scope.encounterId && (!scope.organizationId || !scope.competitionId)) {
      return { ok: false, reason: "scope-mismatch" };
    }

    if (readsMayOverlap()) await startScopeReads(sources, actorId, scope);
    const layers: Layer[] = [];
    const superuser = await sources.superuser(actorId);
    layers.push({
      scopeType: "platform",
      scopeId: "platform",
      roles: superuser ? [{ scopeType: "platform", scopeId: "platform", role: "superuser" }] : [],
      baseline: new Set(superuser ? ALL_PERMISSIONS : [STATISTICS_PERMISSION.readOwn]),
    });

    let contextualRoster: CompetitionRosterMembership | null = null;
    if (scope.organizationId) {
      const organization = await sources.organization(scope.organizationId);
      if (!organization) return { ok: false, reason: "scope-not-found" };
      const membership = await sources.organizationMembership(scope.organizationId, actorId);
      const baseline = new Set<Permission>(
        membership ? contextualOrganizationRolePermissions(membership.role) : [],
      );
      layers.push({
        scopeType: "organization",
        scopeId: scope.organizationId,
        roles: membership
          ? [
              {
                scopeType: "organization",
                scopeId: scope.organizationId,
                role: membership.role,
              },
            ]
          : [],
        baseline,
      });
    }

    if (scope.competitionId && scope.organizationId) {
      const competition = await sources.competition(scope.organizationId, scope.competitionId);
      if (!competition) return { ok: false, reason: "scope-not-found" };
      const membership = await sources.competitionMembership(scope.competitionId, actorId);
      const baseline = new Set<Permission>(
        membership ? COMPETITION_ROLE_PERMISSIONS[membership.role] : [],
      );
      if (!membership) {
        contextualRoster = await this.findRoster(actorId, scope, null, sources);
        if (contextualRoster) {
          const contextualRole =
            contextualRoster.role === "vice_captain" ? "captain" : contextualRoster.role;
          for (const permission of COMPETITION_ROLE_PERMISSIONS[contextualRole]) {
            baseline.add(permission);
          }
        }
      }
      if (membership) {
        for (const permission of contextualCompetitionRolePermissions(membership.role)) {
          baseline.add(permission);
        }
      }
      layers.push({
        scopeType: "competition",
        scopeId: scope.competitionId,
        roles: membership
          ? [
              {
                scopeType: "competition",
                scopeId: scope.competitionId,
                role: membership.role,
              },
            ]
          : contextualRoster
            ? [
                {
                  scopeType: "team",
                  scopeId: contextualRoster.teamId,
                  role: contextualRoster.role,
                },
              ]
            : [],
        baseline,
      });
    }

    let encounter: EncounterAuthorizationSnapshot | null = null;
    if (scope.encounterId) {
      encounter = await sources.encounter(scope.encounterId);
      if (!encounter) return { ok: false, reason: "scope-not-found" };
      if (
        encounter.organizationId !== scope.organizationId ||
        encounter.competitionId !== scope.competitionId
      ) {
        return { ok: false, reason: "scope-mismatch" };
      }
      if (
        scope.teamId &&
        scope.teamId !== encounter.homeTeamId &&
        scope.teamId !== encounter.awayTeamId
      ) {
        return { ok: false, reason: "scope-mismatch" };
      }
    }

    const roster =
      scope.teamId || encounter
        ? await this.findRoster(actorId, scope, encounter, sources)
        : contextualRoster;
    if (scope.teamId && scope.organizationId) {
      const team = await sources.team(scope.organizationId, scope.teamId);
      if (!team) return { ok: false, reason: "scope-not-found" };
      let rosterPermissions = roster ? ROSTER_ROLE_PERMISSIONS[roster.role] : [];
      if (scope.competitionId) {
        const entry = await sources.entry(scope.organizationId, scope.competitionId, scope.teamId);
        if (!entry) {
          return { ok: false, reason: "scope-mismatch" };
        }
        if (entry.status === "rejected" && roster) {
          rosterPermissions = ROSTER_ROLE_PERMISSIONS.player;
        }
      }
      layers.push({
        scopeType: "team",
        scopeId: scope.teamId,
        roles: roster ? [{ scopeType: "team", scopeId: scope.teamId, role: roster.role }] : [],
        baseline: new Set(rosterPermissions),
      });
    }

    if (scope.encounterId) {
      const baseline = new Set<Permission>();
      const approvedEntry =
        roster && scope.organizationId && scope.competitionId
          ? await sources.entry(scope.organizationId, scope.competitionId, roster.teamId)
          : null;
      const eligibleRoster = approvedEntry?.status === "approved" ? roster : null;
      if (eligibleRoster?.role === "captain" || eligibleRoster?.role === "vice_captain") {
        baseline.add(ENCOUNTER_PERMISSION.read);
        baseline.add(ENCOUNTER_PERMISSION.rescheduleRequest);
        baseline.add("encounters.official-selection.propose");
        baseline.add("encounters.official-selection.resolve");
      } else if (eligibleRoster?.role === "player") {
        baseline.add(ENCOUNTER_PERMISSION.read);
      }
      layers.push({
        scopeType: "encounter",
        scopeId: scope.encounterId,
        roles: [],
        baseline,
      });
    }

    return { ok: true, layers };
  }

  private async findRoster(
    actorId: ActorId,
    scope: AuthorizationScope,
    encounter: EncounterAuthorizationSnapshot | null,
    sources: LayerSources,
  ) {
    const profile = await sources.profile(actorId);
    if (!profile) return null;
    if (scope.teamId && scope.competitionId) {
      const membership = await sources.rosterOnTeam(scope.teamId, profile.id, scope.competitionId);
      return membership?.organizationId === scope.organizationId ? membership : null;
    }
    const memberships = await sources.rostersInScope(profile.id, scope.competitionId);
    return (
      memberships.find(
        (m) =>
          m.organizationId === scope.organizationId &&
          (!scope.competitionId || m.competitionId === scope.competitionId) &&
          (!scope.teamId || m.teamId === scope.teamId) &&
          (!encounter || m.teamId === encounter.homeTeamId || m.teamId === encounter.awayTeamId),
      ) ?? null
    );
  }
}
