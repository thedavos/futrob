"use client";

import { useNavigate } from "@tanstack/react-router";
import { authClient } from "@/modules/identity/auth-client.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { InvitationCodeForm } from "@/shared/presentation/invitations/invitation-code-form.tsx";
import { competitionInvitationRedirect } from "./accept-invitation-once.ts";
import { invitationAcceptErrorMessage } from "./invitation-accept-errors.ts";
import { useAcceptInvitationMutation } from "./organization-queries.ts";

export function AcceptInvitationForm({ initialToken = "" }: Readonly<{ initialToken?: string }>) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const session = authClient.useSession();
  const mutation = useAcceptInvitationMutation();
  return (
    <InvitationCodeForm
      kind="competition"
      initialToken={initialToken}
      submitting={mutation.isPending}
      accepted={mutation.isSuccess}
      errorMessage={(error) =>
        error?.code === "organizations.invitation_invalid" &&
        session.data?.user.emailVerified === false
          ? t("invitations.accept.verifyAndRetry")
          : invitationAcceptErrorMessage(error, t)
      }
      onAccept={async (token) => {
        const accepted = await mutation.mutateAsync({ token });
        await navigate({ ...competitionInvitationRedirect(accepted), ignoreBlocker: true });
      }}
    />
  );
}
