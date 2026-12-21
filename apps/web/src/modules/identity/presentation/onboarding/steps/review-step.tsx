"use client";

import * as stylex from "@stylexjs/stylex";
import { applyStyles, Badge, Button, Card, CardContent, typography, type Icon } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import {
  PencilSimpleIcon,
  ShieldIcon,
  SignpostIcon,
  TicketIcon,
  UserIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";
import type { OnboardingStepDto } from "@futrob/api-contracts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { OnboardingActions } from "../onboarding-actions.tsx";
import {
  validCompleteAccount,
  validOptionalAccount,
  validOrganizationName,
} from "../onboarding-draft-validators.ts";
import { useOnboardingFlow } from "../onboarding-flow.tsx";
import { OnboardingShell } from "../onboarding-shell.tsx";
import { eaPlatformLabel, platformLabel, stepsForPath } from "../onboarding-step-meta.ts";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";

const styles = stylex.create({
  content: {
    paddingInline: { default: "0.875rem", [media.sm]: "1.25rem" },
    paddingBottom: 0,
  },
  row: {
    display: "grid",
    gap: "0.125rem",
    borderTopWidth: { default: 1, ":first-child": 0 },
    borderTopStyle: "solid",
    borderTopColor: colors.border,
    paddingBlock: "0.75rem",
  },
  term: {
    display: "flex",
    alignItems: "center",
    gap: "0.75rem",
    color: colors.mutedForeground,
  },
  icon: {
    width: "1.25rem",
    height: "1.25rem",
    flexShrink: 0,
    position: "relative",
    top: "0.75rem",
  },
  detail: {
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    paddingLeft: "2rem",
    justifyContent: "space-between",
    overflowWrap: "anywhere",
  },
  value: { fontWeight: 600 },
  edit: {
    marginBlock: "-0.5rem",
    position: "relative",
    top: "-0.5rem",
    minWidth: "var(--control-height-touch)",
    paddingLeft: "0.375rem",
    paddingRight: "0.375rem",
    color: colors.mutedForeground,
  },
  editLabel: { display: { default: "none", [media.sm]: "inline" } },
  incomplete: {
    marginTop: "1rem",
    textAlign: "center",
    color: colors.mutedForeground,
  },
});

export function OnboardingReview() {
  const flow = useOnboardingFlow();
  const { t } = useI18n();
  const path = flow.path ?? "player";
  const rows = reviewRows(flow, t);
  const canFinish =
    path === "organization"
      ? validOrganizationName(flow.draft.organizationName) && validOptionalAccount(flow.draft)
      : path === "invitation"
        ? Boolean(flow.draft.invitationPreview) && validOptionalAccount(flow.draft)
        : validOptionalAccount(flow.draft);
  const previous: OnboardingStepDto =
    path === "player"
      ? "club"
      : path === "organization" && !flow.draft.organizationAccountStep
        ? "organization"
        : "game-account";
  const primaryLabel = flow.retryBlocked
    ? t("onboarding.review.retry", { seconds: flow.retryAfterSeconds })
    : path === "organization"
      ? t("onboarding.review.finish.organization")
      : path === "invitation"
        ? t("onboarding.review.finish.invitation")
        : flow.draft.joiningCompetitionId
          ? t("onboarding.review.finish.competition")
          : t("onboarding.review.finish.player");

  return (
    <OnboardingShell
      currentStepId="review"
      reviewPath={path}
      description={
        path === "invitation"
          ? t("onboarding.review.invitationDescription")
          : t("onboarding.review.description")
      }
      onBack={() => void flow.goTo(previous, path)}
      saving={flow.saving}
      error={flow.error}
      steps={stepsForPath(t, path, flow.draft.organizationAccountStep)}
      title={t("onboarding.review.title")}
    >
      <Card>
        <CardContent className={styles.content}>
          <dl>
            {rows.map((row) => (
              <div key={row.label} {...applyStyles(styles.row)}>
                <dt {...applyStyles(typography.caption, styles.term)}>
                  <row.icon
                    aria-hidden="true"
                    className={applyStyles(styles.icon).className}
                    style={applyStyles(styles.icon).style}
                  />
                  {row.label}
                </dt>
                <dd {...applyStyles(styles.detail)}>
                  {row.value ? (
                    <span {...applyStyles(typography.body, styles.value)}>{row.value}</span>
                  ) : (
                    <Badge variant="neutral">{t("common.pending")}</Badge>
                  )}
                  {row.editStep ? (
                    <Button
                      aria-label={t("onboarding.review.edit", { label: row.label })}
                      onClick={() => void flow.goTo(row.editStep!, path)}
                      className={styles.edit}
                      disabled={flow.saving}
                      variant="ghost"
                    >
                      <PencilSimpleIcon aria-hidden="true" />
                      <span {...applyStyles(styles.editLabel)}>{t("common.edit")}</span>
                    </Button>
                  ) : null}
                </dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
      {!canFinish ? (
        <p {...applyStyles(typography.caption, styles.incomplete)}>
          {t("onboarding.review.incomplete")}
        </p>
      ) : null}
      <OnboardingActions
        disabled={!canFinish || flow.retryBlocked}
        loading={flow.saving}
        onPrimary={() => void flow.finish()}
        primaryLabel={primaryLabel}
      />
    </OnboardingShell>
  );
}

interface OnboardingReviewRow {
  readonly label: string;
  readonly value: string | null;
  readonly icon: Icon;
  readonly editStep?: OnboardingStepDto;
}

function reviewRows(
  flow: ReturnType<typeof useOnboardingFlow>,
  t: Translator,
): readonly OnboardingReviewRow[] {
  const selectedPath = flow.path ?? "player";
  const intention = {
    organization: t("onboarding.intention.organization.label"),
    invitation: t("onboarding.intention.invitation.label"),
    player: t("onboarding.intention.player.label"),
  }[selectedPath];
  const base: OnboardingReviewRow = {
    label: t("onboarding.review.startingAs"),
    value: intention,
    icon: SignpostIcon,
    editStep: "intention",
  };
  if (flow.path === "organization") {
    return [
      base,
      {
        label: t("onboarding.review.organization"),
        value: flow.draft.organizationName.trim() || null,
        icon: UsersThreeIcon,
        editStep: "organization",
      },
      ...(flow.draft.organizationAccountStep ? [accountReviewRow(flow, t)] : []),
    ];
  }
  if (flow.path === "invitation") {
    const preview = flow.draft.invitationPreview;
    return [
      base,
      {
        label: t("onboarding.review.organization"),
        value: preview?.organizationName ?? null,
        icon: UsersThreeIcon,
        editStep: "invitation",
      },
      {
        label: t("onboarding.review.competition"),
        value: preview?.competitionName ?? null,
        icon: TicketIcon,
        editStep: "invitation",
      },
      {
        label: t("onboarding.review.invitationRole"),
        value: preview ? invitationRoleLabel(preview.competitionRole, t) : null,
        icon: ShieldIcon,
      },
      {
        label: t("onboarding.review.invitationExpires"),
        value: preview ? formatInvitationExpiry(preview.expiresAt, t.locale) : null,
        icon: TicketIcon,
      },
      accountReviewRow(flow, t),
    ];
  }
  return [base, accountReviewRow(flow, t), clubReviewRow(flow, t)];
}

function invitationRoleLabel(role: "staff" | "captain" | "player", t: Translator): string {
  return {
    staff: t("onboarding.review.invitationRole.staff"),
    captain: t("onboarding.review.invitationRole.captain"),
    player: t("onboarding.review.invitationRole.player"),
  }[role];
}

function formatInvitationExpiry(value: string, locale: "es" | "en"): string {
  return getDateTimeFormat(locale === "es" ? "es-PE" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function accountReviewRow(
  flow: ReturnType<typeof useOnboardingFlow>,
  t: Translator,
): OnboardingReviewRow {
  const accountComplete = validCompleteAccount(flow.draft);
  return {
    label: t("onboarding.review.gameAccount"),
    value: accountComplete
      ? `${flow.draft.gameAccountIdentifier.trim()} · ${platformLabel(flow.draft.platform!)}`
      : t("onboarding.review.playerReady"),
    icon: UserIcon,
    editStep: "game-account",
  };
}

function clubReviewRow(
  flow: ReturnType<typeof useOnboardingFlow>,
  t: Translator,
): OnboardingReviewRow {
  const club = flow.draft.selectedExternalClub;
  return {
    label: t("onboarding.review.club"),
    value: club
      ? `${club.name} · ${eaPlatformLabel(club.platform)} · ID ${club.externalClubId}`
      : t("onboarding.review.noClub"),
    icon: ShieldIcon,
    editStep: "club",
  };
}
