import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { theme } from "@/theme/theme";
import { Text } from "./text";

/**
 * Mobile Tabs — the closed variants of `@futrob/ui` Tabs for switching views inside a screen:
 * `line` (2dp lime indicator, default) and `pills` (filled segment).
 * A compact chips variant uses the same touch targets for inline choices. Active tabs are
 * semibold and announced as selected, so it never depends on color alone. Scrolls horizontally
 * when narrow.
 */
export type TabsVariant = "line" | "pills" | "chips";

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
  const chips = variant === "chips";
  const pills = variant !== "line";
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
                padding: stretch || chips ? 0 : theme.spacing[1],
                borderRadius: theme.corner.lg,
                backgroundColor: stretch || chips ? "transparent" : theme.colors.muted,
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
                      paddingHorizontal: chips ? 0 : theme.spacing[3],
                      borderRadius: theme.corner.md,
                      borderWidth: 1,
                      borderColor:
                        selected && !chips && !stretch ? theme.colors.border : "transparent",
                      backgroundColor: chips
                        ? "transparent"
                        : stretch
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
                role={chips ? "tiny" : pills ? "smallStrong" : "link"}
                color={
                  selected
                    ? pills && !stretch && !chips
                      ? "foreground"
                      : "primary"
                    : chips
                      ? "foreground"
                      : "muted-foreground"
                }
                style={[
                  chips
                    ? {
                        overflow: "hidden",
                        borderRadius: 14,
                        paddingHorizontal: 10,
                        paddingVertical: 3,
                        backgroundColor: selected ? theme.colors.accent : theme.colors.muted,
                      }
                    : undefined,
                  {
                    fontFamily:
                      variant === "pills" && !stretch && !selected
                        ? theme.fontFamily.medium
                        : theme.fontFamily.bold,
                  },
                ]}
              >
                {chips && selected ? "✓ " : ""}
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}
