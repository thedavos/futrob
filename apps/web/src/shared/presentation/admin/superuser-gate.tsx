"use client";

import type { ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, PageHeaderTitle } from "@futrob/ui";
import { AccessDeniedState } from "@/shared/presentation/access-denied-state.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { useIsSuperuser } from "@/shared/presentation/permissions/index.ts";
import { invalidateEffectiveAccessQueries } from "@/shared/presentation/query/invalidate-effective-access.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { PendingScreen } from "@/shared/presentation/status-screen.tsx";

const styles = stylex.create({
  page: { display: "grid", gap: "1rem", width: "100%", minWidth: 0 },
});

/**
 * Mounts the administration screens only for a confirmed superuser, so none of them reads
 * or renders private data while access is unknown, refused or could not be checked. It reads
 * the same cached `effective-access` entry as the account menu. The product API stays the
 * authority: a screen whose own read answers 403 shows `AdminAccessDenied` in place.
 */
export function SuperuserGate({ children }: { readonly children: ReactNode }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const access = useIsSuperuser();

  if (access.loading) {
    return <PendingScreen message={t("admin.checkingAccess")} placement="region" />;
  }
  if (!access.unavailable && access.allowed) return children;
  return (
    <main {...applyStyles(styles.page)}>
      <PageHeaderTitle>{t("admin.title")}</PageHeaderTitle>
      {access.unavailable ? (
        <RetryAlert
          message={t("admin.accessUnavailable")}
          retry={() => void invalidateEffectiveAccessQueries(queryClient)}
          t={t}
        />
      ) : (
        <AdminAccessDenied />
      )}
    </main>
  );
}

/** The refusal every administration screen shows, with a way back to the personal space. */
export function AdminAccessDenied() {
  const { t } = useI18n();
  return (
    <AccessDeniedState
      description={t("admin.denied.description")}
      exit={{ label: t("player.backToWorkspace"), link: <Link to="/player" /> }}
      title={t("admin.denied.title")}
    />
  );
}
