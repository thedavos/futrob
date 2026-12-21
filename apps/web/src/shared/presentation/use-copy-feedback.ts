"use client";

import { useRef } from "react";
import { useCopyToClipboard, useExternalSync, useToast } from "@futrob/ui";
import { useI18n } from "./i18n/i18n-provider.tsx";

// Keep the checkmark local to the trigger. Never announce clipboard contents,
// which can include a private invitation link or a support reference.
export function useCopyFeedback({
  failure,
  timeout,
  scope,
}: { failure?: "inline" | { message: string }; timeout?: number; scope?: object } = {}) {
  const { t } = useI18n();
  const toast = useToast();
  const { copyToClipboard, isCopied, reset } = useCopyToClipboard({ timeout });

  // A clipboard permission prompt can outlive the selected export or its dialog.
  const currentScope = useRef<typeof scope | null>(scope);
  useExternalSync(() => {
    currentScope.current = scope;
    return () => {
      currentScope.current = null;
    };
  }, [scope]);

  function notifyCopied(title: string) {
    if (currentScope.current !== scope) return;
    toast.show({ id: "clipboard", variant: "success", title });
  }

  function notifyFailure() {
    if (currentScope.current !== scope) return;
    if (failure === "inline") {
      toast.close("clipboard");
    } else {
      toast.show({
        id: "clipboard",
        variant: "destructive",
        title: failure?.message ?? t("toast.copyFailed"),
      });
    }
  }

  async function copy(value: string, title = t("toast.linkCopied")) {
    const copied = await copyToClipboard(value);
    if (copied) notifyCopied(title);
    else notifyFailure();
    return copied;
  }

  return { copyToClipboard: copy, isCopied, reset, notifyCopied, notifyFailure };
}
