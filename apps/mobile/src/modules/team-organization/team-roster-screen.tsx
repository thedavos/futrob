import { isUnauthorized } from "@/modules/api/futrob-client";
import { useSessionUser } from "@/modules/identity/use-session-user";
import { TournamentHeader } from "@/modules/competition/tournament-header";
import { TeamTitle, RosterStatus } from "./roster-summary";
import { Avatar, Badge } from "@/ui/player-art";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import type {
  CompetitionTeamManagementDetailResponse,
  CompetitionTeamManagementMemberDto,
  RosterMembershipRoleDto,
} from "@futrob/api-contracts";
import {
  buildRosterInvitationShareUrl,
  invitableRosterRoles,
  isRosterWritable,
  rosterInvitationBlock,
  rosterRoles,
  teamMembershipForCompetition,
  teamScopeOf,
  workspaceContextPath,
  type TeamScope,
} from "@futrob/sdk";
import { MOBILE_PERMISSION } from "@/modules/authorization/permissions";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { StackFrame } from "@/modules/navigation/stack-frame";
import { theme } from "@/theme/theme";
import {
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  List,
  ListItem,
  ListSection,
  LoadingState,
  Text,
} from "@/ui";
import { teamOrganizationCopy, type TeamOrganizationCopy } from "./team-organization-copy";
import {
  useChangeRosterRole,
  useCreateRosterInvitation,
  useMyTeams,
  useSetRosterOpen,
  useTeamAccess,
  useTeamDetail,
} from "./team-organization-data";
import { InvitationDialog } from "./invitation-dialog";
import { LoginRedirect } from "@/modules/identity/login-redirect";
import { WEB_ORIGIN } from "@/config/env";

type Capabilities = {
  readonly manageRoster: boolean;
  readonly manageRoles: boolean;
  readonly manageInvitations: boolean;
};

/**
 * Mi equipo: the actor's Team in a competition — roster, roles and invitations — for its
 * captain and vice captain (web's captain roster and invitations pages). Actions follow
 * `EffectiveAccess` with the Team in scope; the API authorizes every write again.
 */
export function TeamRosterScreen({
  organizationId,
  competitionId,
}: {
  organizationId: string;
  competitionId: string;
}) {
  const { language } = useMobileCopy();
  const copy = teamOrganizationCopy(language);
  const teams = useMyTeams();
  const membership = teams.data
    ? teamMembershipForCompetition(teams.data, competitionId, organizationId)
    : undefined;
  const scope = membership ? teamScopeOf(membership) : undefined;
  const access = useTeamAccess(scope);
  const readOnly = useLocalSearchParams<{ view?: string }>().view === "player";
  const canRead = access.data?.has(MOBILE_PERMISSION.teamsRosterRead) === true;
  const detail = useTeamDetail(scope, canRead);
  const fallbackHref = `${workspaceContextPath({ kind: "competition", organizationId, competitionId })}/more`;

  if ([teams.error, access.error, detail.error].some(isUnauthorized)) return <LoginRedirect />;

  function body() {
    const failed = teams.isError ? teams : access.isError ? access : detail.isError ? detail : null;
    if (failed) {
      return (
        <ErrorState
          title={copy.team.error}
          description={copy.errorDescription}
          retryLabel={copy.retry}
          retrying={failed.isFetching}
          onRetry={() => void failed.refetch()}
        />
      );
    }
    if (!teams.data) return <LoadingState label={copy.team.loading} />;
    if (!scope) {
      return <EmptyState title={copy.team.noTeamTitle} description={copy.team.noTeamDescription} />;
    }
    if (!access.data) return <LoadingState label={copy.team.loading} />;
    if (!canRead) {
      return (
        <EmptyState title={copy.team.forbiddenTitle} description={copy.team.forbiddenDescription} />
      );
    }
    if (!detail.data) return <LoadingState label={copy.team.loading} />;
    return (
      <TeamRoster
        readOnly={readOnly}
        selfId={membership?.membership.id}
        scope={scope}
        detail={detail.data}
        copy={copy}
        capabilities={{
          manageRoster: !readOnly && access.data.has(MOBILE_PERMISSION.teamsRosterManage),
          manageRoles: !readOnly && access.data.has(MOBILE_PERMISSION.teamsRosterRolesManage),
          manageInvitations: !readOnly && access.data.has(MOBILE_PERMISSION.teamsInvitationsManage),
        }}
      />
    );
  }

  return (
    <StackFrame
      header={
        readOnly ? (
          <TournamentHeader scope={{ organizationId, competitionId }} section="team" />
        ) : undefined
      }
      title={membership?.team.name ?? copy.team.title}
      fallbackHref={fallbackHref}
    >
      {body()}
    </StackFrame>
  );
}
function TeamRoster({
  readOnly,
  selfId,
  scope,
  detail,
  copy,
  capabilities,
}: {
  readOnly: boolean;
  selfId: string | undefined;
  scope: TeamScope;
  detail: CompetitionTeamManagementDetailResponse;
  copy: TeamOrganizationCopy;
  capabilities: Capabilities;
}) {
  const { language } = useMobileCopy();
  const user = useSessionUser();
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState<CompetitionTeamManagementMemberDto | null>(null);
  const [inviting, setInviting] = useState(false);
  const setOpen = useSetRosterOpen(scope);
  const writable = isRosterWritable(detail.entry.status);
  const closed = detail.roster.state === "closed";
  const block = rosterInvitationBlock(detail);
  const status = <RosterStatus detail={detail} copy={copy} readOnly={readOnly} />;
  return (
    <>
      {readOnly ? <TeamTitle detail={detail} /> : status}
      {capabilities.manageInvitations ? (
        <View style={{ gap: theme.spacing[2] }}>
          <Button
            label={copy.team.invite}
            disabled={block !== null}
            onPress={() => setInviting(true)}
          />
          {block ? (
            <Text role="caption" color="muted-foreground">
              {copy.team.blocked[block]}
            </Text>
          ) : null}
        </View>
      ) : null}
      <ListSection
        title={
          readOnly
            ? language === "es"
              ? "Plantilla"
              : "Roster"
            : copy.team.members(detail.roster.memberCount, detail.roster.maxSize)
        }
        prominent={readOnly}
      >
        {detail.members.length === 0 ? (
          <EmptyState title={copy.team.emptyTitle} description={copy.team.emptyDescription} />
        ) : (
          <List label={copy.team.members(detail.roster.memberCount, detail.roster.maxSize)}>
            {(readOnly && !expanded ? detail.members.slice(0, 4) : detail.members).map((member) => {
              const name = member.presentation.displayName;
              const role = copy.rosterRoles[member.membership.role];
              const account = member.presentation.gameAccount;
              return (
                <ListItem
                  key={member.membership.id}
                  leading={
                    <Avatar
                      name={member.membership.id === selfId ? user?.name || name : name}
                      size={40}
                    />
                  }
                  trailing={
                    member.membership.id === selfId ? (
                      <Badge accent>{language === "es" ? "Tú" : "You"}</Badge>
                    ) : readOnly && member.membership.role === "captain" ? (
                      <Badge>{role}</Badge>
                    ) : undefined
                  }
                  title={name}
                  description={account ? role : role + " · " + copy.team.noGameAccount}
                  accessibilityHint={
                    capabilities.manageRoles && writable ? copy.team.changeRole(name) : undefined
                  }
                  onPress={
                    capabilities.manageRoles && writable ? () => setEditing(member) : undefined
                  }
                />
              );
            })}
          </List>
        )}
      </ListSection>
      {readOnly ? (
        <Button
          variant="ghost"
          accent
          endIcon="chevron-right"
          style={{ alignSelf: "flex-start", marginTop: -12 }}
          label={
            language === "es"
              ? expanded
                ? "Ver menos"
                : "Ver toda la plantilla"
              : expanded
                ? "Show less"
                : "Full roster"
          }
          onPress={() => setExpanded(!expanded)}
        />
      ) : null}
      {readOnly && expanded ? status : null}
      {capabilities.manageRoster && writable ? (
        <View style={{ gap: theme.spacing[2] }}>
          <Button
            variant="outline"
            label={closed ? copy.team.openRoster : copy.team.closeRoster}
            loading={setOpen.isPending}
            onPress={() => setOpen.mutate(closed)}
          />
          {setOpen.isError && !isUnauthorized(setOpen.error) ? (
            <Text role="caption" color="danger" accessibilityRole="alert">
              {copy.team.rosterFailed}
            </Text>
          ) : null}
        </View>
      ) : null}
      {editing ? (
        <RosterRoleDialog
          key={editing.membership.id}
          scope={scope}
          member={editing}
          copy={copy}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {inviting ? (
        <RosterInvitationDialog
          scope={scope}
          teamName={detail.team.name}
          roles={invitableRosterRoles(capabilities.manageRoles)}
          copy={copy}
          onClose={() => setInviting(false)}
        />
      ) : null}
    </>
  );
}

function RosterRoleDialog({
  scope,
  member,
  copy,
  onClose,
}: {
  scope: TeamScope;
  member: CompetitionTeamManagementMemberDto;
  copy: TeamOrganizationCopy;
  onClose: () => void;
}) {
  const change = useChangeRosterRole(scope);
  const name = member.presentation.displayName;
  return (
    <Dialog
      open
      onClose={onClose}
      title={copy.team.roleTitle(name)}
      description={copy.team.roleDescription}
      closeLabel={copy.close}
    >
      <List label={copy.team.roleTitle(name)}>
        {rosterRoles().map((role) => (
          <ListItem
            key={role}
            title={copy.rosterRoles[role]}
            selected={member.membership.role === role}
            disabled={change.isPending}
            onPress={
              member.membership.role === role
                ? undefined
                : () =>
                    change.mutate(
                      { membershipId: member.membership.id, role },
                      { onSuccess: onClose },
                    )
            }
          />
        ))}
      </List>
      {change.isError && !isUnauthorized(change.error) ? (
        <Text role="caption" color="danger" accessibilityRole="alert">
          {copy.team.roleFailed}
        </Text>
      ) : null}
    </Dialog>
  );
}

function RosterInvitationDialog({
  scope,
  teamName,
  roles,
  copy,
  onClose,
}: {
  scope: TeamScope;
  teamName: string;
  roles: readonly RosterMembershipRoleDto[];
  copy: TeamOrganizationCopy;
  onClose: () => void;
}) {
  const create = useCreateRosterInvitation(scope);
  const created = create.data;
  return (
    <InvitationDialog
      title={copy.team.inviteTitle}
      description={copy.team.inviteDescription}
      roles={roles}
      initialRole="player"
      labels={copy.rosterRoles}
      message={(url) => copy.team.shareMessage(teamName, url)}
      onClose={onClose}
      pending={create.isPending}
      error={create.error}
      invitation={
        created
          ? {
              url: buildRosterInvitationShareUrl(WEB_ORIGIN, created.token),
              expiresAt: created.expiresAt,
            }
          : undefined
      }
      onCreate={(role) => create.mutate({ role })}
    />
  );
}
