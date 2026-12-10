"use client";

import type { ReactNode } from "react";
import { ToastProvider } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";

/**
 * The app's single toast host with localized region and close labels. The region announces each
 * toast itself, so callers never repeat the text through `LiveStatusRegion`.
 */
export function AppToastProvider({ children }: { readonly children: ReactNode }) {
  const { t } = useI18n();
  return (
    <ToastProvider closeLabel={t("toast.close")} label={t("toast.region")}>
      {children}
    </ToastProvider>
  );
}
