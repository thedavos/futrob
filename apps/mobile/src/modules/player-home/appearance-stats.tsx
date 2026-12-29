import type { ProviderPlayerMatchStatsDto } from "@futrob/sdk";
import type { MobileLanguage } from "@/modules/identity/mobile-copy";
import { View } from "react-native";
import { Text } from "@/ui";

export function AppearanceStats({
  appearance,
  language,
}: {
  appearance: Pick<ProviderPlayerMatchStatsDto, "rating" | "goals" | "assists">;
  language: MobileLanguage;
}) {
  const es = language === "es";
  return (
    <View style={{ flexDirection: "row", gap: 24 }}>
      {(
        [
          ["Rating", appearance.rating],
          [es ? "Goles" : "Goals", appearance.goals],
          [es ? "Asist." : "Assists", appearance.assists],
        ] as const
      ).map(([label, value]) => (
        <View key={label} style={{ gap: 1 }}>
          <Text role="tiny">{label}</Text>
          <Text role="score">{value?.toLocaleString(language) ?? "—"}</Text>
        </View>
      ))}
    </View>
  );
}
