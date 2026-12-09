import { applyStyles, PageHeader, PageHeaderDescription, PageHeaderTitle } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { ProfileContent, useProfileStates, type ProfileStates } from "./profile-content.tsx";
import { styles } from "./account.styles.ts";

/**
 * Direct entry to Profile. The account menu opens the same content in an overlay; this route
 * stays for links, reloads and the email change confirmation, which returns here.
 */
export function PlayerProfilePage() {
  const states = useProfileStates();
  return <PlayerProfilePageView {...states} />;
}

export function PlayerProfilePageView({ identity, accounts }: ProfileStates) {
  const { t } = useI18n();
  return (
    <div {...applyStyles(styles.page)}>
      <PageHeader>
        <PageHeaderTitle>{t("profile.title")}</PageHeaderTitle>
        <PageHeaderDescription>{t("profile.description")}</PageHeaderDescription>
      </PageHeader>
      <ProfileContent accounts={accounts} identity={identity} />
    </div>
  );
}
