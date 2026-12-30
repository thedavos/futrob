import { Text } from "./text";
import { Icon, type IconName } from "./icon";
import { forwardRef, useId, useState } from "react";
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from "react-native";
import { theme } from "@/theme/theme";

/**
 * Mobile Input with label + error, mirroring the Field/Input contract of
 * `@futrob/ui`: accessible label, visible invalid state and 44dp height.
 */
export interface InputProps extends TextInputProps {
  label: string;
  icon?: IconName;
  trailing?: React.ReactNode;
  visibilityLabels?: { show: string; hide: string };
  error?: string | null;
  hint?: string;
}

export const Input = forwardRef<TextInput, InputProps>(function Input(
  { label, icon, trailing, visibilityLabels, error = null, hint, style, ...props },
  ref,
) {
  const [visible, setVisible] = useState(false);
  const [focused, setFocused] = useState(false);
  const hintId = useId();
  const borderWidth = 1;
  const isDisabled = props.editable === false;
  const borderColor = error
    ? theme.colors.danger
    : isDisabled
      ? theme.colors.border
      : focused
        ? theme.colors.ring
        : theme.colors.border;

  return (
    <View>
      <Text
        role="fieldLabel"
        color={isDisabled ? "text-disabled" : "foreground"}
        style={{ marginBottom: theme.spacing[1] }}
      >
        {label}
      </Text>
      <View style={{ justifyContent: "center" }}>
        <TextInput
          ref={ref}
          accessibilityLabel={props.accessibilityLabel ?? label}
          accessibilityHint={error ?? hint}
          aria-describedby={error || hint ? hintId : undefined}
          aria-invalid={error ? true : undefined}
          onFocus={(event) => {
            setFocused(true);
            props.onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            props.onBlur?.(event);
          }}
          autoCorrect={props.keyboardType === "email-address" ? false : undefined}
          spellCheck={props.keyboardType === "email-address" ? false : undefined}
          placeholderTextColor={theme.colors["text-tertiary"]}
          style={[
            {
              minHeight: theme.controlHeight,
              borderRadius: theme.corner.md,
              backgroundColor: isDisabled ? theme.colors.muted : theme.colors.sidebar,
              paddingRight: (props.secureTextEntry ? 44 : trailing ? 54 : 12) + borderWidth,
              paddingLeft: (icon ? 44 : 14) + borderWidth,
              paddingVertical: theme.spacing[2],
              fontFamily: theme.fontFamily.medium,
              fontSize: 15,
              color: isDisabled ? theme.colors["text-tertiary"] : theme.colors.foreground,
            },
            style,
          ]}
          {...props}
          secureTextEntry={props.secureTextEntry && !visible}
        />
        {/* A border on TextInput itself shrinks the native iOS field by two points. */}
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { borderRadius: theme.corner.md, borderWidth, borderColor },
          ]}
        />
        {props.secureTextEntry && visibilityLabels ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={visible ? visibilityLabels.hide : visibilityLabels.show}
            onPress={() => setVisible(!visible)}
            style={{
              position: "absolute",
              right: 0,
              width: 44,
              height: 44,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="eye" size={20} color={visible ? "primary" : "muted-foreground"} />
          </Pressable>
        ) : null}
        {trailing ? <View style={{ position: "absolute", right: 12 }}>{trailing}</View> : null}
        {icon ? (
          <View pointerEvents="none" style={{ position: "absolute", left: 14 }}>
            <Icon name={icon} size={20} />
          </View>
        ) : null}
      </View>
      {error || hint ? (
        <Text
          nativeID={hintId}
          role="small"
          accessibilityRole={error ? "alert" : undefined}
          color={error ? "danger" : "muted-foreground"}
          style={{ marginTop: theme.spacing[1] }}
        >
          {error || hint}
        </Text>
      ) : null}
    </View>
  );
});
