import { createFileRoute } from "@tanstack/react-router";
import { AcceptInvitationPage } from "@/modules/organizations/presentation/accept-invitation-page.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_app/invitations/accept/")({
  head: localizedHead("invitations.accept.pageTitle"),
  component: AcceptInvitationPage,
});
