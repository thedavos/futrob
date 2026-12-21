"use client";

import { Link, useLocation } from "@tanstack/react-router";
import { ArrowLeftIcon, CaretDownIcon, QuestionIcon } from "@phosphor-icons/react";
import { applyStyles, Logo, PageHeaderTitle, TextLink, typography } from "@futrob/ui";
import stadium from "@/assets/landing-stadium-small.webp";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { AcceptInvitationForm } from "./accept-invitation-form.tsx";
import { styles } from "@/shared/presentation/invitations/invitation.styles.ts";
import { styles as ticket } from "./accept-invitation.styles.ts";

declare module "@tanstack/react-router" {
  interface HistoryState {
    invitationSource?: "invitations" | "organizations";
  }
}

function InvitationReturn() {
  const { t } = useI18n();
  const source = useLocation({ select: (location) => location.state.invitationSource });
  const back =
    source === "invitations"
      ? ({ to: "/invitations", label: t("shell.nav.invitations") } as const)
      : source === "organizations"
        ? ({ to: "/orgs", label: t("organizations.picker.title") } as const)
        : ({ to: "/player/competitions", label: t("shell.nav.competitions") } as const);
  return (
    <TextLink className={styles.back} render={<Link to={back.to} />}>
      <ArrowLeftIcon aria-hidden size={16} />
      {back.label}
    </TextLink>
  );
}

export function AcceptInvitationPage({ initialToken }: Readonly<{ initialToken?: string }>) {
  const { t } = useI18n();
  return (
    <main {...applyStyles(styles.main)}>
      <InvitationReturn />
      <div {...applyStyles(ticket.ticket)}>
        <div aria-hidden {...applyStyles(ticket.art)}>
          <img alt="" src={stadium} {...applyStyles(ticket.player)} />
          <Logo width={24} />
          <span {...applyStyles(ticket.bars)} />
        </div>
        <div {...applyStyles(ticket.body)}>
          <div aria-hidden {...applyStyles(ticket.seam)}>
            <span {...applyStyles(ticket.notch, ticket.start)} />
            <span {...applyStyles(ticket.notch, ticket.end)} />
          </div>
          <header {...applyStyles(styles.header)}>
            <PageHeaderTitle>{t("invitations.accept.pageTitle")}</PageHeaderTitle>
            <p {...applyStyles(typography.body, styles.muted)}>
              {t("invitations.accept.description")}
            </p>
          </header>
          <AcceptInvitationForm initialToken={initialToken} />
          <details {...applyStyles(styles.help)}>
            <summary {...applyStyles(typography.body, styles.toggle)}>
              <QuestionIcon size={16} aria-hidden />
              {t("invitations.accept.help")}
              <CaretDownIcon aria-hidden size={15} {...applyStyles(styles.caret)} />
            </summary>
            <p {...applyStyles(typography.body, styles.muted, styles.answer)}>
              {t("invitations.accept.helpText")}
            </p>
            <TextLink
              className={styles.switchLink}
              render={<Link to="/roster-invitations/accept" />}
            >
              {t("invitations.accept.goToRoster")}
            </TextLink>
          </details>
        </div>
      </div>
    </main>
  );
}
