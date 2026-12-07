import { createFileRoute } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, PageHeader, PageHeaderDescription, PageHeaderTitle } from "@futrob/ui";
import { AcceptRosterInvitationForm } from "@/modules/teams/presentation/accept-roster-invitation-form.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

const styles = stylex.create({
  main: {
    width: "100%",
    maxWidth: "36rem",
  },
});

export const Route = createFileRoute("/_app/roster-invitations/accept")({
  head: localizedHead("rosterInvitations.accept.documentTitle"),
  component: AcceptRosterInvitationPage,
});

function AcceptRosterInvitationPage() {
  const { t } = useI18n();
  return (
    <main {...applyStyles(styles.main)}>
      <PageHeader>
        <PageHeaderTitle>{t("rosterInvitations.accept.title")}</PageHeaderTitle>
        <PageHeaderDescription>{t("rosterInvitations.accept.description")}</PageHeaderDescription>
      </PageHeader>
      <AcceptRosterInvitationForm />
    </main>
  );
}
