"use client";

import { Link } from "@tanstack/react-router";
import { ShieldCheckIcon, TrophyIcon } from "@phosphor-icons/react";
import { useId } from "react";
import {
  Button,
  EmptyState,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateTitle,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { CreateCompetitionButton } from "./create-competition-button.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";

export function OrganizationHomeEmpty({
  canCreate,
  organizationId,
}: {
  readonly canCreate: boolean;
  readonly organizationId: string;
}) {
  const { t } = useI18n();
  const titleId = useId();

  return (
    <EmptyState visual={TrophyIcon} aria-labelledby={titleId}>
      <EmptyStateCopy>
        <EmptyStateTitle id={titleId}>{t("org.home.empty.title")}</EmptyStateTitle>
        <EmptyStateDescription>{t("org.home.empty.description")}</EmptyStateDescription>
      </EmptyStateCopy>
      {canCreate ? (
        <EmptyStateActions>
          <CreateCompetitionButton compact organizationId={organizationId} />
        </EmptyStateActions>
      ) : null}
    </EmptyState>
  );
}

export function OrganizationHomeMemberOverview() {
  const { t } = useI18n();
  const titleId = useId();

  return (
    <EmptyState visual={ShieldCheckIcon} aria-labelledby={titleId}>
      <EmptyStateCopy>
        <EmptyStateTitle id={titleId}>{t("org.home.member.title")}</EmptyStateTitle>
        <EmptyStateDescription>{t("org.home.member.description")}</EmptyStateDescription>
      </EmptyStateCopy>
      <EmptyStateActions>
        <Button render={<Link to="/player/competitions" />} variant="secondary">
          {t("org.home.member.action")}
        </Button>
      </EmptyStateActions>
    </EmptyState>
  );
}

export function OrganizationHomeLoadError({
  message,
  onRetry,
}: {
  readonly message: string;
  readonly onRetry: () => void;
}) {
  const { t } = useI18n();
  return <RetryAlert message={message} retry={onRetry} t={t} />;
}
