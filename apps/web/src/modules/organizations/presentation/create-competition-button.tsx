"use client";

import { Link } from "@tanstack/react-router";
import { PlusIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { Button, applyStyles } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";

const styles = stylex.create({
  long: { display: { default: "inline", "@container (max-width: 30rem)": "none" } },
  short: { display: { default: "none", "@container (max-width: 30rem)": "inline" } },
});
export function CreateCompetitionButton({
  organizationId,
  compact = false,
}: {
  readonly organizationId: string;
  readonly compact?: boolean;
}) {
  const { t } = useI18n();
  return (
    <Button
      dense={compact}
      aria-label={t("org.home.createCompetition")}
      render={<Link params={{ orgId: organizationId }} to="/orgs/$orgId/competitions/new" />}
    >
      <PlusIcon aria-hidden="true" />
      <span {...applyStyles(compact && styles.long)}>{t("org.home.createCompetition")}</span>
      {compact && <span {...applyStyles(styles.short)}>{t("org.home.createShort")}</span>}
    </Button>
  );
}
