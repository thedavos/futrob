import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { theme } from "@/theme/theme";
import { Text } from "./text";

/**
 * Mobile Tabs — the closed variants of `@futrob/ui` Tabs for switching views inside a screen:
 * `line` (2dp lime indicator, default) and `pills` (filled segment).
 * Active tabs are announced as selected. Both variants scroll horizontally when narrow.
 */
export type TabsVariant = "line" | "pills";

export interface TabsItem<Id extends string> {
  id: Id;
  label: string;
}

export interface TabsProps<Id extends string> {
  items: readonly TabsItem<Id>[];
  value: Id;
  onChange: (id: Id) => void;
  /** Accessible name of the tab list, e.g. «Vista de partidos». */
  label: string;
  variant?: TabsVariant;
  stretch?: boolean;
}

export function Tabs<Id extends string>({
  items,
  value,
  onChange,
  label,
  variant = "line",
  stretch = false,
}: TabsProps<Id>) {
  const pills = variant === "pills";
  const equalWidth = stretch || (!pills && items.length <= 3);
  const fixedLine = stretch && !pills;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={
        pills && !stretch
          ? { alignSelf: "flex-start", maxWidth: "100%", flexGrow: 0 }
          : {
              borderBottomWidth: pills ? 0 : fixedLine ? StyleSheet.hairlineWidth : 1,
              borderBottomColor: theme.colors.border,
            }
      }
      contentContainerStyle={{ flexGrow: pills && !stretch ? 0 : 1 }}
    >
      <View
        accessibilityRole="tablist"
        accessibilityLabel={label}
        style={
          pills
            ? {
                flexDirection: "row",
                gap: theme.spacing[1],
                flexGrow: stretch ? 1 : 0,
                padding: stretch ? 0 : theme.spacing[1],
                borderRadius: theme.corner.lg,
                backgroundColor: stretch ? "transparent" : theme.colors.muted,
                alignSelf: "flex-start",
              }
            : {
                flexDirection: "row",
                flexGrow: 1,
              }
        }
      >
        {items.map((item) => {
          const selected = item.id === value;
          return (
            <Pressable
              key={item.id}
              accessibilityRole="tab"
              aria-selected={selected}
              accessibilityLabel={item.label}
              onPress={() => {
                if (!selected) onChange(item.id);
              }}
              style={[
                {
                  flexGrow: 1,
                  // In a horizontal ScrollView, Yoga otherwise adds each label’s intrinsic width.
                  width: equalWidth ? 0 : undefined,
                  flexBasis: equalWidth ? 0 : "auto",
                  minHeight: theme.controlHeight,
                  minWidth: theme.controlHeight,
                  justifyContent: "center",
                  alignItems: "center",
                },
                pills
                  ? {
                      paddingHorizontal: theme.spacing[3],
                      borderRadius: theme.corner.md,
                      borderWidth: 1,
                      borderColor: selected && !stretch ? theme.colors.border : "transparent",
                      backgroundColor: stretch
                        ? selected
                          ? theme.colors.accent
                          : theme.colors.surface
                        : selected
                          ? theme.colors.background
                          : "transparent",
                    }
                  : {
                      borderBottomWidth: 2,
                      borderBottomColor: selected ? theme.colors.primary : "transparent",
                    },
              ]}
            >
              <Text
                role={pills ? "smallStrong" : "link"}
                color={
                  selected ? (pills && !stretch ? "foreground" : "primary") : "muted-foreground"
                }
                style={{
                  fontFamily:
                    pills && !stretch && !selected
                      ? theme.fontFamily.medium
                      : theme.fontFamily.bold,
                }}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}
