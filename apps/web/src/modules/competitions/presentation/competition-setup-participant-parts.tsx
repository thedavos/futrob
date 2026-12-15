"use client";

import { useId } from "react";
import * as stylex from "@stylexjs/stylex";
import type { CompetitionEntryDto, CompetitionEntryStatusDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Badge,
  Button,
  EmptyState,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateIcon,
  EmptyStateTitle,
  typography,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { PlusIcon } from "@phosphor-icons/react";
import squadUrl from "@/assets/illustration-squad.webp";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { InviteTeamAction } from "./entry-invitations/use-competition-entry-invitations.tsx";

const ENTRY_STATUS_BADGES = {
  approved: "neutral",
  pending: "warning",
  rejected: "destructive",
} as const;

const styles = stylex.create({
  factLabel: {
    margin: 0,
    color: colors.mutedForeground,
  },
  club: {
    minWidth: 0,
    color: colors.mutedForeground,
    display: {
      default: "none",
      [media.md]: "block",
    },
  },
  entry: {
    display: "grid",
    alignItems: "center",
    gap: "0.75rem",
    minHeight: "3.5rem",
    paddingBlock: "0.75rem",
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: colors.borderSubtle,
    gridTemplateColumns: {
      default: "minmax(0, 1fr) auto",
      [media.md]: "minmax(0, 1.4fr) minmax(0, 1fr) auto auto",
    },
  },
  illustration: {
    width: "8rem",
    height: "8rem",
    objectFit: "contain",
  },
  inviteAction: {
    display: "grid",
    justifyItems: {
      default: "start",
      [media.sm]: "end",
    },
    gap: "0.25rem",
  },
  name: {
    minWidth: 0,
    fontWeight: 600,
  },
});

export function InviteTeamButton({ invite }: { readonly invite: InviteTeamAction }) {
  const { t } = useI18n();
  const reasonId = useId();
  return (
    <div {...applyStyles(styles.inviteAction)}>
      <Button
        aria-describedby={invite.disabledReason ? reasonId : undefined}
        disabled={invite.disabledReason !== null}
        onClick={invite.onOpen}
        type="button"
      >
        <PlusIcon aria-hidden="true" />
        {t("competitions.setup.participants.invite")}
      </Button>
      {invite.disabledReason ? (
        <p id={reasonId} {...applyStyles(typography.caption, styles.factLabel)}>
          {invite.disabledReason}
        </p>
      ) : null}
    </div>
  );
}

export function ParticipantsEmpty({ invite }: { readonly invite: InviteTeamAction | null }) {
  const { t } = useI18n();
  const titleId = useId();
  return (
    <EmptyState aria-labelledby={titleId}>
      <EmptyStateIcon>
        <img alt="" data-outline="none" src={squadUrl} {...applyStyles(styles.illustration)} />
      </EmptyStateIcon>
      <EmptyStateCopy>
        <EmptyStateTitle id={titleId}>
          {t("competitions.setup.participants.empty.title")}
        </EmptyStateTitle>
        <EmptyStateDescription>
          {t(
            invite
              ? "competitions.setup.participants.empty.withInvite"
              : "competitions.setup.participants.empty.registrationOnly",
          )}
        </EmptyStateDescription>
      </EmptyStateCopy>
      {invite ? (
        <EmptyStateActions>
          <InviteTeamButton invite={invite} />
        </EmptyStateActions>
      ) : null}
    </EmptyState>
  );
}

export function ParticipantRow({
  name,
  club,
  clubsPending,
  entry,
  disabled,
  removing = false,
  onRemove,
}: {
  readonly name: string;
  readonly club: string | undefined;
  readonly clubsPending: boolean;
  readonly entry: CompetitionEntryDto;
  readonly disabled: boolean;
  readonly removing?: boolean;
  readonly onRemove: (id: string) => Promise<void>;
}) {
  const { t } = useI18n();
  const clubLabel = club ?? (clubsPending ? "…" : "—");
  return (
    <div {...applyStyles(styles.entry)}>
      <span {...applyStyles(styles.name)}>{name}</span>
      <span {...applyStyles(typography.caption, styles.club)}>{clubLabel}</span>
      <EntryStatusBadge status={entry.status} />
      {entry.status === "approved" ? (
        <Button
          aria-busy={removing || undefined}
          disabled={disabled}
          onClick={() => void onRemove(entry.id)}
          variant="ghost"
        >
          {removing ? t("common.processing") : t("competitions.setup.participants.remove")}
        </Button>
      ) : (
        <span />
      )}
    </div>
  );
}

function EntryStatusBadge({ status }: { readonly status: CompetitionEntryStatusDto }) {
  const { t } = useI18n();
  return (
    <Badge data-entry-status={status} variant={ENTRY_STATUS_BADGES[status]}>
      {t(`competitions.setup.participants.status.${status}`)}
    </Badge>
  );
}
