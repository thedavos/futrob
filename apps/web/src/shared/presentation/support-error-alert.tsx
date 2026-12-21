"use client";

import type { RequestId } from "@futrob/api-contracts";
import * as stylex from "@stylexjs/stylex";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  applyStyles,
  Collapsible,
  CollapsibleTrigger,
  CollapsibleContent,
} from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { CheckIcon, CopyIcon, CaretDownIcon, CaretUpIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { NoticeAction, NoticeRow } from "./action-notice.tsx";
import { useCopyFeedback } from "@/shared/presentation/use-copy-feedback.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";

export interface SupportError {
  readonly message: string;
  readonly requestId?: RequestId;
  readonly retryAfterSeconds?: number;
}

export interface SupportErrorAlertCopy {
  readonly retryAfter: (seconds: number) => string;
  readonly codeLabel: string;
  readonly copyAria: string;
  readonly copyAction: string;
  readonly copyDone: string;
  readonly copySuccess: string;
  readonly copyFailure: string;
}

const styles = stylex.create({
  trigger: {
    alignSelf: "start",
    width: "fit-content",
    maxWidth: "100%",
    justifyContent: "flex-start",
    minHeight: {
      default: "var(--control-height-dense)",
      [media.maxSm]: "var(--control-height-touch)",
      "@media (pointer: coarse)": "var(--control-height-touch)",
    },
    fontSize: "var(--text-xs)",
    fontWeight: 600,
    paddingInline: 0,
    backgroundColor: { default: "transparent", ":hover": "transparent" },
    borderColor: { default: "transparent", ":focus-visible": colors.ring },
    color: { default: colors.mutedForeground, ":hover": colors.foreground },
  },
  code: {
    color: colors.foreground,
    fontSize: "var(--text-xs)",
    lineHeight: 1.5,
    overflowWrap: "anywhere",
    userSelect: "all",
  },
  panel: { padding: "0.25rem" },
});

function SupportCode({
  requestId,
  copy,
}: {
  readonly requestId: RequestId;
  readonly copy: SupportErrorAlertCopy;
}) {
  const [open, setOpen] = useState(false);
  const { copyToClipboard, isCopied } = useCopyFeedback({ failure: { message: copy.copyFailure } });
  const Caret = open ? CaretUpIcon : CaretDownIcon;
  const Copy = isCopied ? CheckIcon : CopyIcon;
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger className={styles.trigger}>
        {copy.codeLabel}
        <Caret size={14} aria-hidden />
      </CollapsibleTrigger>
      <CollapsibleContent inert={!open}>
        <div {...applyStyles(styles.panel)}>
          <NoticeRow>
            <code {...applyStyles(styles.code)}>{requestId}</code>
            <NoticeAction
              aria-label={copy.copyAria}
              onClick={() => void copyToClipboard(requestId, copy.copySuccess)}
            >
              <Copy size={16} aria-hidden />
              {isCopied ? copy.copyDone : copy.copyAction}
            </NoticeAction>
          </NoticeRow>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

export function SupportErrorAlert({
  error,
  className,
  copy: copyOverride,
}: Readonly<{ error: SupportError; className?: string; copy?: SupportErrorAlertCopy }>) {
  const { t } = useI18n();
  const copy: SupportErrorAlertCopy = copyOverride ?? {
    retryAfter: (seconds) => t("support.retryAfter", { seconds }),
    codeLabel: t("support.codeLabel"),
    copyAria: t("support.copy.aria"),
    copyAction: t("support.copy.action"),
    copyDone: t("support.copy.done"),
    copySuccess: t("support.copy.success"),
    copyFailure: t("support.copy.failure"),
  };
  return (
    <Alert className={className} variant="destructive">
      <AlertTitle>{error.message}</AlertTitle>
      {error.retryAfterSeconds ? (
        <AlertDescription aria-live="polite">
          {copy.retryAfter(error.retryAfterSeconds)}
        </AlertDescription>
      ) : null}
      {error.requestId ? (
        <SupportCode key={error.requestId} requestId={error.requestId} copy={copy} />
      ) : null}
    </Alert>
  );
}
