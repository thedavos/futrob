import { Navigate } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, PageHeader, PageHeaderTitle } from "@futrob/ui";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { useCan } from "@/shared/presentation/permissions/index.ts";
import { INVITATIONS_SECTION_ID } from "./organization-invitations-section.tsx";
import { MembersSectionFeedback } from "./organization-members-feedback.tsx";
import { styles as memberStyles } from "./organization-members-sections.styles.ts";

const styles = stylex.create({
  main: { width: "100%", minWidth: 0 },
  header: { marginBottom: "1rem" },
});

/**
 * The retired invitations page: managers land on the section in Members and roles, everyone
 * else sees the refusal without the page asking for any invitation data.
 */
export function OrganizationInvitationsRedirect({
  organizationId,
}: {
  readonly organizationId: string;
}) {
  const { t } = useI18n();
  const access = useCan({ organizationId }, ORGANIZATION_PERMISSION.invitationsManage);
  if (!access.loading && !access.unavailable && access.allowed)
    return (
      <Navigate
        hash={INVITATIONS_SECTION_ID}
        params={{ orgId: organizationId }}
        replace
        to="/orgs/$orgId/settings/members"
      />
    );
  return (
    <main {...applyStyles(styles.main, memberStyles.mediumText)}>
      <PageHeader className={styles.header}>
        <PageHeaderTitle>{t("organizations.members.invitations.title")}</PageHeaderTitle>
      </PageHeader>
      <MembersSectionFeedback
        area="invitations"
        state={access.loading ? { kind: "loading" } : { kind: "denied" }}
      />
    </main>
  );
}
