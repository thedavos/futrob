import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { navigationCopy } from "./navigation-copy";
import { View } from "react-native";
import { ClubMark } from "@/ui/player-art";
import { List, ListItem, Icon } from "@/ui";
import { theme } from "@/theme/theme";

type Choice = { externalClubId: string; name: string; imageUrl: string | null };
export function ClubChoices<T extends Choice>({
  clubs,
  selected,
  onSelect,
}: {
  clubs: readonly T[];
  selected?: string;
  onSelect: (item: T) => void;
}) {
  const { language } = useMobileCopy();
  return (
    <List
      label={navigationCopy(language).groups.clubs}
      style={{
        borderWidth: 0,
        backgroundColor: "transparent",
        marginHorizontal: -14,
      }}
    >
      {clubs.map((item, index) => {
        const active = selected === item.externalClubId;
        return (
          <View
            key={item.externalClubId}
            style={{ paddingBottom: index < clubs.length - 1 ? theme.spacing[4] : 0 }}
          >
            <ListItem
              title={item.name}
              description={"ID " + item.externalClubId}
              leading={<ClubMark club={item} size={26} />}
              selected={active}
              trailing={<SelectionMark active={active} />}
              onPress={() => onSelect(item)}
            />
          </View>
        );
      })}
    </List>
  );
}

export function SelectionMark({ active }: { active: boolean }) {
  return (
    <View
      style={{
        borderRadius: 10,
        height: 20,
        width: 20,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 1,
        borderColor: theme.colors[active ? "primary" : "muted-foreground"],
        backgroundColor: active ? theme.colors.primary : "transparent",
      }}
    >
      {active ? <Icon name="check" size={16} color="background" /> : null}
    </View>
  );
}
