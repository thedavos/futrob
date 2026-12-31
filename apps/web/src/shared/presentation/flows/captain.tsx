import { useMyCompetitionApplicationQuery } from "@/modules/competitions/presentation/competition-queries.ts";
import { configureCompetitionsStory } from "@/modules/competitions/presentation/competitions-story-client.ts";
import { exploreCompetitionFixture } from "@/modules/competitions/presentation/explore/explore-competitions.fixtures.ts";
import { useState } from "react";
import { CompetitionTeamsView } from "@/modules/teams/presentation/competition-teams-view.tsx";
import { teamSummaryFixture } from "@/modules/teams/presentation/competition-teams-view.fixtures.ts";
import type { CaptainRosterPageViewProps } from "@/modules/teams/presentation/captain/captain-roster-page-view.tsx";
import type { CaptainInvitationsPageViewProps } from "@/modules/teams/presentation/captain/captain-invitations-page-view.tsx";
import { STORY_EXTERNAL_CLUBS } from "@/modules/identity/presentation/onboarding/onboarding-story-router.tsx";
import { captainLinks } from "@/modules/teams/presentation/captain/captain-links.tsx";
import { captainStoryAccess } from "@/modules/teams/presentation/captain/captain-story-frame.tsx";
import { CaptainRosterPageView } from "@/modules/teams/presentation/captain/captain-roster-page-view.tsx";
import { CaptainInvitationsPageView } from "@/modules/teams/presentation/captain/captain-invitations-page-view.tsx";
import { rosterInvitationLink } from "@/modules/teams/presentation/roster-invitation-link.ts";
import { useFlow } from "./session.tsx";

function useTeam(path: string) {
  const { league, update, profile } = useFlow();
  const { detail, denied } = league;
  const personal = path.startsWith("/player/");
  const role = detail.members[0]?.membership.role;
  const captain = !denied && profile !== "Player" && role === "captain";
  const manage = captain || (!denied && profile !== "Player" && role === "vice_captain");
  const shared = {
    access: denied ? captainStoryAccess.forbidden : captainStoryAccess.ready,
    capabilities: {
      manageRoster: manage,
      manageRoles: captain,
      manageInvitations: manage,
      manageExternalClub: manage,
    },
    detail: denied ? null : detail,
    competitionName: league.name,
    error: null,
    links: captainLinks(personal ? null : "org-story", detail.entry.competitionId),
    onRetry: () => undefined,
    onRetryDetail: () => undefined,
  };
  const invitations: CaptainInvitationsPageViewProps = {
    ...shared,
    created: league.invitation,
    onReset: () => update({ invitation: null }),
    onCreateInvitation: async (input) =>
      update({
        invitation: {
          url: rosterInvitationLink("story-token"),
          recipient: input.inviteeIdentifier,
          group: input.redeemPolicy === "multi",
        },
      }),
  };
  const roster: CaptainRosterPageViewProps = {
    ...shared,
    page: path.endsWith("/team") ? "competitionPlayer.team" : "captain.roster",
    membershipId: profile === "Player" ? "member-2" : "member-1",
    onChangeRole: async (id, next) => {
      const members = detail.members.map((row) => {
        const member = row.membership;
        if (member.id === id) return { ...row, membership: { ...member, role: next } };
        if (next === "captain" && member.role === "captain")
          return { ...row, membership: { ...member, role: "player" as const } };
        return row;
      });
      update({ detail: { ...detail, members } });
    },
    onSetRosterOpen: async (open) =>
      update({
        detail: { ...detail, roster: { ...detail.roster, state: open ? "open" : "closed" } },
      }),
    onSearchClubs: async (query) =>
      STORY_EXTERNAL_CLUBS.filter((club) => club.name.toLowerCase().includes(query.toLowerCase())),
    onConnectClub: async (club) =>
      update({
        detail: {
          ...detail,
          externalClub: { ...club, externalClubName: club.name, teamId: detail.team.id },
        },
      }),
  };
  return { roster, invitations };
}
export function Captain({ path }: { path: string }) {
  const { roster, invitations } = useTeam(path);
  return path.endsWith("/invitations") || path === "/captain/invite" ? (
    <CaptainInvitationsPageView {...invitations} />
  ) : (
    <CaptainRosterPageView {...roster} />
  );
}
export function Teams() {
  const {
    league: { detail: current, invitation },
    profile,
    update,
  } = useFlow();
  const { roster, invitations } = useTeam("");
  const { competition } = exploreCompetitionFixture();
  const query = useMyCompetitionApplicationQuery(competition.id, profile === "Player");
  const application = profile === "Player" ? query.data?.application : null;
  const detail = application
    ? {
        ...current,
        team: { ...current.team, name: application.teamName },
        entry: { ...current.entry, status: application.status },
      }
    : current;
  const [id, onSelectTeam] = useState<string | null>(application ? detail.team.id : null);
  return (
    <CompetitionTeamsView
      {...roster}
      capabilities={{ ...roster.capabilities, manageEntries: true, unavailable: false }}
      items={[teamSummaryFixture(detail)]}
      selectedTeamId={id}
      detail={id ? detail : null}
      onSelectTeam={onSelectTeam}
      onCreateInvitation={invitations.onCreateInvitation}
      invitationUrl={invitation?.url}
      onDecideEntry={async (decision) => {
        if (application) {
          configureCompetitionsStory({
            application: {
              application: {
                ...application,
                status: decision === "approve" ? "approved" : "rejected",
              },
            },
          });
          await query.refetch();
        }
        update({
          detail: {
            ...detail,
            entry: { ...detail.entry, status: decision === "approve" ? "approved" : "rejected" },
          },
        });
      }}
    />
  );
}
