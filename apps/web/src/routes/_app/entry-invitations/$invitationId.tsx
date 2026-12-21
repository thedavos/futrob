import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeftIcon } from "@phosphor-icons/react";
import { styles } from "@/shared/presentation/invitations/invitation.styles.ts";
import { applyStyles, TextLink } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";
import { EntryInvitationAcceptPage } from "@/modules/competitions/presentation/entry-invitations/entry-invitation-accept-page.tsx";

export const Route = createFileRoute("/_app/entry-invitations/$invitationId")({
  head: localizedHead("competitions.entryInvitation.route.directed.title"),
  component: DirectedEntryInvitationPage,
});

function DirectedEntryInvitationPage() {
  const { t } = useI18n();
  const { invitationId } = Route.useParams();
  return (
    <main {...applyStyles(styles.main)}>
      <TextLink className={styles.back} render={<Link to="/invitations" />}>
        <ArrowLeftIcon aria-hidden size={16} />
        {t("shell.nav.invitations")}
      </TextLink>
      <EntryInvitationAcceptPage reference={{ invitationId }} />
    </main>
  );
}
