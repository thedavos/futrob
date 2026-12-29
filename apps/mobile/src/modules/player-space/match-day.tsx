import { theme } from "@/theme/theme";
import { Pressable, View } from "react-native";
import type { PlayerRecentProviderMatchDto } from "@futrob/api-contracts";
import {
  appearanceScoringFeat,
  isDnfMatch,
  matchOutcome,
  playerMatchSide,
  providerMatchMode,
  type MatchDayGroup,
} from "@futrob/sdk";
import { Badge, Scene, MatchScore, MvpBadge, ClubMark } from "@/ui/player-art";
import { Icon, ListSection, Text } from "@/ui";
import type { PlayerSpaceCopy as Copy } from "./player-space-copy";
export function MatchDay({
  day,
  inlineDate,
  copy,
  showType,
  onOpen,
}: {
  day: MatchDayGroup;
  inlineDate: boolean;
  copy: Copy;
  showType: boolean;
  onOpen: (item: PlayerRecentProviderMatchDto) => void;
}) {
  const title =
    day.kind === "other"
      ? new Intl.DateTimeFormat(copy.locale, { day: "numeric", month: "long" }).format(
          day.occurredAt,
        )
      : copy.matches.days[day.kind];
  const cards = (
    <View style={{ gap: inlineDate ? theme.spacing[4] : theme.spacing[3] }}>
      {day.matches.map((item) => (
        <MatchRow
          key={item.match.id}
          item={item}
          date={inlineDate ? title : undefined}
          copy={copy}
          showType={showType}
          onOpen={() => onOpen(item)}
        />
      ))}
    </View>
  );
  return inlineDate ? cards : <ListSection title={title}>{cards}</ListSection>;
}

/** One match from the selected club's side: score first for that club, then the rival. */
function MatchRow({
  item,
  date,
  copy,
  showType,
  onOpen,
}: {
  item: PlayerRecentProviderMatchDto;
  date?: string;
  copy: Copy;
  showType: boolean;
  onOpen: () => void;
}) {
  const [club, rival] =
    playerMatchSide(item) === "away"
      ? [item.match.away, item.match.home]
      : [item.match.home, item.match.away];
  const outcome = matchOutcome(item);
  const mode = providerMatchMode(item);
  const feat = appearanceScoringFeat(item);
  const time = new Intl.DateTimeFormat(copy.locale, { hour: "2-digit", minute: "2-digit" }).format(
    new Date(item.match.occurredAt),
  );
  const details = [
    copy.matches.versus(club.name, rival.name),
    `${copy.matches.outcomes[outcome]} ${club.goals}–${rival.goals}`,
    showType && mode ? copy.matches.types[mode] : null,
    time,
    isDnfMatch(item) ? copy.matches.dnf : null,
    item.kind === "not_played"
      ? copy.matches.notPlayed
      : feat
        ? copy.matches.feats[feat]
        : item.appearance.goals
          ? copy.matches.goals(item.appearance.goals)
          : null,
  ].filter((part): part is string => part !== null);

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={details.join(" · ")} onPress={onOpen}>
      <Scene variant="match" gap={10} teams={[club, rival]}>
        <View
          style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}
        >
          <Text role="small" color="muted-foreground" style={{ flexShrink: 1 }}>
            {date ? date + ", " : ""}
            {time} · {mode ? copy.matches.types[mode] : "EA"}
          </Text>
          <OutcomeBadge outcome={outcome} copy={copy} />
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 26 }}>
          <ClubMark size={26} club={club} />
          <Text style={{ flex: 1 }} role="strong">
            {shortClubName(club.name)}
          </Text>
          <MatchScore home={club.goals} away={rival.goals} size={20} />
          <Text role="strong" style={{ flex: 1, textAlign: "right" }}>
            {shortClubName(rival.name)}
          </Text>
          <ClubMark size={26} club={rival} />
        </View>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            minHeight: 31,
            borderTopColor: theme.colors.border,
            borderTopWidth: 1,
            paddingTop: 12,
          }}
        >
          {item.kind === "played" ? (
            <>
              {item.appearance.isMvp ? <MvpBadge /> : null}
              <Text role="small" style={{ flexShrink: 1 }}>
                {item.appearance.rating?.toLocaleString(copy.locale) ?? "—"} ·{" "}
                {item.appearance.goals === null ? "—" : copy.matches.goals(item.appearance.goals)} ·{" "}
                {assistCount(item.appearance.assists, copy)}
              </Text>
            </>
          ) : (
            <Text role="small" color="muted-foreground">
              {copy.matches.notPlayed}
            </Text>
          )}
          <View style={{ marginLeft: "auto" }}>
            <Icon name="chevron-right" size={16} />
          </View>
        </View>
      </Scene>
    </Pressable>
  );
}

function shortClubName(name: string) {
  return name.replace(/\s+(?:FC|SC)$/i, "") || name;
}

export function OutcomeBadge({
  outcome,
  copy,
}: {
  outcome: ReturnType<typeof matchOutcome>;
  copy: Copy;
}) {
  if (outcome === "unknown") return <Badge>{copy.matches.outcomes.unknown}</Badge>;
  const tone = outcome === "win" ? "success" : outcome === "loss" ? "danger" : "warning";
  return (
    <Badge tone={tone} icon={outcome}>
      {copy.matches.outcomes[outcome]}
    </Badge>
  );
}
export function assistCount(count: number | null, copy: Copy) {
  const es = copy.locale.startsWith("es");
  return (
    (count ?? "—") +
    " " +
    (count === 1 ? (es ? "asistencia" : "assist") : copy.match.stats.assists.toLowerCase())
  );
}
