import { ArrowClockwiseIcon } from "@phosphor-icons/react";
import { Alert } from "@futrob/ui";
import type { Translator } from "./i18n/translate.ts";
import { NoticeAction, NoticeRow } from "./action-notice.tsx";

/** A custom actionLabel can describe a different recovery, such as returning to page one. */
export function RetryAlert({
  message,
  retry,
  actionLabel,
  t,
  variant = "destructive",
  disabled,
}: {
  readonly message: string;
  readonly retry: () => void;
  readonly actionLabel?: string;
  readonly t: Translator;
  readonly variant?: "destructive" | "warning";
  readonly disabled?: boolean;
}) {
  return (
    <Alert variant={variant}>
      <NoticeRow>
        <span>{message}</span>
        <NoticeAction onClick={retry} disabled={disabled}>
          {!actionLabel && <ArrowClockwiseIcon size={16} aria-hidden />}
          {actionLabel ?? t("common.retry")}
        </NoticeAction>
      </NoticeRow>
    </Alert>
  );
}
