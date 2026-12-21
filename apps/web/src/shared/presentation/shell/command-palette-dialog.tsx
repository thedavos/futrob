"use client";

import { useId, useRef, useState } from "react";
import {
  AdaptiveDialog,
  AdaptiveDialogBody,
  AdaptiveDialogClose,
  AdaptiveDialogContent,
  AdaptiveDialogDescription,
  AdaptiveDialogFooter,
  AdaptiveDialogHeader,
  AdaptiveDialogTitle,
  applyStyles,
  Button,
  Caption,
  Skeleton,
  Text,
  useExternalSync,
  vis,
  type AdaptiveDialogContentProps,
} from "@futrob/ui";
import { MagnifyingGlassIcon, MagnifyingGlassMinusIcon, XCircleIcon } from "@phosphor-icons/react";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { ShellPitch } from "./shell-pitch.tsx";
import { PaletteFilters, PaletteResults, type PaletteFilter } from "./command-palette-results.tsx";
import type { CommandPaletteItem, CommandPaletteResult } from "./command-palette-model.ts";
import { styles } from "./command-palette.styles.ts";

export { CommandPaletteTrigger } from "./command-palette-trigger.tsx";

type ActiveSelection =
  | { readonly kind: "auto" }
  | { readonly kind: "selected"; readonly id: string }
  | { readonly kind: "cleared" };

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
  const [selection, setSelection] = useState<ActiveSelection>({ kind: "auto" });
  const [prevOpen, setPrevOpen] = useState(open);
  const [prevQuery, setPrevQuery] = useState(query);

  const [filter, setFilter] = useState<PaletteFilter>("all");
  const groups = result.groups.filter((group) => filter === "all" || group.category === filter);
  const flatItems = filter === "all" ? result.flatItems : groups.flatMap((group) => group.items);
  const filteredEmpty = flatItems.length === 0 && result.flatItems.length > 0;

  function changeFilter(next: PaletteFilter) {
    setFilter(next);
    setSelection({ kind: "auto" });
    inputRef.current?.focus();
  }

  // Reset active selection when the dialog opens/closes or the search query changes;
  // lock onto the first rendered option on initial/query match, and clear active selection
  // (without falling back to another option) if a selected option disappears on refresh.
  if (prevOpen !== open || prevQuery !== query) {
    if (prevOpen !== open) setFilter("all");
    setPrevOpen(open);
    setPrevQuery(query);
    setSelection({ kind: "auto" });
  } else if (selection.kind === "auto" && flatItems[0]) {
    setSelection({ kind: "selected", id: flatItems[0].id });
  } else if (selection.kind === "selected" && !flatItems.some((item) => item.id === selection.id)) {
    setSelection({ kind: "cleared" });
  }

  const effectiveIndex =
    selection.kind === "selected"
      ? flatItems.findIndex((item) => item.id === selection.id)
      : selection.kind === "auto" && flatItems.length > 0
        ? 0
        : -1;
  const activeItem = effectiveIndex >= 0 ? flatItems[effectiveIndex] : undefined;
  const activeOptionId = activeItem ? `${listboxId}-${activeItem.id}` : undefined;

  useExternalSync(() => {
    if (!open || !activeItem) return;
    const node = optionRefs.current.get(activeItem.id);
    node?.scrollIntoView?.({ block: "nearest" });
  }, [activeItem, open]);

  const showInitialLoading = loading || (result.isLoadingScopes && result.totalAvailable === 0);
  const hasQuery = query.trim().length > 0;
  const showNoMatches =
    !showInitialLoading && (hasQuery || filteredEmpty) && flatItems.length === 0;
  const showEmpty = !showInitialLoading && !hasQuery && result.flatItems.length === 0;

  const statusAnnouncement = showInitialLoading
    ? t("shell.commandPalette.loading")
    : filteredEmpty
      ? t("shell.commandPalette.otherMatches")
      : showNoMatches
        ? t("shell.commandPalette.noMatchesDescription", { query: query.trim() })
        : showEmpty
          ? t("shell.commandPalette.emptyTitle")
          : t("shell.commandPalette.resultsCount", { count: flatItems.length });

  function handleQueryChange(next: string) {
    setSelection({ kind: "auto" });
    onQueryChange(next);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || flatItems.length === 0) return;
    switch (event.key) {
      case "ArrowDown": {
        event.preventDefault();
        const nextIndex = effectiveIndex < 0 ? 0 : (effectiveIndex + 1) % flatItems.length;
        const nextItem = flatItems[nextIndex];
        if (nextItem) setSelection({ kind: "selected", id: nextItem.id });
        return;
      }
      case "ArrowUp": {
        event.preventDefault();
        const nextIndex =
          effectiveIndex < 0
            ? flatItems.length - 1
            : (effectiveIndex - 1 + flatItems.length) % flatItems.length;
        const nextItem = flatItems[nextIndex];
        if (nextItem) setSelection({ kind: "selected", id: nextItem.id });
        return;
      }
      case "Home": {
        event.preventDefault();
        const firstItem = flatItems[0];
        if (firstItem) setSelection({ kind: "selected", id: firstItem.id });
        return;
      }
      case "End": {
        event.preventDefault();
        const lastItem = flatItems[flatItems.length - 1];
        if (lastItem) setSelection({ kind: "selected", id: lastItem.id });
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

  return (
    <AdaptiveDialog onOpenChange={onOpenChange} open={open}>
      <AdaptiveDialogContent
        className={styles.dialogContent}
        hideClose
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
            <ShellPitch {...applyStyles(styles.pitch)} />
            <span {...applyStyles(styles.searchTile)}>
              <MagnifyingGlassIcon
                aria-hidden="true"
                weight="regular"
                {...applyStyles(styles.searchIcon)}
              />
            </span>
            <input
              aria-activedescendant={activeOptionId}
              aria-autocomplete="list"
              aria-controls={flatItems.length ? listboxId : undefined}
              aria-expanded={flatItems.length > 0}
              aria-label={t("shell.commandPalette.inputLabel")}
              autoComplete="off"
              onChange={(event) => handleQueryChange(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={t("shell.commandPalette.trigger")}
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
                <XCircleIcon aria-hidden="true" size={18} weight="regular" />
              </Button>
            ) : null}
            <AdaptiveDialogClose aria-label={t("common.close")} {...applyStyles(styles.close)}>
              <kbd {...applyStyles(styles.shortcutKbd, styles.closeKey)}>Esc</kbd>
              <span {...applyStyles(styles.closeText)}>{t("common.close")}</span>
            </AdaptiveDialogClose>
          </div>
          <PaletteFilters groups={result.groups} filter={filter} onChange={changeFilter} />
        </AdaptiveDialogHeader>

        <AdaptiveDialogBody
          className={styles.body}
          role="region"
          aria-label={t("shell.commandPalette.listLabel")}
          tabIndex={0}
        >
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
              <MagnifyingGlassMinusIcon aria-hidden="true" size={26} />
              <Text tone="default" weight="semibold">
                {filteredEmpty
                  ? t("shell.commandPalette.filteredEmptyTitle")
                  : t("shell.commandPalette.noMatchesTitle")}
              </Text>
              <Caption as="p">
                {filteredEmpty
                  ? t("shell.commandPalette.otherMatches")
                  : t("shell.commandPalette.noMatchesDescription", { query: query.trim() })}
              </Caption>
              <Button
                onClick={() => {
                  if (!filteredEmpty) handleQueryChange("");
                  changeFilter("all");
                }}
                type="button"
                dense
                variant="link"
              >
                {filteredEmpty
                  ? t("shell.commandPalette.showAll")
                  : t("shell.commandPalette.clearSearch")}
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
              <PaletteResults
                groups={groups}
                listboxId={listboxId}
                showCounts={hasQuery}
                activeId={activeItem?.id}
                onHighlight={(id) => setSelection({ kind: "selected", id })}
                onSelect={onSelectItem}
                optionRefs={optionRefs}
              />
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
          <Caption as="span" className={styles.count}>
            {showInitialLoading
              ? t("shell.commandPalette.loading")
              : t("shell.commandPalette.resultsCount", { count: flatItems.length })}
          </Caption>
        </AdaptiveDialogFooter>
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}
