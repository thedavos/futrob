"use client";

import { useId, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import {
  Alert,
  AlertDescription,
  applyStyles,
  Button,
  DialogClose,
  DialogBody,
  DialogFooter,
  EmptyState,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateIcon,
  EmptyStateTitle,
  Field,
  FieldDescription,
  FieldLabel,
  InputWithIcon,
  typography,
  useToast,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import {
  ArrowsClockwiseIcon,
  CheckIcon,
  CircleNotchIcon,
  CopyIcon,
  WhatsappLogoIcon,
} from "@phosphor-icons/react";
import { CompetitionsClientError } from "../competitions-browser-client.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { useCopyFeedback } from "@/shared/presentation/use-copy-feedback.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  entryInvitationErrorMessage,
  entryInvitationErrorText,
  type EntryInvitationErrorCopy,
} from "./entry-invitation-copy.ts";

/** The competition link as the dialog shows it; `url` is the full browser URL. */
export type InvitationLinkState =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly url: string; readonly whatsAppUrl: string }
  | { readonly kind: "error"; readonly error: CompetitionsClientError | null };

const spin = stylex.keyframes({
  to: { transform: "rotate(360deg)" },
});

const styles = stylex.create({
  body: {
    display: "grid",
    gap: { default: "0.75rem", [media.sm]: "1.25rem" },
  },
  intro: {
    display: "grid",
    gap: "0.25rem",
  },
  muted: {
    margin: 0,
    color: colors.mutedForeground,
  },
  // Same control → hint rhythm as `Field`, so the Discord hint matches the link hint.
  share: {
    display: "grid",
    gap: "0.5rem",
  },
  shareActions: {
    display: "grid",
    gap: "0.75rem",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      [media.sm]: "repeat(2, minmax(0, 1fr))",
    },
  },
  confirm: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "0.5rem",
  },
  footer: { justifyContent: "space-between", gap: "0.5rem" },
  linkState: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "0.5rem",
  },
  status: {
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    margin: 0,
  },
  footerError: {
    flexBasis: "100%",
  },
  dot: {
    width: "0.5rem",
    height: "0.5rem",
    borderRadius: "var(--corner-full)",
    backgroundColor: colors.primary,
  },
  spinner: {
    width: "2rem",
    height: "2rem",
    animationName: {
      default: spin,
      [media.reduceMotion]: "none",
    },
    animationDuration: "1s",
    animationTimingFunction: "linear",
    animationIterationCount: "infinite",
  },
});

/**
 * «Por enlace»: the competition's shareable link, with copy and WhatsApp. Regenerating lives in
 * the footer next to the link status, and confirms in place because it revokes the old link.
 */
export function InviteTeamLinkTab({
  link,
  onRetry,
  onRegenerate,
}: {
  readonly link: InvitationLinkState;
  readonly onRetry: () => void;
  readonly onRegenerate: () => Promise<void>;
}) {
  const { t } = useI18n();
  const ids = { url: useId(), urlHint: useId() };
  const { copyToClipboard, isCopied } = useCopyFeedback();
  const [confirming, setConfirming] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [regenerateError, setRegenerateError] = useState<EntryInvitationErrorCopy | null>(null);
  const toast = useToast();
  const url = link.kind === "ready" ? link.url : "";

  async function regenerate() {
    setRegenerating(true);
    setRegenerateError(null);
    try {
      await onRegenerate();
      setConfirming(false);
      toast.show({
        id: "competition-link-regenerated",
        variant: "success",
        title: t("competitions.entryInvitation.link.regenerated"),
      });
    } catch (caught) {
      setRegenerateError({
        kind: "request",
        error: caught instanceof CompetitionsClientError ? caught : null,
        fallback: "competitions.entryInvitation.link.regenerateFailed",
      });
    } finally {
      setRegenerating(false);
    }
  }

  return (
    <>
      <DialogBody>
        <div {...applyStyles(styles.body)}>
          {link.kind === "loading" ? (
            <EmptyState
              aria-busy="true"
              aria-label={t("competitions.entryInvitation.link.loading")}
              role="status"
            >
              <EmptyStateIcon>
                <CircleNotchIcon aria-hidden="true" {...applyStyles(styles.spinner)} />
              </EmptyStateIcon>
              <EmptyStateCopy>
                <EmptyStateTitle>
                  {t("competitions.entryInvitation.link.preparing")}
                </EmptyStateTitle>
                <EmptyStateDescription>
                  {t("competitions.entryInvitation.link.preparingDescription")}
                </EmptyStateDescription>
              </EmptyStateCopy>
            </EmptyState>
          ) : (
            <>
              <div {...applyStyles(styles.intro)}>
                <h3 {...applyStyles(typography.host, typography.title)}>
                  {t("competitions.entryInvitation.link.title")}
                </h3>
                <p {...applyStyles(typography.caption, styles.muted)}>
                  {t("competitions.entryInvitation.link.description")}
                </p>
              </div>
              {link.kind === "error" ? (
                <RetryAlert
                  message={entryInvitationErrorMessage(
                    t,
                    link.error,
                    t("competitions.entryInvitation.link.loadFailed"),
                  )}
                  retry={onRetry}
                  t={t}
                />
              ) : (
                <>
                  <Field>
                    <FieldLabel htmlFor={ids.url}>
                      {t("competitions.entryInvitation.link.label")}
                    </FieldLabel>
                    <InputWithIcon
                      aria-describedby={ids.urlHint}
                      endAction={
                        <Button
                          aria-label={t("competitions.entryInvitation.link.copyLabel")}
                          onClick={() => void copyToClipboard(url)}
                          size="icon"
                          type="button"
                          variant="ghost"
                        >
                          {isCopied ? (
                            <CheckIcon aria-hidden="true" />
                          ) : (
                            <CopyIcon aria-hidden="true" />
                          )}
                        </Button>
                      }
                      id={ids.url}
                      onFocus={(event) => event.currentTarget.select()}
                      readOnly
                      value={url}
                    />
                    <FieldDescription id={ids.urlHint}>
                      {t("competitions.entryInvitation.link.hint")}
                    </FieldDescription>
                  </Field>
                  <div {...applyStyles(styles.share)}>
                    <div {...applyStyles(styles.shareActions)}>
                      <Button onClick={() => void copyToClipboard(url)} type="button">
                        {isCopied ? (
                          <CheckIcon aria-hidden="true" />
                        ) : (
                          <CopyIcon aria-hidden="true" />
                        )}
                        {t("competitions.entryInvitation.link.copy")}
                      </Button>
                      <Button
                        nativeButton={false}
                        render={
                          <a href={link.whatsAppUrl} rel="noopener noreferrer" target="_blank" />
                        }
                        // An external share target navigates; Base UI would announce it as a button.
                        role="link"
                        variant="outline"
                      >
                        <WhatsappLogoIcon aria-hidden="true" />
                        {t("competitions.entryInvitation.link.whatsApp")}
                      </Button>
                    </div>
                    <p {...applyStyles(typography.caption, styles.muted)}>
                      {t("competitions.entryInvitation.link.discord")}
                    </p>
                  </div>
                </>
              )}
              <Alert>
                <AlertDescription>{t("competitions.entryInvitation.link.notice")}</AlertDescription>
              </Alert>
            </>
          )}
        </div>
      </DialogBody>
      <DialogFooter className={styles.footer}>
        {confirming ? (
          <div {...applyStyles(styles.confirm)}>
            <p {...applyStyles(typography.caption, styles.muted)}>
              {t("competitions.entryInvitation.link.confirmRegenerate")}
            </p>
            <Button
              disabled={regenerating}
              onClick={() => setConfirming(false)}
              type="button"
              variant="ghost"
            >
              {t("competitions.entryInvitation.link.cancel")}
            </Button>
            <Button
              aria-busy={regenerating || undefined}
              disabled={regenerating}
              onClick={() => void regenerate()}
              type="button"
              variant="outline"
            >
              {t("competitions.entryInvitation.link.regenerate")}
            </Button>
          </div>
        ) : (
          <div {...applyStyles(styles.linkState)}>
            {link.kind === "ready" ? (
              <p {...applyStyles(typography.caption, styles.status)}>
                <span aria-hidden="true" {...applyStyles(styles.dot)} />
                {t("competitions.entryInvitation.link.active")}
              </p>
            ) : null}
            {link.kind === "ready" ? (
              <Button
                aria-label={t("competitions.entryInvitation.link.regenerateLabel")}
                onClick={() => {
                  setConfirming(true);
                }}
                type="button"
                variant="ghost"
              >
                <ArrowsClockwiseIcon aria-hidden="true" />
                {t("competitions.entryInvitation.link.regenerate")}
              </Button>
            ) : null}
          </div>
        )}
        {/* The pending regenerate decision owns the footer until it is confirmed or cancelled. */}
        {confirming ? null : (
          <DialogClose render={<Button type="button" variant="outline" />}>
            {t("competitions.entryInvitation.link.done")}
          </DialogClose>
        )}
        {regenerateError ? (
          <p role="alert" {...applyStyles(typography.caption, styles.muted, styles.footerError)}>
            {entryInvitationErrorText(t, regenerateError)}
          </p>
        ) : null}
      </DialogFooter>
    </>
  );
}
