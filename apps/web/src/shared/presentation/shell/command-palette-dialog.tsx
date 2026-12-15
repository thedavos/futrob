"use client";

import { useId, useRef, useState, useSyncExternalStore } from "react";
import {
  AdaptiveDialog,
  AdaptiveDialogBody,
  AdaptiveDialogContent,
  AdaptiveDialogDescription,
  AdaptiveDialogFooter,
  AdaptiveDialogHeader,
  AdaptiveDialogTitle,
  applyStyles,
  Badge,
  Button,
  Caption,
  Skeleton,
  Text,
  typography,
  useExternalSync,
  vis,
  type AdaptiveDialogContentProps,
} from "@futrob/ui";
import {
  BuildingsIcon,
  GameControllerIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  TrophyIcon,
  XIcon,
} from "@phosphor-icons/react";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { SHELL_NAV_ICONS } from "./nav-icons.ts";
import type {
  CommandPaletteIconKind,
  CommandPaletteItem,
  CommandPaletteResult,
} from "./command-palette-model.ts";
import { styles } from "./command-palette.styles.ts";

const subscribeNever = () => () => undefined;

function useShortcutLabel(): string {
  return useSyncExternalStore(
    subscribeNever,
    () => (/Mac|iPhone|iPad|iPod/i.test(globalThis.navigator?.userAgent ?? "") ? "⌘K" : "Ctrl K"),
    () => "Ctrl K",
  );
}

function CommandPaletteIcon({
  active,
  icon,
}: {
  readonly active: boolean;
  readonly icon: CommandPaletteIconKind;
}) {
  const iconStyles = applyStyles(styles.optionIcon, active && styles.optionIconActive);
  switch (icon.kind) {
    case "nav": {
      const NavIcon = SHELL_NAV_ICONS[icon.icon];
      return <NavIcon aria-hidden="true" weight="regular" {...iconStyles} />;
    }
    case "competition":
      return <TrophyIcon aria-hidden="true" weight="regular" {...iconStyles} />;
    case "organization":
      return <BuildingsIcon aria-hidden="true" weight="regular" {...iconStyles} />;
    case "club":
      return <GameControllerIcon aria-hidden="true" weight="regular" {...iconStyles} />;
    case "action":
      return <PlusIcon aria-hidden="true" weight="regular" {...iconStyles} />;
    default: {
      const _exhaustive: never = icon;
      return _exhaustive;
    }
  }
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
        <span>{t("shell.commandPalette.triggerShort")}</span>
      </span>
      <kbd aria-hidden="true" {...applyStyles(styles.shortcutKbd)}>
        {shortcut}
      </kbd>
    </Button>
  );
}

/**
 * Pure presentation & keyboard dialog for Command Palette built on `AdaptiveDialog`
 * (`elevation.lg`, borderless, dialog on desktop >= md and bottom sheet below md).
 */
export function CommandPaletteDialog({
  open,
  onOpenChange,
  query,
  onQueryChange,
  result,
  onSelectItem,
  finalFocus,
  loading = false,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly query: string;
  readonly onQueryChange: (query: string) => void;
  readonly result: CommandPaletteResult;
  readonly onSelectItem: (item: CommandPaletteItem) => void;
  readonly finalFocus?: AdaptiveDialogContentProps["finalFocus"];
  readonly loading?: boolean;
}) {
  const { t } = useI18n();
  const listboxId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [activeItemId, setActiveItemId] = useState<string | null>(null);

  const flatItems = result.flatItems;
  const resolvedIndex =
    flatItems.length === 0
      ? -1
      : activeItemId !== null
        ? flatItems.findIndex((item) => item.id === activeItemId)
        : 0;
  const effectiveIndex = flatItems.length === 0 ? -1 : resolvedIndex >= 0 ? resolvedIndex : 0;
  const activeItem = effectiveIndex >= 0 ? flatItems[effectiveIndex] : undefined;
  const activeOptionId = activeItem ? `${listboxId}-${activeItem.id}` : undefined;

  useExternalSync(() => {
    if (!open || !activeItem) return;
    const node = optionRefs.current.get(activeItem.id);
    node?.scrollIntoView?.({ block: "nearest" });
  }, [activeItem, open]);

  const showInitialLoading = loading || (result.isLoadingScopes && result.totalAvailable === 0);
  const hasQuery = query.trim().length > 0;
  const showNoMatches = !showInitialLoading && hasQuery && flatItems.length === 0;
  const showEmpty = !showInitialLoading && !hasQuery && flatItems.length === 0;

  const statusAnnouncement = showInitialLoading
    ? t("shell.commandPalette.loading")
    : showNoMatches
      ? t("shell.commandPalette.noMatchesDescription", { query: query.trim() })
      : showEmpty
        ? t("shell.commandPalette.emptyTitle")
        : t("shell.commandPalette.resultsCount", { count: flatItems.length });

  function handleQueryChange(next: string) {
    setActiveItemId(null);
    onQueryChange(next);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (flatItems.length === 0) return;
    switch (event.key) {
      case "ArrowDown": {
        event.preventDefault();
        const nextItem = flatItems[(effectiveIndex + 1) % flatItems.length];
        if (nextItem) setActiveItemId(nextItem.id);
        return;
      }
      case "ArrowUp": {
        event.preventDefault();
        const nextItem = flatItems[(effectiveIndex - 1 + flatItems.length) % flatItems.length];
        if (nextItem) setActiveItemId(nextItem.id);
        return;
      }
      case "Home": {
        event.preventDefault();
        const firstItem = flatItems[0];
        if (firstItem) setActiveItemId(firstItem.id);
        return;
      }
      case "End": {
        event.preventDefault();
        const lastItem = flatItems[flatItems.length - 1];
        if (lastItem) setActiveItemId(lastItem.id);
        return;
      }
      case "Enter": {
        if (!activeItem) return;
        event.preventDefault();
        onSelectItem(activeItem);
        return;
      }
      default:
        return;
    }
  }

  const indexById = new Map<string, number>();
  flatItems.forEach((item, index) => {
    indexById.set(item.id, index);
  });

  return (
    <AdaptiveDialog onOpenChange={onOpenChange} open={open}>
      <AdaptiveDialogContent
        className={styles.dialogContent}
        closeLabel={t("common.close")}
        finalFocus={finalFocus}
        initialFocus={inputRef}
      >
        <AdaptiveDialogHeader className={styles.dialogHeader}>
          <AdaptiveDialogTitle className={vis.srOnly}>
            {t("shell.commandPalette.title")}
          </AdaptiveDialogTitle>
          <AdaptiveDialogDescription className={vis.srOnly}>
            {t("shell.commandPalette.description")}
          </AdaptiveDialogDescription>
          <div {...applyStyles(styles.searchRow)}>
            <MagnifyingGlassIcon
              aria-hidden="true"
              weight="regular"
              {...applyStyles(styles.searchIcon)}
            />
            <input
              aria-activedescendant={activeOptionId}
              aria-autocomplete="list"
              aria-controls={listboxId}
              aria-expanded={true}
              aria-label={t("shell.commandPalette.inputLabel")}
              autoComplete="off"
              onChange={(event) => handleQueryChange(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={t("shell.commandPalette.placeholder")}
              ref={inputRef}
              role="combobox"
              spellCheck={false}
              type="text"
              value={query}
              {...applyStyles(styles.searchInput)}
            />
            {query.length > 0 ? (
              <Button
                aria-label={t("shell.commandPalette.clearSearch")}
                onClick={() => {
                  handleQueryChange("");
                  inputRef.current?.focus();
                }}
                size="icon"
                type="button"
                variant="ghost"
              >
                <XIcon aria-hidden="true" size={16} weight="regular" />
              </Button>
            ) : null}
          </div>
        </AdaptiveDialogHeader>

        <AdaptiveDialogBody className={styles.body}>
          <span aria-live="polite" role="status" {...applyStyles(vis.srOnly)}>
            {statusAnnouncement}
          </span>

          {showInitialLoading ? (
            <div
              aria-busy="true"
              aria-label={t("shell.commandPalette.loading")}
              role="status"
              {...applyStyles(styles.skeletonList)}
            >
              {[0, 1, 2, 3].map((row) => (
                <div key={row} {...applyStyles(styles.skeletonRow)}>
                  <Skeleton {...applyStyles(styles.skeletonIcon)} />
                  <Skeleton {...applyStyles(styles.skeletonText)} />
                </div>
              ))}
            </div>
          ) : showNoMatches ? (
            <div {...applyStyles(styles.stateBox)}>
              <Text tone="default" weight="semibold">
                {t("shell.commandPalette.noMatchesTitle")}
              </Text>
              <Caption as="p">
                {t("shell.commandPalette.noMatchesDescription", { query: query.trim() })}
              </Caption>
              <Button
                onClick={() => {
                  handleQueryChange("");
                  inputRef.current?.focus();
                }}
                type="button"
                variant="outline"
              >
                {t("shell.commandPalette.clearSearch")}
              </Button>
            </div>
          ) : showEmpty ? (
            <div {...applyStyles(styles.stateBox)}>
              <Text tone="default" weight="semibold">
                {t("shell.commandPalette.emptyTitle")}
              </Text>
              <Caption as="p">{t("shell.commandPalette.emptyDescription")}</Caption>
            </div>
          ) : (
            <div
              aria-label={t("shell.commandPalette.listLabel")}
              id={listboxId}
              role="listbox"
              {...applyStyles(styles.listbox)}
            >
              {result.groups.map((group) => {
                const groupHeadingId = `${listboxId}-group-${group.id}`;
                return (
                  <div
                    aria-labelledby={groupHeadingId}
                    key={group.id}
                    role="group"
                    {...applyStyles(styles.group)}
                  >
                    <div id={groupHeadingId} {...applyStyles(typography.label, styles.groupLabel)}>
                      {group.label}
                    </div>
                    {group.items.map((item) => {
                      const itemIndex = indexById.get(item.id) ?? -1;
                      const isActive = itemIndex === effectiveIndex;
                      return (
                        <div
                          aria-selected={isActive}
                          id={`${listboxId}-${item.id}`}
                          key={item.id}
                          onClick={() => onSelectItem(item)}
                          onMouseEnter={() => {
                            setActiveItemId(item.id);
                          }}
                          ref={(node) => {
                            if (node) optionRefs.current.set(item.id, node);
                            else optionRefs.current.delete(item.id);
                          }}
                          role="option"
                          {...applyStyles(styles.option, isActive && styles.optionActive)}
                        >
                          <span {...applyStyles(styles.optionMain)}>
                            <CommandPaletteIcon active={isActive} icon={item.icon} />
                            <span {...applyStyles(styles.optionText)}>
                              <span {...applyStyles(styles.optionLabel)}>{item.label}</span>
                              {item.subtitle ? (
                                <Caption as="span" className={styles.optionSubtitle}>
                                  {item.subtitle}
                                </Caption>
                              ) : null}
                            </span>
                          </span>
                          {item.active ? (
                            <Badge variant="outline">{t("shell.commandPalette.current")}</Badge>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
              {result.isLoadingScopes ? (
                <Caption as="p" className={styles.loadingMore}>
                  {t("shell.commandPalette.loadingMore")}
                </Caption>
              ) : null}
            </div>
          )}
        </AdaptiveDialogBody>

        <AdaptiveDialogFooter className={styles.footer}>
          <Caption as="span" className={styles.hintPair}>
            <kbd {...applyStyles(styles.shortcutKbd)}>↑↓</kbd>
            <span>{t("shell.commandPalette.hint.navigate")}</span>
          </Caption>
          <Caption as="span" className={styles.hintPair}>
            <kbd {...applyStyles(styles.shortcutKbd)}>↵</kbd>
            <span>{t("shell.commandPalette.hint.select")}</span>
          </Caption>
          <Caption as="span" className={styles.hintPair}>
            <kbd {...applyStyles(styles.shortcutKbd)}>Esc</kbd>
            <span>{t("shell.commandPalette.hint.close")}</span>
          </Caption>
        </AdaptiveDialogFooter>
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}
