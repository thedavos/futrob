import { Alert, Linking, Text } from "react-native";
import { theme } from "@/theme/theme";
import { useMobileCopy } from "./mobile-copy";

export function LegalLink({ document }: { document: "terms" | "privacy" }) {
  const { t } = useMobileCopy();
  return (
    <Text
      accessibilityRole="link"
      onPress={() => {
        void Linking.openURL("https://futrob.com/" + document).catch(() =>
          Alert.alert(t(document), t("genericError")),
        );
      }}
      style={{ color: theme.colors["muted-foreground"], textDecorationLine: "underline" }}
    >
      {t(document)}
    </Text>
  );
}
