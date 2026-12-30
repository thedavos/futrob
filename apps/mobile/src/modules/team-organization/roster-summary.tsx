import { View } from "react-native";
import type { CompetitionTeamManagementDetailResponse } from "@futrob/api-contracts";
import { usePlayerProfile } from "@/modules/player-space/player-space-data";
import { ClubMark } from "@/ui/player-art";
import { Card, Text } from "@/ui";
import { theme } from "@/theme/theme";
import type { TeamOrganizationCopy } from "./team-organization-copy";
export function TeamTitle({ detail }: { detail: CompetitionTeamManagementDetailResponse }) {
  const profile = usePlayerProfile();
  const club = profile.data?.externalClubs.find(
    (item) => item.externalClubId === detail.externalClub?.externalClubId,
  );
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 }}>
      <ClubMark club={{ name: detail.team.name, imageUrl: club?.imageUrl }} size={42} />
      <Text role="heading" style={{ flex: 1 }}>
        {detail.team.name}
      </Text>
    </View>
  );
}

export function RosterStatus({
  detail,
  copy,
  readOnly,
}: {
  detail: CompetitionTeamManagementDetailResponse;
  copy: TeamOrganizationCopy;
  readOnly: boolean;
}) {
  const closed = detail.roster.state === "closed";
  return (
    <Card>
      <View style={{ gap: theme.spacing[1] }}>
        {readOnly ? (
          <Text role="label">
            {copy.team.members(detail.roster.memberCount, detail.roster.maxSize)}
          </Text>
        ) : null}
        <Text role="label">{closed ? copy.team.rosterClosed : copy.team.rosterOpen}</Text>
        <Text role="caption" color="muted-foreground">
          {copy.team.entry[detail.entry.status]}
        </Text>
      </View>
    </Card>
  );
}
