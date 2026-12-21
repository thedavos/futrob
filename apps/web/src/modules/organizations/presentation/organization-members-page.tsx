import { useState } from "react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import type {
  OrganizationInvitationDto,
  OrganizationInvitationStatusDto,
} from "@futrob/api-contracts";
import { ClockCounterClockwiseIcon } from "@phosphor-icons/react";
import { applyStyles, Button, Caption, PageHeaderTitle } from "@futrob/ui";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { useCapabilities } from "@/shared/presentation/permissions/index.ts";
import type { CanQuery } from "@/shared/presentation/permissions/use-can.ts";
import type {
  InvitationsMoreState,
  OrganizationInvitationsSectionProps,
} from "./organization-invitations-section.tsx";
import { OrganizationMemberInvitationDialog } from "./organization-member-invitation-dialog.tsx";
import type {
  MemberAccessManagement,
  MembersSectionState,
  OrganizationMemberView,
} from "./organization-members-model.ts";
import {
  type OrganizationInvitationsPage,
  useOrganizationInvitationsQuery,
  useOrganizationMembersQuery,
  useRevokeOrganizationInvitationMutation,
} from "./organization-queries.ts";
import { organizationMemberView } from "./organization-members-model.ts";
import {
  OrganizationMembersSections,
  type MembersNavigation,
} from "./organization-members-sections.tsx";
import { styles as memberStyles } from "./organization-members-sections.styles.ts";

const CAPABILITIES = {
  invite: ORGANIZATION_PERMISSION.invitationsManage,
  members: ORGANIZATION_PERMISSION.membershipsRead,
  audit: ORGANIZATION_PERMISSION.auditTrailRead,
  roles: ORGANIZATION_PERMISSION.rolesManage,
  grants: ORGANIZATION_PERMISSION.grantsManage,
};

const styles = stylex.create({
  main: { width: "100%", minWidth: 0, containerType: "inline-size" },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: "0.5rem",
    marginBottom: "1rem",
  },
  actions: {
    display: "flex",
    alignItems: "center",
    gap: { default: "0.375rem", "@container (min-width: 40rem)": "0.75rem" },
  },
  heading: { minWidth: 0, overflowWrap: "anywhere" },
  audit: {
    paddingInline: { default: 0, "@container (min-width: 40rem)": "0.875rem" },
    minWidth: "2.75rem",
  },
});

type SectionQuery = {
  readonly isError: boolean;
  readonly isFetching: boolean;
  readonly refetch: () => Promise<object>;
};

type SectionData<Item> =
  | { readonly kind: "denied" }
  | { readonly kind: "data"; readonly items: readonly Item[] }
  | undefined;

/** Folds capability and query state into one section state; each section passes its own gate. */
function sectionState<Item>(
  access: { readonly loading: boolean; readonly unavailable: boolean },
  allowed: boolean,
  query: SectionQuery,
  data: SectionData<Item>,
): MembersSectionState<Item> {
  const retry = () => {
    void query.refetch();
  };
  if (access.loading) return { kind: "loading" };
  if (access.unavailable) return { kind: "unavailable" };
  if (!allowed || data?.kind === "denied") return { kind: "denied" };
  if (data?.kind === "data")
    return {
      kind: "data",
      items: data.items,
      refresh: query.isError
        ? { kind: "error", retry }
        : query.isFetching
          ? { kind: "pending" }
          : { kind: "idle" },
    };
  if (query.isError) return { kind: "error", retry };
  return { kind: "loading" };
}

function invitationSectionData(
  pages: readonly OrganizationInvitationsPage[] | undefined,
): SectionData<OrganizationInvitationDto> {
  if (!pages || pages.length === 0) return undefined;
  // A refusal on any page means the viewer lost access; keep none of the earlier rows.
  if (pages.some((page) => page.kind === "denied")) return { kind: "denied" };
  return {
    kind: "data",
    items: pages.flatMap((page) => (page.kind === "data" ? page.invitations : [])),
  };
}

function invitationsMore(
  query: {
    readonly hasNextPage: boolean;
    readonly isFetching: boolean;
    readonly isFetchingNextPage: boolean;
    readonly isFetchNextPageError: boolean;
  },
  load: () => void,
): InvitationsMoreState {
  if (query.isFetchingNextPage) return { kind: "pending" };
  // Fetching the next page during a refresh would cancel the refresh and keep stale rows.
  if (query.isFetching) return query.hasNextPage ? { kind: "pending" } : { kind: "none" };
  if (query.isFetchNextPageError) return { kind: "error", retry: load };
  if (query.hasNextPage) return { kind: "available", load };
  return { kind: "none" };
}

export function OrganizationMembersPage({
  organizationId,
  organizationName,
}: {
  readonly organizationId: string;
  readonly organizationName?: string;
}) {
  const invitationsOpen = useLocation({ select: (location) => location.hash === "invitations" });
  const navigate = useNavigate();
  const { t } = useI18n();
  const access = useCapabilities({ organizationId }, CAPABILITIES);
  const ready = !access.loading && !access.unavailable;
  const [invitationStatus, setInvitationStatus] =
    useState<OrganizationInvitationStatusDto>("pending");
  const membersQuery = useOrganizationMembersQuery(organizationId, ready && access.members);
  const history = useOrganizationInvitationsQuery(
    organizationId,
    invitationStatus,
    ready && access.invite && invitationStatus !== "pending",
  );
  const pending = useOrganizationInvitationsQuery(
    organizationId,
    "pending",
    ready && access.invite,
  );
  const invitationsQuery = invitationStatus === "pending" ? pending : history;
  const pendingData = invitationSectionData(pending.data?.pages);
  const revoke = useRevokeOrganizationInvitationMutation(organizationId);
  const members = sectionState(
    access,
    access.members,
    membersQuery,
    membersQuery.data?.kind === "data"
      ? {
          kind: "data",
          items: membersQuery.data.members.map((member) =>
            organizationMemberView(member, t("organizations.members.unknownName")),
          ),
        }
      : membersQuery.data,
  );
  return (
    <OrganizationMembersView
      organizationName={organizationName}
      navigation={{
        invitationsOpen,
        change: (show) => {
          void navigate({
            to: "/orgs/$orgId/settings/members",
            params: { orgId: organizationId },
            hash: show ? "invitations" : "",
            resetScroll: false,
            hashScrollIntoView: false,
            replace: true,
          });
        },
      }}
      pendingCount={
        ready && access.invite && pendingData?.kind === "data" && pendingData.items.length
          ? String(pendingData.items.length) + (pending.hasNextPage ? "+" : "")
          : undefined
      }
      auditAllowed={ready && access.audit}
      invitations={
        ready && access.invite
          ? {
              state: sectionState(
                access,
                access.invite,
                {
                  // A failed or running "show more" belongs to its button, not to the list.
                  isError: invitationsQuery.isError && !invitationsQuery.isFetchNextPageError,
                  isFetching: invitationsQuery.isFetching && !invitationsQuery.isFetchingNextPage,
                  refetch: invitationsQuery.refetch,
                },
                invitationSectionData(invitationsQuery.data?.pages),
              ),
              more: invitationsMore(invitationsQuery, () => {
                void invitationsQuery.fetchNextPage();
              }),
              status: invitationStatus,
              onStatusChange: setInvitationStatus,
              onRevoke: async (invitationId) => {
                await revoke.mutateAsync(invitationId);
              },
            }
          : undefined
      }
      invite={{
        allowed: !access.unavailable && access.invite,
        loading: access.loading,
        unavailable: access.unavailable,
      }}
      manage={{
        organizationId,
        roles: ready && access.roles,
        grants: ready && access.grants,
      }}
      members={members}
      organizationId={organizationId}
    />
  );
}

export function OrganizationMembersView({
  organizationId,
  organizationName,
  navigation,
  pendingCount,
  invite,
  auditAllowed = false,
  members = { kind: "unavailable" },
  invitations,
  manage,
}: {
  readonly organizationId: string;
  readonly organizationName?: string;
  readonly navigation?: MembersNavigation;
  readonly pendingCount?: string;
  readonly invite: CanQuery;
  readonly auditAllowed?: boolean;
  readonly manage?: MemberAccessManagement;
  readonly members?: MembersSectionState<OrganizationMemberView>;
  readonly invitations?: OrganizationInvitationsSectionProps;
}) {
  const { t } = useI18n();
  const showInvite = invite.loading || invite.allowed;
  return (
    <main {...applyStyles(styles.main, memberStyles.mediumText)}>
      <header {...applyStyles(styles.header)}>
        <div {...applyStyles(styles.heading)}>
          <PageHeaderTitle>{t("pages.organization.members.title")}</PageHeaderTitle>
          {organizationName ? <Caption>{organizationName}</Caption> : null}
        </div>
        {showInvite || auditAllowed ? (
          <div {...applyStyles(styles.actions)}>
            {auditAllowed ? (
              <Button
                dense
                className={styles.audit}
                aria-label={t("organizations.members.auditLink")}
                nativeButton={false}
                render={
                  <Link params={{ orgId: organizationId }} to="/orgs/$orgId/settings/audit" />
                }
                role="link"
                variant="outline"
              >
                <ClockCounterClockwiseIcon aria-hidden="true" />
                <span {...applyStyles(memberStyles.fullLabel)}>
                  {t("organizations.members.auditLink")}
                </span>
              </Button>
            ) : null}
            {showInvite ? (
              <OrganizationMemberInvitationDialog
                disabled={invite.loading}
                organizationId={organizationId}
              />
            ) : null}
          </div>
        ) : null}
      </header>
      <OrganizationMembersSections
        key={organizationId}
        navigation={navigation}
        pendingCount={pendingCount}
        invitations={invitations}
        manage={manage}
        members={members}
      />
    </main>
  );
}
