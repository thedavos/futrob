"use client";

import type { ReactNode } from "react";
import type {
  CompetitionTeamManagementDetailResponse,
  ExternalClubDto,
  RosterMembershipRoleDto,
} from "@futrob/api-contracts";
import { applyStyles, Button } from "@futrob/ui";
import {
  LockSimpleIcon,
  LockSimpleOpenIcon,
  UserPlusIcon,
  EnvelopeSimpleIcon,
} from "@phosphor-icons/react";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { SupportError } from "@/shared/presentation/support-error-alert.tsx";
import { ConfirmAction } from "../competition-team-actions.tsx";
import { MyTeamRoster } from "./my-team-roster.tsx";
import type { CaptainLinks } from "./captain-links.tsx";
import { CaptainPageFrame } from "./captain-page-frame.tsx";
import { styles } from "./captain-page.styles.ts";
import { isRosterWritable, type CaptainTeamAccess } from "./captain-team-access.ts";
import type { CaptainCapabilities } from "./use-captain-team.ts";

export type CaptainRosterPageViewProps = {
  readonly page?: "captain.roster" | "competitionPlayer.team";
  readonly access: CaptainTeamAccess;
  readonly membershipId?: string;
  readonly competitionName?: string;
  /** The competition types its results in, so the team needs no EA club. */
  readonly manualResults?: boolean;
  readonly capabilities: CaptainCapabilities;
  readonly detail: CompetitionTeamManagementDetailResponse | null;
  readonly error: SupportError | null;
  readonly busy?: boolean;
  readonly links: CaptainLinks;
  readonly onRetry: () => void;
  readonly onRetryDetail: () => void;
  readonly onChangeRole: (membershipId: string, role: RosterMembershipRoleDto) => Promise<void>;
  readonly onSetRosterOpen: (open: boolean) => Promise<void>;
  readonly onSearchClubs: (
    query: string,
    options?: { readonly signal?: AbortSignal },
  ) => Promise<readonly ExternalClubDto[]>;
  readonly onConnectClub: (club: ExternalClubDto) => Promise<void>;
  /** Read-only sections below the roster, such as the Team's sanctions. */
  readonly footer?: ReactNode;
};

export function CaptainRosterPageView(props: CaptainRosterPageViewProps) {
  const { t } = useI18n();
  const { capabilities, detail } = props;
  const myTeam = props.page === "competitionPlayer.team";
  const writable = !!detail && isRosterWritable(detail.entry.status);
  const closed = detail?.roster.state === "closed";
  const viewInvites = closed || (detail && detail.roster.memberCount >= detail.roster.maxSize);
  const InviteIcon = viewInvites ? EnvelopeSimpleIcon : UserPlusIcon;
  const Lock = closed ? LockSimpleOpenIcon : LockSimpleIcon;
  const label = t(closed ? "captain.roster.open" : "captain.roster.close");
  const toggle =
    detail && capabilities.manageRoster ? (
      <ConfirmAction
        dense
        confirmLabel={label}
        description={t(
          closed ? "captain.roster.openDescription" : "captain.roster.closeDescription",
        )}
        disabled={props.busy || !writable}
        onConfirm={() => props.onSetRosterOpen(closed)}
        triggerLabel={label}
        triggerIcon={<Lock aria-hidden="true" />}
        variant={myTeam ? "link" : "outline"}
        confirmVariant="default"
      />
    ) : null;
  const invite =
    writable && capabilities.manageInvitations ? (
      <Button
        dense
        render={props.links.invitations}
        role="link"
        variant={viewInvites ? "outline" : "default"}
      >
        <InviteIcon aria-hidden="true" />
        {t(viewInvites ? "captain.team.invitations" : "captain.roster.invite")}
      </Button>
    ) : null;
  return (
    <CaptainPageFrame
      competitionName={props.competitionName}
      access={props.access}
      actions={
        myTeam ? (
          invite
        ) : toggle && invite ? (
          <div {...applyStyles(styles.rosterActions)}>
            {toggle}
            {invite}
          </div>
        ) : (
          (toggle ?? invite)
        )
      }
      detail={detail}
      error={props.error}
      forbiddenKey={myTeam ? "captain.forbidden.team" : "captain.forbidden.roster"}
      links={props.links}
      onRetry={props.onRetry}
      onRetryDetail={props.onRetryDetail}
      page={props.page ?? "captain.roster"}
    >
      {(loaded) => (
        <MyTeamRoster
          toggle={myTeam ? toggle : null}
          key={loaded.entry.id}
          {...props}
          detail={loaded}
          writable={writable}
        />
      )}
    </CaptainPageFrame>
  );
}

export type LoadedRosterProps = CaptainRosterPageViewProps & {
  readonly detail: CompetitionTeamManagementDetailResponse;
  readonly writable: boolean;
};
