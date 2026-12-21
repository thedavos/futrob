"use client";

import { useSyncExternalStore } from "react";
import { applyStyles, Button } from "@futrob/ui";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { styles } from "./command-palette.styles.ts";

const subscribeNever = () => () => undefined;

function useShortcutLabel(): string {
  return useSyncExternalStore(
    subscribeNever,
    () => (/Mac|iPhone|iPad|iPod/i.test(globalThis.navigator?.userAgent ?? "") ? "⌘K" : "Ctrl K"),
    () => "Ctrl K",
  );
}

export function CommandPaletteTrigger({
  onOpen,
  variant = "bar",
}: {
  readonly onOpen: (trigger?: HTMLElement | null) => void;
  readonly variant?: "bar" | "icon";
}) {
  const { t } = useI18n();
  const shortcut = useShortcutLabel();

  if (variant === "icon") {
    return (
      <Button
        aria-haspopup="dialog"
        aria-label={t("shell.commandPalette.trigger")}
        className={styles.mobileTrigger}
        onClick={(event) => onOpen(event.currentTarget)}
        size="icon"
        type="button"
        variant="ghost"
      >
        <MagnifyingGlassIcon aria-hidden="true" size={20} weight="regular" />
      </Button>
    );
  }

  return (
    <Button
      aria-haspopup="dialog"
      aria-label={`${t("shell.commandPalette.trigger")} (${shortcut})`}
      className={styles.triggerBar}
      dense
      onClick={(event) => onOpen(event.currentTarget)}
      type="button"
      variant="outline"
    >
      <span {...applyStyles(styles.triggerBarLeft)}>
        <MagnifyingGlassIcon aria-hidden="true" size={16} weight="regular" />
        <span {...applyStyles(styles.triggerLabel)}>{t("shell.commandPalette.trigger")}</span>
        <span {...applyStyles(styles.triggerShort)}>{t("shell.commandPalette.triggerShort")}</span>
      </span>
      <kbd aria-hidden="true" {...applyStyles(styles.shortcutKbd)}>
        {shortcut}
      </kbd>
    </Button>
  );
}
