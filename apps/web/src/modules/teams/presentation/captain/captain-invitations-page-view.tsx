"use client";

import { useState } from "react";
import type { CompetitionTeamManagementDetailResponse } from "@futrob/api-contracts";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  applyStyles,
  Button,
  Caption,
  Heading,
  TextLink,
  typography,
} from "@futrob/ui";
import {
  CheckCircleIcon,
  CheckIcon,
  CopyIcon,
  InfoIcon,
  LinkIcon,
  PlusIcon,
} from "@phosphor-icons/react";
import envelope from "@/assets/illustration-invitations.webp";
import { useCopyFeedback } from "@/shared/presentation/use-copy-feedback.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { SupportError } from "@/shared/presentation/support-error-alert.tsx";
import type { CreateInvitationInput } from "../competition-team-actions.tsx";
import { CaptainEntryClosedAlert } from "./captain-entry-closed-alert.tsx";
import type { CaptainLinks } from "./captain-links.tsx";
import { CaptainPageFrame } from "./captain-page-frame.tsx";
import { RosterSummary } from "./roster-summary.tsx";
import { isRosterWritable, type CaptainTeamAccess } from "./captain-team-access.ts";
import type { CaptainCapabilities } from "./use-captain-team.ts";
import { InvitationForm } from "./invitation-form.tsx";
import { styles } from "./captain-invitations.styles.ts";

type CreatedInvitation = {
  readonly url: string;
  readonly recipient: string | null;
  readonly group: boolean;
};

export type CaptainInvitationsPageViewProps = {
  readonly access: CaptainTeamAccess;
  readonly capabilities: CaptainCapabilities;
  readonly competitionName?: string;
  readonly detail: CompetitionTeamManagementDetailResponse | null;
  readonly error: SupportError | null;
  readonly busy?: boolean;
  readonly created: CreatedInvitation | null;
  readonly createError?: SupportError | null;
  readonly links: CaptainLinks;
  readonly onRetry: () => void;
  readonly onRetryDetail: () => void;
  readonly onReset: () => void;
  readonly onCreateInvitation: (input: CreateInvitationInput) => Promise<void>;
};

export function CaptainInvitationsPageView(props: CaptainInvitationsPageViewProps) {
  return (
    <CaptainPageFrame
      access={props.access}
      competitionName={props.competitionName}
      detail={props.detail}
      error={props.error}
      forbiddenKey="captain.forbidden.invitations"
      links={props.links}
      onRetry={props.onRetry}
      onRetryDetail={props.onRetryDetail}
      page="captain.invitations"
    >
      {(loaded) => <InvitationsContent key={loaded.entry.id} {...props} detail={loaded} />}
    </CaptainPageFrame>
  );
}

function InvitationsContent({
  detail,
  capabilities,
  created,
  links,
  busy,
  createError,
  onCreateInvitation,
  onReset,
}: CaptainInvitationsPageViewProps & {
  readonly detail: CompetitionTeamManagementDetailResponse;
}) {
  const { t } = useI18n();
  const { roster } = detail;
  const full = roster.memberCount >= roster.maxSize;
  const closed = roster.state === "closed";
  return (
    <>
      <RosterSummary detail={detail} />
      {!isRosterWritable(detail.entry.status) ? (
        <CaptainEntryClosedAlert />
      ) : closed || full ? (
        <Alert>
          <AlertTitle>
            {t(closed ? "captain.invitations.closed.title" : "captain.invitations.full.title")}
          </AlertTitle>
          <AlertDescription>
            {t(
              closed
                ? "captain.invitations.closed.description"
                : "captain.invitations.full.description",
            )}{" "}
            {capabilities.manageRoster && (
              <TextLink render={links.roster}>{t("captain.invitations.closed.action")}</TextLink>
            )}
          </AlertDescription>
        </Alert>
      ) : created ? (
        <InvitationCreated invitation={created} onReset={onReset} />
      ) : (
        <InvitationForm
          canManageRoles={capabilities.manageRoles}
          busy={busy}
          error={createError}
          onReset={onReset}
          onCreate={onCreateInvitation}
        />
      )}
    </>
  );
}

function InvitationCreated({
  invitation,
  onReset,
}: {
  readonly invitation: CreatedInvitation;
  readonly onReset: () => void;
}) {
  const { t } = useI18n();
  const { url, recipient, group } = invitation;
  const { copyToClipboard, isCopied } = useCopyFeedback({ failure: "inline" });
  const [copyFailed, setCopyFailed] = useState(false);
  return (
    <section {...applyStyles(styles.panel, styles.result)}>
      <img alt="" data-outline="none" src={envelope} {...applyStyles(styles.envelope)} />
      <div {...applyStyles(styles.receipt)}>
        <div role="status" {...applyStyles(styles.copy)}>
          <Heading as="h2" className={[styles.title, styles.line]}>
            <CheckCircleIcon aria-hidden="true" size={22} {...applyStyles(styles.open)} />
            {t(recipient ? "captain.invitations.sent" : "roster.link.title")}
          </Heading>
          <p {...applyStyles(typography.body, styles.muted)}>
            {recipient
              ? t("captain.invitations.recipient", { name: recipient })
              : t(group ? "captain.invitations.shareGroup" : "captain.invitations.shareSingle")}
          </p>
        </div>
        <div {...applyStyles(styles.copyLine)}>
          <div {...applyStyles(styles.line, styles.url)}>
            <LinkIcon aria-hidden="true" size={18} />
            <span {...applyStyles(styles.linkText)}>{url}</span>
          </div>
          <Button onClick={async () => setCopyFailed(!(await copyToClipboard(url)))}>
            {isCopied ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
            {t("roster.link.copy")}
          </Button>
        </div>
        <div {...applyStyles(styles.resultFooter)}>
          <Caption as="span" aria-live="polite" className={styles.line}>
            <InfoIcon aria-hidden="true" size={16} />
            {t(copyFailed ? "captain.invitations.copyFailed" : "captain.invitations.copyHint")}
          </Caption>
          <Button variant="link" onClick={onReset}>
            <PlusIcon aria-hidden="true" />
            {t("captain.invitations.new")}
          </Button>
        </div>
      </div>
    </section>
  );
}
