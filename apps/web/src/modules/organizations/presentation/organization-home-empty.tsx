"use client";

import { useId } from "react";
import {
  EmptyState,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateIcon,
  EmptyStateTitle,
} from "@futrob/ui";
import createCompetitionUrl from "@/assets/illustration-create-competition.webp";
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
    <EmptyState aria-labelledby={titleId}>
      <EmptyStateIcon>
        <img
          alt=""
          data-outline="none"
          decoding="async"
          loading="lazy"
          src={createCompetitionUrl}
        />
      </EmptyStateIcon>
      <EmptyStateCopy>
        <EmptyStateTitle id={titleId}>{t("org.home.empty.title")}</EmptyStateTitle>
        <EmptyStateDescription>{t("org.home.empty.description")}</EmptyStateDescription>
      </EmptyStateCopy>
      {canCreate ? (
        <EmptyStateActions>
          <CreateCompetitionButton organizationId={organizationId} />
        </EmptyStateActions>
      ) : null}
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
