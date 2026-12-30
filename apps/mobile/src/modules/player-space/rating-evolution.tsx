import { RatingHeading } from "./statistics-controls";
import { periodAverage } from "./profile-metrics";
import { calendarDayKind } from "@futrob/sdk";
import { ClubMark, MatchScore, MvpBadge } from "@/ui/player-art";
import { matchRoute } from "./match-route";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import type { PlayerGameProfileDto } from "@futrob/api-contracts";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { nativeRoute } from "@/modules/identity/native-route";
import { theme } from "@/theme/theme";
import { Button, Card, Text } from "@/ui";
import { useRecentMatches } from "./player-space-data";

export function RatingEvolution({
  profile,
  clubId,
  compact = false,
  header,
}: {
  profile: PlayerGameProfileDto;
  clubId: string;
  compact?: boolean;
  header?: React.ReactNode;
}) {
  const { language } = useMobileCopy();
  const es = language === "es";
  const router = useRouter();
  const [date, setDate] = useState<string>();
  const recent = useRecentMatches(compact && !date ? undefined : clubId);

  const barScale = compact ? 7.4 : 10.4;
  const points = profile.evolution;
  const [page, setPage] = useState(0);
  const lastPage = Math.max(0, Math.ceil(points.length / 10) - 1);
  const end = points.length - Math.min(page, lastPage) * 10;
  const visible = points.slice(Math.max(0, end - 10), end);
  const mean = periodAverage(profile.summary, "rating");
  const current = points.find((p) => p.occurredAt === date) ?? visible.at(-1);
  const number = new Intl.NumberFormat(language, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const averageLabel =
    mean === null ? undefined : (es ? "Media " : "Average ") + number.format(mean);
  const day = new Intl.DateTimeFormat(language, { day: "numeric", month: "short" });
  const matching =
    recent.data?.status === "ready"
      ? recent.data.matches.filter(
          (x) => x.kind === "played" && x.match.occurredAt === current?.occurredAt,
        )
      : [];
  const item = matching.length === 1 ? matching[0] : undefined;
  const letters = es
    ? { win: "V", draw: "E", loss: "D", unknown: "—" }
    : { win: "W", draw: "D", loss: "L", unknown: "—" };
  return (
    <Card style={header ? { marginTop: -1 } : { gap: 0 }}>
      {header ?? <RatingHeading average={averageLabel} compact={compact} />}
      {current ? (
        <>
          <View
            style={{
              flexDirection: "row",
              alignItems: "flex-end",
              height: barScale * 10 + 43,
              top: header ? 1 : 0,
              gap: 3,
            }}
          >
            {mean !== null ? (
              <View
                style={{
                  position: "absolute",
                  bottom: 21 + mean * barScale,
                  zIndex: 1,
                  pointerEvents: "none",
                  left: 0,
                  right: 0,
                  borderTopWidth: 1,
                  borderColor: theme.colors.foreground + "a0",
                  borderStyle: "dashed",
                }}
              />
            ) : null}
            {visible.map((point, index) => {
              const selected = current === point;
              const rating = point.rating === null ? "—" : number.format(point.rating);
              return (
                <Pressable
                  key={point.occurredAt + index}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={
                    day.format(new Date(point.occurredAt)) + " · Rating " + rating
                  }
                  onPress={() => setDate(point.occurredAt)}
                  style={{ flex: 1, maxWidth: 52, minHeight: 44, alignItems: "center", gap: 4 }}
                >
                  <Text
                    role="tiny"
                    tabular
                    style={selected ? { fontFamily: theme.fontFamily.bold } : undefined}
                    color={selected ? "primary" : "foreground"}
                  >
                    {rating}
                  </Text>
                  <View
                    style={{
                      height: Math.max(1, (point.rating ?? 0) * barScale),
                      width: "100%",
                      maxWidth: 20,
                      borderTopLeftRadius: 4,
                      borderTopRightRadius: 4,
                      backgroundColor: theme.colors[selected ? "primary" : "muted-foreground"],
                    }}
                  />
                  <Text role="tiny" color="muted-foreground">
                    {letters[point.outcome]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {compact && !date ? null : (
            <View style={{ gap: 13, marginTop: 12 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text role="small" color="muted-foreground">
                  {day.format(new Date(visible[0]!.occurredAt))}
                </Text>
                <Text role="small" color="muted-foreground">
                  {day.format(new Date(visible.at(-1)!.occurredAt))}
                </Text>
              </View>
              {points.length > 10 ? (
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <Button
                    variant="ghost"
                    label={es ? "Anteriores" : "Older"}
                    disabled={end <= 10}
                    onPress={() => {
                      setPage(page + 1);
                      setDate(undefined);
                    }}
                  />
                  <Button
                    variant="ghost"
                    label={es ? "Siguientes" : "Newer"}
                    disabled={!page}
                    onPress={() => {
                      setPage(page - 1);
                      setDate(undefined);
                    }}
                  />
                </View>
              ) : null}
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  flexWrap: "wrap",
                  borderTopColor: theme.colors.border,
                  borderTopWidth: 1,
                  paddingTop: 12,
                }}
              >
                {item?.kind === "played" && item.appearance.isMvp ? <MvpBadge /> : null}
                <Text role="strong">
                  {calendarDayKind(new Date(current.occurredAt), new Date()) === "today"
                    ? es
                      ? "Hoy"
                      : "Today"
                    : day.format(new Date(current.occurredAt))}{" "}
                  · {current.rating === null ? "—" : number.format(current.rating)}
                </Text>
                {item ? (
                  <View
                    style={{
                      marginLeft: "auto",
                      flexDirection: "row",
                      gap: 8,
                      alignItems: "center",
                    }}
                  >
                    <ClubMark club={item.match.home} size={26} />
                    <MatchScore
                      home={item.match.home.goals}
                      away={item.match.away.goals}
                      size={20}
                    />
                    <ClubMark club={item.match.away} size={26} />
                  </View>
                ) : null}
              </View>
              <Button
                variant="outline"
                label={
                  item
                    ? es
                      ? "Ver mi partido"
                      : "View my match"
                    : es
                      ? "Mis partidos"
                      : "My matches"
                }
                onPress={() =>
                  router.push(item ? matchRoute(item) : nativeRoute("/player/matches"))
                }
              />
            </View>
          )}
        </>
      ) : (
        <Text color="muted-foreground">
          {es ? "Sin ratings para este periodo" : "No ratings for this period"}
        </Text>
      )}
    </Card>
  );
}
