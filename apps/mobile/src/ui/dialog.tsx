import { useRef, type ReactNode } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Modal,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from "react-native";
import { useExternalSync } from "@futrob/ui/hooks/use-external-sync";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { theme } from "@/theme/theme";
import { Icon } from "./icon";
import { Text } from "./text";

/**
 * Mobile Dialog — a native modal sheet anchored to the bottom edge, mirroring the
 * `@futrob/ui` Dialog contract: a heading, optional description, scrollable body and a
 * footer for actions. Android back, the backdrop and the close button all call `onClose`.
 */
export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  /** Accessible name of the close button, in the active language. */
  closeLabel: string;
  children?: ReactNode;
  /** Buttons, primary first; stacked full width. */
  actions?: ReactNode;
  fullScreen?: boolean;
  /** The sheet content supplies its own heading and explicit dismissal action. */
  customHeader?: boolean;
  header?: ReactNode;
  background?: ReactNode;
  footer?: ReactNode;
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  closeLabel,
  children,
  actions,
  fullScreen = false,
  customHeader = false,
  header,
  background,
  footer,
}: DialogProps) {
  const insets = useSafeAreaInsets();
  const gutter = fullScreen && !footer ? 24 : customHeader ? 22 : 16;
  const scroll = useRef<ScrollView>(null);
  const body = useRef<View>(null);
  // Wait for the keyboard animation to finish before measuring the space above the footer.
  useExternalSync(() => {
    if (!open || Platform.OS !== "ios") return;
    const subscription = Keyboard.addListener("keyboardDidShow", () => {
      const field = TextInput.State.currentlyFocusedInput();
      const content = body.current;
      if (!field || !content) return;
      scroll.current?.getNativeScrollRef()?.measure((_x, _y, _width, height) => {
        field.measureLayout(content, (_, top, _w, fieldHeight) => {
          const bottom = top + fieldHeight + theme.spacing[3];
          if (bottom > height) scroll.current?.scrollTo({ y: bottom - height });
        });
      });
    });
    return () => subscription.remove();
  }, [open]);
  return (
    <Modal
      visible={open}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1, justifyContent: "flex-end" }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
          onPress={onClose}
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            backgroundColor: "black",
            opacity: 0.6,
          }}
        />
        <View
          accessibilityViewIsModal
          aria-modal
          role="dialog"
          aria-label={title}
          style={{
            maxHeight: fullScreen ? "100%" : "85%",
            flex: fullScreen ? 1 : undefined,
            borderTopLeftRadius: fullScreen ? 0 : theme.corner["2xl"],
            borderTopRightRadius: fullScreen ? 0 : theme.corner["2xl"],
            borderWidth: fullScreen || customHeader ? 0 : 1,
            borderBottomWidth: 0,
            borderColor: theme.colors.border,
            backgroundColor: fullScreen ? theme.colors.background : theme.colors["surface-raised"],
            paddingTop: fullScreen
              ? Math.max(insets.top + 8, theme.spacing[4])
              : customHeader
                ? 10
                : theme.spacing[4],
            paddingBottom: footer
              ? 0
              : Math.max(insets.bottom, customHeader || fullScreen ? 38 : theme.spacing[4]),
            paddingLeft: Math.max(insets.left, gutter),
            paddingRight: Math.max(insets.right, gutter),
            gap: theme.spacing[4],
          }}
        >
          {background}
          {header ??
            (customHeader ? (
              <View
                style={{
                  height: 4,
                  width: 38,
                  marginBottom: 8,
                  borderRadius: 2,
                  backgroundColor: theme.colors["muted-foreground"],
                  alignSelf: "center",
                }}
              />
            ) : (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "flex-start",
                  gap: theme.spacing[3],
                  marginHorizontal: fullScreen ? theme.spacing[4] - gutter : 0,
                }}
              >
                <View style={{ flex: 1, gap: theme.spacing[1], paddingTop: theme.spacing[2] }}>
                  <Text role={fullScreen ? "title" : "heading"} accessibilityRole="header">
                    {title}
                  </Text>
                  {description ? <Text color="muted-foreground">{description}</Text> : null}
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={closeLabel}
                  onPress={onClose}
                  style={{
                    width: theme.controlHeight,
                    marginRight: fullScreen ? -theme.spacing[3] : 0,
                    height: theme.controlHeight,
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: theme.corner.lg,
                  }}
                >
                  <Icon name="close" size={20} color="foreground" />
                </Pressable>
              </View>
            ))}
          {children ? (
            <ScrollView
              ref={scroll}
              style={{ flexGrow: fullScreen ? 1 : 0 }}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
            >
              <View ref={body} collapsable={false} style={{ gap: theme.spacing[4] }}>
                {children}
              </View>
            </ScrollView>
          ) : null}
          {actions ? (
            <View style={{ gap: customHeader ? theme.spacing[4] : theme.spacing[2] }}>
              {actions}
            </View>
          ) : null}
          {footer ? <View style={{ marginHorizontal: -gutter }}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
