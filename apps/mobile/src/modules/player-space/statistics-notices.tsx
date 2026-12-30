import { Pressable, View } from "react-native";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { playerInsightsCopy } from "@/modules/player-insights/player-insights-copy";
import { Card, Icon, Text, type IconName } from "@/ui";
import { ClubMark } from "@/ui/player-art";
import { playerSpaceCopy } from "./player-space-copy";

function Notice({
  icon,
  tone,
  title,
  description,
  children,
}: {
  icon: IconName;
  tone: "primary" | "warning";
  title: string;
  description?: string;
  children?: React.ReactNode;
}) {
  return (
    <Card style={{ gap: 12, paddingVertical: 16 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Icon name={icon} color={tone} size={22} />
        <Text role="strong" style={{ flex: 1 }}>
          {title}
        </Text>
      </View>
      {description ? (
        <Text role="small" color="muted-foreground">
          {description}
        </Text>
      ) : null}
      {children}
    </Card>
  );
}

export function PlanEndedNotice() {
  const es = useMobileCopy().language === "es";
  return (
    <Notice
      icon="info"
      tone="primary"
      title={es ? "Tu plan actual es Free" : "You’re now on Free"}
      description={
        es
          ? "Tu acceso a Player Plus finalizó. Conservas tus partidos, tu evolución y tus atributos."
          : "Your Player Plus access ended. Your matches, trends and attributes are still available."
      }
    />
  );
}

export function PartialCoverageNotice({
  missingLineup,
  retrying,
  onRetry,
}: {
  missingLineup: boolean;
  retrying: boolean;
  onRetry: () => void;
}) {
  const { language } = useMobileCopy();
  const es = language === "es";
  return (
    <Notice
      icon="warning"
      tone="warning"
      title={
        missingLineup
          ? es
            ? "Faltan alineaciones de EA"
            : "Missing EA lineups"
          : playerInsightsCopy(language).form.partial
      }
      description={
        missingLineup
          ? es
            ? "El resumen solo incluye las actuaciones disponibles. Algunas rachas podrían estar incompletas."
            : "The summary includes only available appearances. Some streaks may be incomplete."
          : undefined
      }
    >
      <Pressable
        accessibilityRole="button"
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          minHeight: 44,
          marginVertical: -12,
          alignSelf: "flex-start",
        }}
        disabled={retrying}
        onPress={onRetry}
      >
        <Text role="link" color="primary">
          {playerSpaceCopy(language).retry}
        </Text>
        <Icon name="chevron-right" color="primary" />
      </Pressable>
    </Notice>
  );
}

/** Way back inside the standalone Player Plus analyses, with the club they belong to. */
export function AnalysisBackBar({
  label,
  accessibilityLabel,
  onPress,
  club,
}: {
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
  club: { externalClubName: string; imageUrl: string | null } | null | undefined;
}) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
        style={{
          flexDirection: "row",
          gap: 16,
          alignItems: "center",
          minHeight: 44,
          paddingTop: 4,
        }}
      >
        <Icon name="back" size={23} color="foreground" />
        <Text role="title">{label}</Text>
      </Pressable>
      {club ? (
        <View style={{ paddingTop: 6 }}>
          <ClubMark club={{ name: club.externalClubName, imageUrl: club.imageUrl }} size={30} />
        </View>
      ) : null}
    </View>
  );
}
