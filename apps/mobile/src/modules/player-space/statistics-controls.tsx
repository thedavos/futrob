import { Pressable, View } from "react-native";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import {
  INSIGHTS_PERIOD_IDS,
  type InsightsPeriodId,
} from "@/modules/player-insights/insights-period";
import { playerInsightsCopy } from "@/modules/player-insights/player-insights-copy";
import { Icon, Card, Dialog, Skeleton, Tabs, Text } from "@/ui";
import { ClubMark } from "@/ui/player-art";
import { usePersonalClub } from "./player-space-data";

export function PeriodPicker({
  value,
  onChange,
  onClose,
}: {
  value: InsightsPeriodId;
  onChange: (id: InsightsPeriodId) => void;
  onClose: () => void;
}) {
  const { language } = useMobileCopy();
  const { period } = playerInsightsCopy(language);
  return (
    <Dialog
      title={period.label}
      open
      onClose={onClose}
      closeLabel={language === "es" ? "Cerrar" : "Close"}
    >
      <Tabs
        variant="pills"
        label={period.label}
        value={value}
        onChange={(id) => {
          onChange(id);
          onClose();
        }}
        items={INSIGHTS_PERIOD_IDS.map((id) => ({ id, label: period.ids[id] }))}
      />
    </Dialog>
  );
}

export function StatisticsLoading({ label }: { label: string }) {
  const { language } = useMobileCopy();
  const es = language === "es";
  const { club, profile } = usePersonalClub();
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} style={{ gap: 16 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {club ? (
          <ClubMark club={{ name: club.externalClubName, imageUrl: club.imageUrl }} size={26} />
        ) : null}
        <Text role="strong">
          {profile.data?.gameAccounts.length ? profile.data.gameAccounts[0]?.identifier : null}
        </Text>
        <Text role="small" color="muted-foreground">
          {es ? "Actualizando…" : "Updating…"}
        </Text>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {(es
          ? ["Balance", "Rating medio", "Goles", "Asistencias"]
          : ["Record", "Average rating", "Goals", "Assists"]
        ).map((title) => (
          <Card key={title} style={{ flexGrow: 1, flexBasis: "46%" }}>
            <Text role="small" color="muted-foreground">
              {title}
            </Text>
            <Skeleton width="55%" height={26} />
            <Skeleton width="80%" height={12} />
          </Card>
        ))}
      </View>
      <Card>
        <RatingHeading />
        <Skeleton height={144} />
      </Card>
    </View>
  );
}

export function RatingHeading({
  average,
  compact = true,
}: {
  average?: string | undefined;
  compact?: boolean;
}) {
  const { language } = useMobileCopy();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        flexWrap: "wrap",
        top: -1,
      }}
    >
      <Text
        role="title"
        accessibilityRole="header"
        accessibilityHint={compact ? undefined : average}
      >
        {language === "es" ? "Rating por partido" : "Rating by match"}
      </Text>
      {compact && average ? (
        <Text role="small" tabular color="muted-foreground">
          {average}
        </Text>
      ) : null}
    </View>
  );
}

export function AnalysisHeading({
  title,
  matches,
  teammate,
  insufficient,
}: {
  title: string;
  matches: string | undefined;
  teammate: boolean;
  insufficient: boolean;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        marginBottom: teammate ? -10 : 0,
        marginTop: insufficient ? -1 : 0,
      }}
    >
      <Text
        role={insufficient ? "title" : "page"}
        style={insufficient ? undefined : { top: -0.5 }}
        accessibilityRole="header"
      >
        {title}
      </Text>
      {matches && !teammate && !insufficient ? (
        <Text role="small" color="muted-foreground">
          {matches}
        </Text>
      ) : null}
    </View>
  );
}

export function StatisticsHeading({
  title,
  standalone,
  label,
  periodLabel,
  onPress,
}: {
  title: string;
  standalone: boolean;
  label: string;
  periodLabel: string | undefined;
  onPress: () => void;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        marginTop: standalone ? -8 : 1,
        minHeight: 44,
        marginBottom: !standalone && periodLabel ? -5 : -11,
      }}
    >
      {standalone ? (
        <Text role="strong" tabular style={{ flexShrink: 1 }}>
          {title}
        </Text>
      ) : (
        <Text role="page" style={{ flex: 1, paddingTop: 3 }} accessibilityRole="header">
          {title}
        </Text>
      )}
      {periodLabel ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityValue={{ text: periodLabel }}
          style={{
            flexDirection: "row",
            gap: 8,
            alignItems: "center",
            minHeight: 44,
            maxWidth: "46%",
          }}
          onPress={onPress}
        >
          <Icon name="fixture" size={17} />
          <Text
            role="small"
            color={standalone ? "muted-foreground" : "foreground"}
            tabular
            style={{ flexShrink: 1 }}
          >
            {periodLabel}
          </Text>
          <Icon name="chevron-down" size={16} />
        </Pressable>
      ) : null}
    </View>
  );
}
