"use client";

import * as stylex from "@stylexjs/stylex";
import { applyStyles, PageHeader, PageHeaderDescription, PageHeaderTitle } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { AcceptInvitationForm } from "./accept-invitation-form.tsx";

const styles = stylex.create({
  main: {
    width: "100%",
    maxWidth: "36rem",
  },
});

export function AcceptInvitationPage({ initialToken }: Readonly<{ initialToken?: string }>) {
  const { t } = useI18n();
  return (
    <main {...applyStyles(styles.main)}>
      <PageHeader>
        <PageHeaderTitle>{t("invitations.accept.title")}</PageHeaderTitle>
        <PageHeaderDescription>{t("invitations.accept.description")}</PageHeaderDescription>
      </PageHeader>
      <AcceptInvitationForm initialToken={initialToken} />
    </main>
  );
}
