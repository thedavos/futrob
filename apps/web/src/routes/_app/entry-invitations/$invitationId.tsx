import { createFileRoute } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, PageHeader, PageHeaderDescription, PageHeaderTitle } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";
import { EntryInvitationAcceptPage } from "@/modules/competitions/presentation/entry-invitations/entry-invitation-accept-page.tsx";

const styles = stylex.create({
  main: {
    display: "grid",
    width: "100%",
    maxWidth: "40rem",
    gap: "1.5rem",
  },
});

export const Route = createFileRoute("/_app/entry-invitations/$invitationId")({
  head: localizedHead("competitions.entryInvitation.route.directed.title"),
  component: DirectedEntryInvitationPage,
});

function DirectedEntryInvitationPage() {
  const { t } = useI18n();
  const { invitationId } = Route.useParams();
  return (
    <main {...applyStyles(styles.main)}>
      <PageHeader>
        <PageHeaderTitle>{t("competitions.entryInvitation.route.directed.title")}</PageHeaderTitle>
        <PageHeaderDescription>
          {t("competitions.entryInvitation.route.directed.description")}
        </PageHeaderDescription>
      </PageHeader>
      <EntryInvitationAcceptPage reference={{ invitationId }} />
    </main>
  );
}
