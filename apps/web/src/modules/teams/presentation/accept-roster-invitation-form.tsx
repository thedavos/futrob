"use client";

import { useNavigate } from "@tanstack/react-router";

import { Alert, AlertDescription } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { InvitationCodeForm } from "@/shared/presentation/invitations/invitation-code-form.tsx";
import { rosterInvitationErrorMessage } from "./accept-roster-invitation-once.ts";
import { useAcceptRosterInvitationMutation } from "./player-queries.ts";

export function AcceptRosterInvitationForm() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const mutation = useAcceptRosterInvitationMutation();
  if (mutation.isSuccess) {
    return (
      <Alert variant="success">
        <AlertDescription>{t("rosterInvitations.accept.accepted")}</AlertDescription>
      </Alert>
    );
  }
  return (
    <InvitationCodeForm
      kind="roster"
      submitting={mutation.isPending}
      accepted={mutation.isSuccess}
      errorMessage={(error) => rosterInvitationErrorMessage(error?.code ?? "unknown", t)}
      onAccept={async (token) => {
        await mutation.mutateAsync({ token });
        await navigate({ to: "/player", ignoreBlocker: true });
      }}
    />
  );
}
