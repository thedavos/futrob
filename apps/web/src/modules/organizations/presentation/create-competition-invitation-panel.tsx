"use client";

import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import {
  Alert,
  AlertDescription,
  applyStyles,
  Button,
  Field,
  FieldLabel,
  Input,
  typography,
  useCopyToClipboard,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { CheckIcon, WarningCircleIcon, CopyIcon, LinkSimpleIcon } from "@phosphor-icons/react";
import { buildInvitationShareUrl } from "@/modules/organizations/presentation/invitation-share-url.ts";
import { useCreateCompetitionInvitationMutation } from "@/modules/organizations/presentation/organization-queries.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";

const styles = stylex.create({
  section: {
    marginTop: "2.5rem",
    display: "flex",
    flexDirection: "column",
    gap: "1rem",
  },
  header: {
    display: "flex",
    flexDirection: "column",
    gap: "0.5rem",
  },
  title: {
    fontSize: "1.25rem",
    lineHeight: "1.75rem",
    fontWeight: 600,
  },
  copy: {
    color: colors.mutedForeground,
  },
  icon: {
    width: "1rem",
    height: "1rem",
  },
  share: {
    display: "flex",
    flexDirection: "column",
    gap: "0.75rem",
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: colors.borderSubtle,
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: colors.borderSubtle,
    paddingBlock: "1rem",
  },
});

const icon = applyStyles(styles.icon);

export function CreateCompetitionInvitationPanel({
  organizationId,
  competitionId,
}: Readonly<{ organizationId: string; competitionId: string }>) {
  const { t } = useI18n();
  const createInvitation = useCreateCompetitionInvitationMutation(organizationId, competitionId);
  const { isCopied, copyToClipboard, reset: resetCopied } = useCopyToClipboard();
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate() {
    setError(null);
    resetCopied();
    try {
      const created = await createInvitation.mutateAsync({
        role: "player",
        redeemPolicy: "single",
      });
      setShareUrl(buildInvitationShareUrl(created.token));
    } catch {
      setError(t("invitations.create.error"));
    }
  }

  async function handleCopy() {
    if (!shareUrl) return;
    const copied = await copyToClipboard(shareUrl);
    if (!copied) {
      setError(t("invitations.create.copyError"));
    }
  }

  return (
    <section aria-labelledby="invite-link-title" {...applyStyles(styles.section)}>
      <div {...applyStyles(styles.header)}>
        <h2 {...applyStyles(styles.title)} id="invite-link-title">
          {t("invitations.create.title")}
        </h2>
        <p {...applyStyles(typography.caption, styles.copy)}>
          {t("invitations.create.description")}
        </p>
      </div>

      {error ? (
        <Alert variant="destructive">
          <WarningCircleIcon aria-hidden="true" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <Button
        disabled={createInvitation.isPending}
        onClick={() => void handleCreate()}
        type="button"
      >
        <LinkSimpleIcon aria-hidden="true" className={icon.className} style={icon.style} />
        {t("invitations.create.action")}
      </Button>

      {shareUrl ? (
        <div {...applyStyles(styles.share)}>
          <Field name="shareUrl">
            <FieldLabel htmlFor="invitation-share-url">
              {t("invitations.create.shareUrlLabel")}
            </FieldLabel>
            <Input id="invitation-share-url" name="shareUrl" readOnly value={shareUrl} />
          </Field>
          <Button onClick={() => void handleCopy()} type="button" variant="outline">
            {isCopied ? (
              <CheckIcon aria-hidden="true" className={icon.className} style={icon.style} />
            ) : (
              <CopyIcon aria-hidden="true" className={icon.className} style={icon.style} />
            )}
            {isCopied ? t("invitations.create.copied") : t("invitations.create.copy")}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
