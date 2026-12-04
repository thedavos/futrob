import { useState } from "react";
import { Link } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import type {
  OrganizationInvitationDto,
  OrganizationInvitationStatusDto,
} from "@futrob/api-contracts";
import { ClockCounterClockwiseIcon } from "@phosphor-icons/react";
import {
  applyStyles,
  Button,
  PageHeader,
  PageHeaderActions,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@futrob/ui";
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
import { OrganizationMembersSections } from "./organization-members-sections.tsx";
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
  header: { marginBottom: "1rem" },
  actions: {
    gridColumnStart: { default: 1, "@container (min-width: 40rem)": 2 },
    gridRowStart: { default: "auto", "@container (min-width: 40rem)": 1 },
    gridRowEnd: { default: "auto", "@container (min-width: 40rem)": "span 3" },
    justifyContent: { default: "flex-start", "@container (min-width: 40rem)": "flex-end" },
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

export function OrganizationMembersPage({ organizationId }: { readonly organizationId: string }) {
  const { t } = useI18n();
  const access = useCapabilities({ organizationId }, CAPABILITIES);
  const ready = !access.loading && !access.unavailable;
  const [invitationStatus, setInvitationStatus] =
    useState<OrganizationInvitationStatusDto>("pending");
  const membersQuery = useOrganizationMembersQuery(organizationId, ready && access.members);
  const invitationsQuery = useOrganizationInvitationsQuery(
    organizationId,
    invitationStatus,
    ready && access.invite,
  );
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
      auditAllowed={ready && access.audit}
      invitations={
        access.loading || access.unavailable || access.invite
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
  invite,
  auditAllowed = false,
  members = { kind: "unavailable" },
  invitations,
  manage,
}: {
  readonly organizationId: string;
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
      <PageHeader className={styles.header}>
        <PageHeaderTitle>{t("pages.organization.members.title")}</PageHeaderTitle>
        <PageHeaderDescription>{t("pages.organization.members.subtitle")}</PageHeaderDescription>
        {showInvite || auditAllowed ? (
          <PageHeaderActions className={styles.actions}>
            {auditAllowed ? (
              <Button
                nativeButton={false}
                render={
                  <Link params={{ orgId: organizationId }} to="/orgs/$orgId/settings/audit" />
                }
                role="link"
                variant="outline"
              >
                <ClockCounterClockwiseIcon aria-hidden="true" />
                {t("organizations.members.auditLink")}
              </Button>
            ) : null}
            {showInvite ? (
              <OrganizationMemberInvitationDialog
                disabled={invite.loading}
                organizationId={organizationId}
              />
            ) : null}
          </PageHeaderActions>
        ) : null}
      </PageHeader>
      <OrganizationMembersSections
        key={organizationId}
        invitations={invitations}
        manage={manage}
        members={members}
      />
    </main>
  );
}
