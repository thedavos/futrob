import type { ReactNode } from "react";
import { ArrowLeftIcon, CaretDownIcon, QuestionIcon, UsersThreeIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import {
  applyStyles,
  Avatar,
  AvatarFallback,
  AvatarImage,
  Caption,
  Logo,
  PageHeaderTitle,
  TextLink,
  typography,
} from "@futrob/ui";
import shirt from "@/assets/roster-shirt.svg";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { initialsFromName } from "@/shared/presentation/initials-from-name.ts";
import { styles as shared } from "@/shared/presentation/invitations/invitation.styles.ts";
import { AcceptRosterInvitationForm } from "./accept-roster-invitation-form.tsx";
import { styles } from "./roster-invitation-page.styles.ts";

type Props = {
  accountName?: string;
  avatar?: string | null;
  children?: ReactNode;
};

export function RosterInvitationPage({ accountName, avatar, children }: Readonly<Props>) {
  const { t } = useI18n();
  return (
    <main {...applyStyles(shared.main, Boolean(children) && styles.standalone)}>
      <div {...applyStyles(styles.top)}>
        {children ? (
          <span {...applyStyles(typography.title, styles.brand)}>
            <Logo width={24} />
            Futrob
          </span>
        ) : null}
        <TextLink className={shared.back} render={<Link to="/invitations" />}>
          <ArrowLeftIcon aria-hidden size={16} />
          {t("shell.nav.invitations")}
        </TextLink>
      </div>
      <section {...applyStyles(styles.panel)}>
        <div aria-hidden {...applyStyles(styles.locker)}>
          <span {...applyStyles(styles.lamp)} />
          <img alt="" src={shirt} {...applyStyles(styles.shirt)} />
          <Logo className={styles.mark} />
        </div>
        <div {...applyStyles(styles.body)}>
          <header {...applyStyles(shared.header)}>
            <PageHeaderTitle>{t("rosterInvitations.accept.title")}</PageHeaderTitle>
            {!children && (
              <p {...applyStyles(typography.body, shared.muted)}>
                {t("rosterInvitations.accept.description")}
              </p>
            )}
          </header>
          {accountName && (
            <div {...applyStyles(styles.account)}>
              <Avatar className={styles.avatar}>
                {avatar && <AvatarImage alt="" src={avatar} />}
                <AvatarFallback>{initialsFromName(accountName)}</AvatarFallback>
              </Avatar>
              <div {...applyStyles(styles.identity)}>
                <Caption as="p">{t("rosterInvitations.accept.account")}</Caption>
                <strong {...applyStyles(typography.body, styles.name)}>{accountName}</strong>
              </div>
              <UsersThreeIcon aria-hidden size={18} {...applyStyles(shared.muted)} />
            </div>
          )}
          {children ?? <AcceptRosterInvitationForm />}
          <details {...applyStyles(shared.help)}>
            <summary {...applyStyles(typography.body, shared.toggle)}>
              <QuestionIcon aria-hidden size={16} />
              {t("rosterInvitations.accept.help")}
              <CaretDownIcon aria-hidden size={15} {...applyStyles(shared.caret)} />
            </summary>
            <p {...applyStyles(typography.body, shared.muted, shared.answer)}>
              {t("rosterInvitations.accept.helpText")}
            </p>
          </details>
        </div>
      </section>
    </main>
  );
}
