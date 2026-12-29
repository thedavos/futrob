import { Children, Fragment, isValidElement, useState, type ReactNode } from "react";
import { Pressable, View, type ViewProps } from "react-native";
import { theme } from "@/theme/theme";
import { Icon } from "./icon";
import { Text } from "./text";

/**
 * Mobile List — rows separated by a hairline inside a flat surface. Rows are the unit of
 * navigation on mobile (design.md: «La fila … es la unidad de navegación»).
 */
export interface ListProps extends ViewProps {
  /** Accessible name for the list when the surrounding heading does not already name it. */
  label?: string;
}

export function List({ label, style, children, ...props }: ListProps) {
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View
      accessibilityRole="list"
      accessibilityLabel={label}
      style={[
        {
          borderRadius: theme.corner.lg,
          borderWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface,
          overflow: "hidden",
        },
        style,
      ]}
      {...props}
    >
      {rows.map((row, index) => (
        <Fragment key={row.key ?? index}>
          {index > 0 ? (
            <View
              style={{ height: 1, marginHorizontal: 14, backgroundColor: theme.colors.border }}
            />
          ) : null}
          {row}
        </Fragment>
      ))}
    </View>
  );
}

export interface ListItemProps {
  title: string;
  description?: string;
  /** Align digits in rows containing performance figures. */
  tabular?: boolean;
  /** Minimum row size. Longer text and accessibility font sizes can always expand it. */
  size?: "regular" | "compact" | "two-line";
  /** Content before the text, such as a crest or avatar. Decorative unless it says otherwise. */
  leading?: ReactNode;
  /** Short trailing content, such as a count or a badge. */
  trailing?: ReactNode;
  onPress?: () => void;
  onIntent?: () => void;
  /** Marks the current choice with a check and `selected` state, never by color alone. */
  selected?: boolean;
  /** Inline disclosure. Navigation rows use the forward arrow instead. */
  expanded?: boolean;
  destructive?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
}

// Compact rows include the list's 1 pt divider in the 56 pt rhythm.
// Keep fractional leading in the two-line minimum so it rounds once per row.
const rowHeights = {
  regular: 56,
  compact: 55,
  "two-line": 21 + 2 + 13 * 1.4 + 2 * theme.spacing[3],
};

export function ListItem({
  title,
  description,
  tabular = false,
  size = "regular",
  leading,
  trailing,
  onPress,
  onIntent,
  selected = false,
  expanded,
  destructive = false,
  disabled = false,
  accessibilityLabel,
  accessibilityHint,
}: ListItemProps) {
  const [pressed, setPressed] = useState(false);
  const content = (
    <>
      {leading ? <View>{leading}</View> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Text
          role="strong"
          tabular={tabular}
          color={disabled ? "text-disabled" : destructive ? "danger" : "foreground"}
          numberOfLines={2}
        >
          {title}
        </Text>
        {description ? (
          <Text
            role="small"
            tabular={tabular}
            color={disabled ? "text-disabled" : "muted-foreground"}
            numberOfLines={2}
          >
            {description}
          </Text>
        ) : null}
      </View>
      {trailing ? <View>{trailing}</View> : null}
      {selected && !trailing ? (
        <Icon name="check" color={disabled ? "text-disabled" : "primary"} size={18} />
      ) : null}
      {onPress && expanded === undefined && !selected && !trailing ? (
        <Icon
          name="chevron-right"
          color={disabled ? "text-disabled" : destructive ? "danger" : undefined}
        />
      ) : null}
    </>
  );
  const rowStyle = {
    minHeight: rowHeights[size],
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: theme.spacing[3],
    paddingHorizontal: 14,
    paddingVertical: theme.spacing[3],
  };

  if (!onPress) {
    return (
      <View accessibilityRole="text" style={rowStyle}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityHint={accessibilityHint ?? description}
      aria-selected={selected}
      aria-expanded={expanded}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      onFocus={onIntent}
      onPressIn={() => {
        setPressed(true);
        onIntent?.();
      }}
      onPressOut={() => setPressed(false)}
      style={[
        rowStyle,
        {
          backgroundColor: pressed && !disabled ? theme.colors.muted : "transparent",
        },
      ]}
    >
      {content}
    </Pressable>
  );
}

/** Caption heading for a group of rows, such as the selector's «Competiciones». */
export function ListSection({
  title,
  children,
  prominent = false,
}: {
  title: string;
  children: ReactNode;
  prominent?: boolean;
}) {
  return (
    <View style={{ gap: prominent ? theme.spacing[4] : theme.spacing[2] }}>
      <Text
        role={prominent ? "title" : "caption"}
        style={prominent ? { top: -1 } : undefined}
        color={prominent ? "foreground" : "muted-foreground"}
        accessibilityRole="header"
      >
        {title}
      </Text>
      {children}
    </View>
  );
}
