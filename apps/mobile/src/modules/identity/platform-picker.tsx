import { useState } from "react";
import { Pressable, View } from "react-native";
import { gamePlatformSchema, type GamePlatformDto } from "@futrob/api-contracts";
import { playerSpaceCopy } from "@/modules/player-space/player-space-copy";
import { theme } from "@/theme/theme";
import { Icon, Dialog, List, ListItem, Text } from "@/ui";
import type { MobileLanguage } from "./mobile-copy";
export function PlatformPicker({
  language,
  platform,
  onSelect,
  label,
}: {
  language: MobileLanguage;
  platform?: GamePlatformDto;
  onSelect: (platform: GamePlatformDto) => void;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const copy = playerSpaceCopy(language);
  return (
    <View style={{ gap: 4 }}>
      <Text role="smallStrong" style={{ letterSpacing: 0.25 }}>
        {label}
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => setOpen(true)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          minHeight: theme.controlHeight,
          borderRadius: theme.corner.md,
          borderWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.sidebar,
          paddingHorizontal: 14,
        }}
      >
        <Icon name="gamepad" size={20} />
        <Text style={{ flex: 1, fontFamily: theme.fontFamily.medium, fontSize: 15 }}>
          {platform
            ? copy.platforms[platform]
            : language === "es"
              ? "Elige tu plataforma"
              : "Select your platform"}
        </Text>
        <Icon name="chevron-down" />
      </Pressable>
      <Dialog
        open={open}
        title={label}
        onClose={() => setOpen(false)}
        closeLabel={language === "es" ? "Cerrar" : "Close"}
      >
        <List>
          {gamePlatformSchema.options.map((option) => (
            <ListItem
              key={option}
              title={copy.platforms[option]}
              selected={option === platform}
              onPress={() => {
                onSelect(option);
                setOpen(false);
              }}
            />
          ))}
        </List>
      </Dialog>
    </View>
  );
}
