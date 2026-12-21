import { useId, useState } from "react";
import { Tabs, TabsCount, TabsList, TabsTrigger, TabsContent } from "@futrob/ui";
import {
  OrganizationInvitationsSection,
  type OrganizationInvitationsSectionProps,
} from "./organization-invitations-section.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { OrganizationMembersList } from "./organization-members-list.tsx";
import {
  filterOrganizationMembers,
  type MemberAccessManagement,
  type MemberRoleFilter,
  type MembersSectionState,
  type OrganizationMemberView,
} from "./organization-members-model.ts";
import { styles } from "./organization-members-sections.styles.ts";

export type MembersNavigation = {
  readonly invitationsOpen: boolean;
  readonly change: (show: boolean) => void;
};
export function OrganizationMembersSections({
  members,
  invitations,
  manage,
  navigation,
  pendingCount,
}: {
  readonly navigation?: MembersNavigation;
  readonly pendingCount?: string;
  readonly members: MembersSectionState<OrganizationMemberView>;
  /** Absent when the viewer cannot manage invitations. */
  readonly invitations?: OrganizationInvitationsSectionProps;
  readonly manage?: MemberAccessManagement;
}) {
  const { t } = useI18n();
  const [localInvitations, setLocalInvitations] = useState(false);
  const showInvitations = navigation?.invitationsOpen ?? localInvitations;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [role, setRole] = useState<MemberRoleFilter>("all");
  const detailId = useId();
  const visible =
    members.kind === "data" ? filterOrganizationMembers(members.items, query, role) : [];
  if (selectedId !== null && !visible.some((member) => member.id === selectedId))
    setSelectedId(null);
  function changeFilters(nextQuery: string, nextRole: MemberRoleFilter) {
    setQuery(nextQuery);
    setRole(nextRole);
    if (
      members.kind !== "data" ||
      !filterOrganizationMembers(members.items, nextQuery, nextRole).some(
        (member) => member.id === selectedId,
      )
    )
      setSelectedId(null);
  }
  const list = (
    <OrganizationMembersList
      detailId={detailId}
      manage={manage}
      onSelect={setSelectedId}
      selectedId={selectedId}
      state={members}
      query={query}
      role={role}
      visibleMembers={visible}
      onFiltersChange={changeFilters}
    />
  );
  if (!invitations) return list;
  const membersLabel = t("organizations.members.list.title");
  const invitationsLabel = t("organizations.members.invitations.title");
  return (
    <Tabs
      variant="pills"
      value={showInvitations ? "invitations" : "members"}
      onValueChange={(value) =>
        (navigation?.change ?? setLocalInvitations)(value === "invitations")
      }
    >
      <TabsList moreLabel={t("common.more")} aria-label={t("pages.organization.members.title")}>
        <TabsTrigger value="members" aria-label={membersLabel}>
          {membersLabel}
          {members.kind === "data" ? <TabsCount>{members.items.length}</TabsCount> : null}
        </TabsTrigger>
        <TabsTrigger value="invitations" aria-label={invitationsLabel}>
          {invitationsLabel}
          {invitations.state.kind === "data" && pendingCount ? (
            <TabsCount alert>{pendingCount}</TabsCount>
          ) : null}
        </TabsTrigger>
      </TabsList>
      <TabsContent value="members" className={styles.tab}>
        {list}
      </TabsContent>
      <TabsContent value="invitations" className={styles.tab}>
        <OrganizationInvitationsSection {...invitations} />
      </TabsContent>
    </Tabs>
  );
}
