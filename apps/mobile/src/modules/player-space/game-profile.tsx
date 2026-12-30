import { periodAverage } from "./profile-metrics";
import { assistCount } from "./match-day";
import { theme } from "@/theme/theme";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Button, Card, EmptyState, Text, Tabs, List, ListItem, Icon } from "@/ui";
import type { playerSpaceCopy } from "./player-space-copy";
import { ClubMark, Meter } from "@/ui/player-art";
import { RadarChart } from "@/modules/player-insights/radar-chart";
import { RatingEvolution } from "./rating-evolution";
import type { PlayerGameProfileDto } from "@futrob/api-contracts";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { StatGrid, type Stat } from "@/modules/player-insights/insight-parts";

export function GameProfile({
  profile,
  copy,
  clubId,
  club,
  compact,
}: {
  profile: PlayerGameProfileDto;
  copy: ReturnType<typeof playerSpaceCopy>;
  clubId: string;
  club?: { externalClubName: string; imageUrl: string | null };
  compact: "partial" | "free" | false;
}) {
  const { language } = useMobileCopy();
  const [section, setSection] = useState<"summary" | "evolution" | "attributes">("evolution");
  const number = new Intl.NumberFormat(copy.locale, { maximumFractionDigits: 2 });
  const { summary } = profile;
  const axes = ["attack", "pass", "defense", "impact", "discipline"];
  const attributes = [...profile.attributes].sort(
    (a, b) => axes.indexOf(a.category) - axes.indexOf(b.category),
  );
  const strongest = profile.attributes.reduce<(typeof profile.attributes)[number] | undefined>(
    (best, a) => (a.score !== null && a.score > (best?.score ?? -1) ? a : best),
    undefined,
  );
  const attack = profile.attributes.find((a) => a.category === "attack");
  const es = language === "es";
  const count = summary.matchesPlayed;
  const rating = periodAverage(summary, "rating");
  const perMatch = (average: number | null) =>
    average === null ? undefined : number.format(average) + (es ? " por partido" : " per match");
  const stats: Stat[] = [
    {
      icon: "competitions",
      label: es ? "Balance" : "Record",
      value: `${summary.wins}–${summary.draws}–${summary.losses}`,
      hint: Math.round((summary.wins / count) * 100) + (es ? " % de victorias" : "% wins"),
    },
    {
      icon: "star",
      label: es ? "Rating medio" : "Average rating",
      value: rating === null ? "—" : number.format(rating),
      hint:
        rating === null
          ? undefined
          : count +
            (es
              ? count === 1
                ? " aparición"
                : " apariciones"
              : count === 1
                ? " appearance"
                : " appearances"),
    },
    {
      icon: "matches",
      label: copy.statistics.goals,
      value: number.format(summary.totals.goals),
      hint: perMatch(periodAverage(summary, "goals")),
    },
    {
      icon: "assist",
      label: copy.statistics.assists,
      value: number.format(summary.totals.assists),
      hint: perMatch(periodAverage(summary, "assists")),
    },
  ];
  const attributesLabel = es ? "Ver atributos" : "View attributes";
  const showAttributes = () => setSection("attributes");
  const identity = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      {club ? (
        <ClubMark club={{ name: club.externalClubName, imageUrl: club.imageUrl }} size={26} />
      ) : null}
      <Text role="strong" numberOfLines={1} style={{ flexShrink: 1 }}>
        {profile.identity.displayName}
      </Text>
      <Text
        role="small"
        tabular
        accessibilityLabel={copy.statistics.mvp + ": " + summary.totals.mvpAwards}
        accessibilityHint={count + " " + copy.statistics.matches + " · EA"}
        style={{ marginLeft: "auto" }}
        color="muted-foreground"
      >
        {count === 1
          ? es
            ? "1 partido"
            : "1 match"
          : count + " " + copy.statistics.matches.toLowerCase()}{" "}
        · EA
      </Text>
    </View>
  );
  if (compact && section !== "attributes") {
    return (
      <>
        <Card flush style={{ gap: 12 }}>
          {compact === "partial" && attributes.length ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={attributesLabel}
              accessibilityHint={
                profile.identity.displayName + " · " + count + " " + copy.statistics.matches
              }
              style={({ pressed }) => ({
                minHeight: 44,
                justifyContent: "center",
                paddingHorizontal: 14,
                marginBottom: -6,
                paddingTop: 6,
                backgroundColor: pressed ? theme.colors.muted : "transparent",
              })}
              onPress={showAttributes}
            >
              {identity}
            </Pressable>
          ) : (
            <View style={{ paddingHorizontal: 14, paddingTop: 12 }}>{identity}</View>
          )}
          <View
            style={{
              borderTopWidth: 1,
              borderColor: theme.colors.border,
              paddingHorizontal: 14,
              paddingTop: 12,
              paddingBottom: compact === "free" ? theme.spacing[3] : 11,
            }}
          >
            <StatGrid stats={stats} compact />
          </View>
        </Card>
        <RatingEvolution profile={profile} clubId={clubId} compact />
        {compact === "free" ? (
          <Button
            variant="ghost"
            accent
            endIcon="chevron-right"
            style={{ alignSelf: "flex-start", marginTop: -12 }}
            label={attributesLabel}
            onPress={showAttributes}
          />
        ) : null}
      </>
    );
  }
  const attributesOpen = section === "attributes";
  return (
    <View
      style={{ gap: attributesOpen ? 12 : 16, marginVertical: attributesOpen && !compact ? -4 : 0 }}
    >
      {identity}
      <Tabs
        label={copy.statistics.title}
        value={section}
        onChange={setSection}
        items={[
          { id: "summary", label: copy.statistics.summary },
          { id: "evolution", label: language === "es" ? "Evolución" : "Evolution" },
          { id: "attributes", label: copy.statistics.attributes },
        ]}
      />
      {section === "evolution" ? (
        <RatingEvolution profile={profile} clubId={clubId} />
      ) : section === "summary" ? (
        <Card title={copy.statistics.summary}>
          <StatGrid stats={stats} />
        </Card>
      ) : profile.attributes.length > 0 ? (
        <>
          <Card title={copy.statistics.attributes} style={{ gap: 9, paddingBottom: 16.5 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <View style={{ width: "49%", maxWidth: 157, paddingTop: 2 }}>
                <RadarChart axes={attributes} />
              </View>
              <View
                accessibilityRole="list"
                accessibilityLabel={copy.statistics.attributes}
                style={{ flex: 1, gap: 8 }}
              >
                {attributes.map((a) => (
                  <View key={a.category} style={{ gap: 4 }}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                      }}
                    >
                      <Text role="small">{copy.statistics.categories[a.category]}</Text>
                      <Text role="strong" tabular>
                        {a.score ?? "—"}
                      </Text>
                    </View>
                    {a.score !== null ? <Meter value={a.score} /> : null}
                  </View>
                ))}
              </View>
            </View>
          </Card>
          {strongest ? (
            <List>
              {attack && attack.score !== null && strongest.category !== "attack" ? (
                <ListItem
                  leading={<Icon name="target" size={22} />}
                  tabular
                  size="two-line"
                  title={copy.statistics.categories.attack}
                  trailing={
                    <Text role="strong" tabular>
                      {attack.score}
                    </Text>
                  }
                  description={
                    copy.matches.goals(summary.totals.goals) +
                    " · " +
                    assistCount(summary.totals.assists, copy)
                  }
                />
              ) : null}
              <ListItem
                leading={
                  <Icon name={strongest.category === "discipline" ? "shield" : "star"} size={22} />
                }
                size="two-line"
                title={copy.statistics.categories[strongest.category]}
                description={language === "es" ? "Tu atributo más alto" : "Your highest attribute"}
                trailing={
                  <Text role="strong" tabular>
                    {strongest.score}
                  </Text>
                }
              />
            </List>
          ) : null}
        </>
      ) : (
        <EmptyState
          title={
            language === "es" ? "Sin atributos para este periodo" : "No attributes for this period"
          }
        />
      )}
    </View>
  );
}
