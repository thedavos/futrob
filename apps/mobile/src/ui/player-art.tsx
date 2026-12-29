import cup from "../../assets/player/trophy-cup.png";
import pending from "../../assets/player/illustration-pending-fixtures.png";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { memo, useState } from "react";
import { Icon, type IconName } from "./icon";
import { Text } from "./text";
import { Image, StyleSheet, View } from "react-native";
import sync from "../../assets/player/illustration-game-data-sync.png";
import kickoff from "../../assets/player/kickoff-stadium.png";
import stadium from "../../assets/player/landing-stadium.jpg";
import match from "../../assets/player/background-match.png";
import shirt from "../../assets/player/illustration-my-stats.png";
import team from "../../assets/player/illustration-squad.png";
import registration from "../../assets/player/illustration-registration.png";
import invitation from "../../assets/player/illustration-invitations.png";
import permissions from "../../assets/player/illustration-permissions.png";
import calendar from "../../assets/player/illustration-empty-matches.png";
import trophy from "../../assets/player/trophy-league.png";
import { theme } from "@/theme/theme";

// Metro supplies numeric asset IDs. The web renderer supplies resolved URLs.
export function imageSource(source: string | number) {
  return Number.isInteger(source) ? Number(source) : { uri: String(source) };
}
const illustrations = {
  sync,
  shirt,
  team,
  registration,
  invitation,
  permissions,
  calendar,
  pending,
  trophy,
  cup,
};
export function Illustration({
  name,
  size = 104,
}: {
  name: keyof typeof illustrations;
  size?: number;
}) {
  return (
    <Image
      source={imageSource(illustrations[name])}
      resizeMode="contain"
      style={{ width: size, height: size, alignSelf: "center" }}
    />
  );
}
export const StadiumBackdrop = memo(function StadiumBackdrop() {
  return (
    <View
      pointerEvents="none"
      style={{ position: "absolute", top: 0, left: 0, right: 0, height: 390 }}
    >
      <Image
        source={imageSource(kickoff)}
        resizeMode="stretch"
        style={{ width: "100%", height: "100%", opacity: 0.58 }}
      />
      <PhotoShade vertical />
    </View>
  );
});
export function OnboardingArt({
  name,
  size = 128,
}: {
  name: keyof typeof illustrations;
  size?: number;
}) {
  return <Illustration name={name} size={size} />;
}
const horizontalShade = [
  [0, 0.902],
  [65, 0.26],
  [100, 0.533],
] as const;
const verticalShade = [
  [66, 0],
  [100, 1],
] as const;
const welcomeShade = [[0, 2 / 3], [33, 0], ...verticalShade] as const;
export const PhotoShade = memo(function PhotoShade({
  vertical = false,
  shadeTop = false,
}: {
  vertical?: boolean;
  shadeTop?: boolean;
}) {
  const stops = vertical ? (shadeTop ? welcomeShade : verticalShade) : horizontalShade;
  return (
    <Svg
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      width="100%"
      height="100%"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
    >
      <Defs>
        <LinearGradient
          id="shade"
          x1="0%"
          y1="0%"
          x2={vertical ? "0%" : "100%"}
          y2={vertical ? "100%" : "0%"}
        >
          {stops.map(([offset, opacity]) => (
            <Stop
              key={offset}
              offset={offset + "%"}
              stopColor={theme.colors.background}
              stopOpacity={opacity}
            />
          ))}
        </LinearGradient>
      </Defs>
      <Rect width={100} height={100} fill="url(#shade)" />
    </Svg>
  );
});
export function Scene({
  variant = "stadium",
  teams,
  gap = 12,
  children,
}: {
  variant?: "stadium" | "match";
  teams?: readonly [Team, Team];
  gap?: number;
  children: React.ReactNode;
}) {
  return (
    <View
      style={{
        borderWidth: 1,
        borderColor: theme.colors.border,
        borderRadius: theme.corner.xl,
        overflow: "hidden",
        backgroundColor: theme.colors.background,
      }}
    >
      <Image
        source={imageSource(variant === "stadium" ? stadium : match)}
        style={
          variant === "stadium"
            ? {
                // The stadium photo is 3:2. Anchor its focal point at 42% as in the web hero.
                position: "absolute",
                top: "42%",
                left: 0,
                width: "100%",
                height: undefined,
                minHeight: "100%",
                aspectRatio: 3 / 2,
                transform: [{ translateY: "-42%" }],
              }
            : [StyleSheet.absoluteFill, { width: "100%", height: "100%", opacity: 0.4 }]
        }
      />
      {teams?.map((side, i) => {
        const uri = side.imageUrl ?? side.externalClub?.imageUrl;
        return uri ? (
          <View
            key={i}
            pointerEvents="none"
            accessibilityElementsHidden
            style={{
              position: "absolute",
              mixBlendMode: "luminosity",
              opacity: 0.085,
              ...(i ? { right: -80, top: 0 } : { left: -80, bottom: 4 }),
            }}
          >
            <Image source={{ uri }} style={{ width: 256, height: 256 }} resizeMode="contain" />
          </View>
        ) : null;
      })}
      {variant === "stadium" ? <PhotoShade /> : null}
      <View style={{ gap, padding: 16 }}>{children}</View>
    </View>
  );
}

export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const parts = name.trim().split(/\s+/);
  const initials =
    parts.length > 1
      ? parts
          .map((part) => part[0])
          .join("")
          .slice(0, 2)
      : name.slice(0, 2);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: theme.colors.accent,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text
        role="label"
        color="primary"
        style={{ fontFamily: theme.fontFamily.bold, fontSize: Math.min(14, size * 0.4) }}
      >
        {initials.toUpperCase()}
      </Text>
    </View>
  );
}
export function Badge({
  children,
  plus = false,
  accent = false,
  tone,
  icon,
}: {
  children: string;
  plus?: boolean;
  accent?: boolean;
  tone?: "success" | "danger" | "warning" | "emphasis";
  icon?: IconName;
}) {
  const color = tone ?? (plus || accent ? "primary" : "foreground");
  const symbol = plus ? "bolt" : icon;
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        alignSelf: "flex-start",
        gap: 5,
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderRadius: 20,
        backgroundColor: tone
          ? theme.colors[tone] + (tone === "emphasis" ? "22" : "1a")
          : plus || accent
            ? theme.colors.accent
            : theme.colors.muted,
      }}
    >
      {symbol ? <Icon name={symbol} size={14} color={color} filled={symbol === "star"} /> : null}
      <Text role="tiny" style={{ lineHeight: 15, fontFamily: theme.fontFamily.bold }} color={color}>
        {children}
      </Text>
    </View>
  );
}
export function Meter({
  value,
  secondary = false,
  muted = false,
}: {
  value: number;
  muted?: boolean;
  secondary?: boolean;
}) {
  return (
    <View
      style={{
        backgroundColor: theme.colors.border,
        height: 7,
        borderRadius: 4,
        overflow: "hidden",
      }}
    >
      <View
        style={{
          width: `${Math.max(0, Math.min(100, value))}%`,
          height: "100%",
          borderRadius: 4,
          backgroundColor:
            theme.colors[muted ? "muted-foreground" : secondary ? "chart-2" : "primary"],
        }}
      />
    </View>
  );
}

export function ClubMark({ club, size = 30 }: { club: Team; size?: number }) {
  const uri = club.imageUrl ?? club.externalClub?.imageUrl;
  const [failed, setFailed] = useState<string>();
  return (
    <View accessible accessibilityLabel={club.name}>
      {uri && uri !== failed ? (
        <Image
          key={uri}
          source={{ uri }}
          onError={() => setFailed(uri)}
          style={{ width: size, height: size }}
          resizeMode="contain"
        />
      ) : (
        <Avatar name={club.name} size={size} />
      )}
    </View>
  );
}

type Team = {
  name: string;
  imageUrl?: string | null;
  externalClub?: { imageUrl?: string | null } | null;
};
export function MatchScore({
  home,
  away,
  size = 24,
}: {
  home: number;
  away: number;
  size?: 18 | 20 | 24 | 30;
}) {
  const style = { fontSize: size, lineHeight: size * 1.1, letterSpacing: -0.8 };
  return (
    <View
      accessible
      accessibilityLabel={home + " – " + away}
      style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
    >
      <Text role="score" style={style} color={home > away ? "primary" : "foreground"}>
        {home}
      </Text>
      <Text role="score" style={style} color="muted-foreground">
        –
      </Text>
      <Text role="score" style={style} color={away > home ? "primary" : "foreground"}>
        {away}
      </Text>
    </View>
  );
}
export function Scoreline({
  home,
  away,
  score,
  markSize = 54,
  subtitle,
}: {
  home: Team;
  away: Team;
  score: React.ReactElement;
  markSize?: number;
  subtitle?: string;
}) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <ScoreTeam team={home} size={markSize} />
      <View style={{ alignItems: "center", gap: theme.spacing[1], maxWidth: "36%" }}>
        {score}
        {subtitle ? (
          <Text role="small" color="muted-foreground" style={{ textAlign: "center" }}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <ScoreTeam team={away} size={markSize} />
    </View>
  );
}
function ScoreTeam({ team, size }: { team: Team; size: number }) {
  return (
    <View style={{ flex: 1, alignItems: "center", gap: 4 }}>
      <ClubMark club={team} size={size} />
      <Text role="smallStrong" numberOfLines={2} style={{ textAlign: "center" }}>
        {team.name}
      </Text>
    </View>
  );
}

export function MvpBadge() {
  return (
    <Badge tone="emphasis" icon="star">
      MVP
    </Badge>
  );
}
