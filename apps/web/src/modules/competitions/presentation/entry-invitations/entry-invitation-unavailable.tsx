"use client";

import { useId, type ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  EmptyState,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateIcon,
  EmptyStateTitle,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import accessUrl from "@/assets/illustration-permissions.webp";
import closedUrl from "@/assets/illustration-registration.webp";
import answeredUrl from "@/assets/illustration-invitations.webp";

/** Why an invitation can no longer be used; each has its own illustration and next step. */
export type EntryInvitationUnavailableReason =
  | "invalid"
  | "expired"
  | "forbidden"
  | "closed"
  | "answered";

const PRESENTATION = {
  invalid: {
    illustration: accessUrl,
    title: "competitions.entryInvitation.unavailable.invalid.title",
    description: "competitions.entryInvitation.unavailable.invalid.description",
  },
  expired: {
    illustration: accessUrl,
    title: "competitions.entryInvitation.unavailable.expired.title",
    description: "competitions.entryInvitation.unavailable.expired.description",
  },
  forbidden: {
    illustration: accessUrl,
    title: "competitions.entryInvitation.unavailable.forbidden.title",
    description: "competitions.entryInvitation.unavailable.forbidden.description",
  },
  closed: {
    illustration: closedUrl,
    title: "competitions.entryInvitation.unavailable.closed.title",
    description: "competitions.entryInvitation.unavailable.closed.description",
  },
  answered: {
    illustration: answeredUrl,
    title: "competitions.entryInvitation.unavailable.answered.title",
    description: "competitions.entryInvitation.unavailable.answered.description",
  },
} as const satisfies Record<
  EntryInvitationUnavailableReason,
  {
    illustration: string;
    title: ParameterlessMessageKey;
    description: ParameterlessMessageKey;
  }
>;

const REASON_BY_CODE = new Map<string, EntryInvitationUnavailableReason>([
  ["competitions.entry_invitation_not_found", "invalid"],
  ["competitions.entry_invitation_revoked", "invalid"],
  ["competitions.entry_invitation_expired", "expired"],
  ["competitions.entry_invitation_forbidden", "forbidden"],
  ["competitions.not_editable", "closed"],
  ["competitions.entry_invitation_already_decided", "answered"],
]);

/** The reason behind a failed invitation request, or `null` when it may succeed on retry. */
export function entryInvitationUnavailableReason(
  code: string | null,
): EntryInvitationUnavailableReason | null {
  return code === null ? null : (REASON_BY_CODE.get(code) ?? null);
}

const styles = stylex.create({
  illustration: {
    width: "8rem",
    height: "8rem",
    objectFit: "contain",
  },
});

/** An invitation that can no longer be used, with a way out of the page. */
export function EntryInvitationUnavailable({
  reason,
  action,
}: {
  readonly reason: EntryInvitationUnavailableReason;
  readonly action: ReactNode;
}) {
  const titleId = useId();
  const { t } = useI18n();
  const copy = PRESENTATION[reason];
  return (
    <EmptyState aria-labelledby={titleId}>
      <EmptyStateIcon>
        <img
          alt=""
          data-outline="none"
          src={copy.illustration}
          {...applyStyles(styles.illustration)}
        />
      </EmptyStateIcon>
      <EmptyStateCopy>
        <EmptyStateTitle id={titleId}>{t(copy.title)}</EmptyStateTitle>
        <EmptyStateDescription>{t(copy.description)}</EmptyStateDescription>
      </EmptyStateCopy>
      <EmptyStateActions>{action}</EmptyStateActions>
    </EmptyState>
  );
}
