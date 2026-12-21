import { type ReactNode, useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { CaretDownIcon, CheckIcon } from "@phosphor-icons/react";
import { colors, space } from "#styles/tokens.stylex";
import { applyStyles } from "#styles/apply";
import { useExternalSync } from "../hooks/use-external-sync";
import { Button } from "./button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./dropdown-menu";

const styles = stylex.create({
  row: {
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    minWidth: 0,
    maxWidth: "100%",
  },
  more: { gap: space.s1, paddingInline: space.s2, fontSize: "var(--typo-label-size)" },
  current: { color: colors.primary, marginInlineStart: "auto", flexShrink: 0 },
  menu: { maxWidth: "min(22rem, var(--available-width))", overflowWrap: "anywhere" },
});

function tabsOf(list: HTMLElement) {
  return Array.from(list.querySelectorAll<HTMLElement>(':scope > [role="tab"]'));
}

function menuItems(list: HTMLElement) {
  return tabsOf(list).map((tab) => ({
    tab,
    id: tab.id,
    label: tab.getAttribute("aria-label") || tab.innerText.replace(/\s+/g, " ").trim() || tab.title,
    selected: tab.getAttribute("aria-selected") === "true",
    disabled: tab.hasAttribute("data-disabled"),
  }));
}

// Only move the horizontal strip. scrollIntoView would also move the page or a parent dialog.
function reveal(list: HTMLElement, tab: HTMLElement) {
  const bounds = list.getBoundingClientRect();
  const item = tab.getBoundingClientRect();
  if (item.left < bounds.left || item.right > bounds.right) {
    list.scrollLeft += item.left - bounds.left - list.clientLeft;
  }
}

/** Keep Base UI's single tablist intact for keyboard navigation and panel ownership. */
export function TabsOverflow({
  children,
  label,
}: {
  readonly children: ReactNode;
  readonly label: string;
}) {
  const row = useRef<HTMLDivElement>(null);
  const destination = useRef<HTMLElement | null>(null);
  const [overflow, setOverflow] = useState(false);
  const [items, setItems] = useState<ReturnType<typeof menuItems>>([]);

  useExternalSync(() => {
    const container = row.current;
    const list = container?.querySelector<HTMLElement>('[role="tablist"]');
    if (!container || !list || !globalThis.ResizeObserver) return;
    const measure = () => {
      // Compare with the entire row so removing the shortcut cannot immediately add it back.
      setOverflow(list.scrollWidth > container.clientWidth + 1);
      const active =
        list.querySelector<HTMLElement>('[role="tab"]:focus-visible') ??
        list.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
      if (active) reveal(list, active);
    };
    const resize = new ResizeObserver(measure);
    const edges =
      globalThis.IntersectionObserver &&
      new IntersectionObserver(
        (entries) => {
          for (const entry of entries)
            entry.target.toggleAttribute(
              "data-partial",
              entry.intersectionRatio < 0.99 && entry.boundingClientRect.width <= list.clientWidth,
            );
        },
        { root: list, threshold: 0.99 },
      );
    const observe = () => {
      resize.disconnect();
      edges?.disconnect();
      resize.observe(container);
      resize.observe(list);
      for (const tab of tabsOf(list)) {
        resize.observe(tab);
        edges?.observe(tab);
      }
      measure();
    };
    const observer = new MutationObserver((entries) => {
      if (entries.some((entry) => entry.type === "childList")) observe();
      else measure();
    });
    const onFocus = (event: FocusEvent) => {
      if (event.target instanceof HTMLElement && event.target.getAttribute("role") === "tab")
        reveal(list, event.target);
    };
    observe();
    observer.observe(list, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["aria-selected"],
    });
    list.addEventListener("focusin", onFocus);
    return () => {
      resize.disconnect();
      edges?.disconnect();
      observer.disconnect();
      list.removeEventListener("focusin", onFocus);
      for (const tab of tabsOf(list)) tab.removeAttribute("data-partial");
    };
  }, []);
  return (
    <div ref={row} {...applyStyles(styles.row)}>
      {children}
      {overflow && (
        <DropdownMenu
          onOpenChange={(open) => {
            const list = row.current?.querySelector<HTMLElement>('[role="tablist"]');
            if (open && list) {
              destination.current = null;
              setItems(menuItems(list));
            }
          }}
        >
          <DropdownMenuTrigger
            render={<Button dense variant="secondary" className={styles.more} />}
          >
            {label}
            <CaretDownIcon aria-hidden size={14} />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className={styles.menu}
            finalFocus={() => destination.current ?? true}
          >
            {items.map(({ tab, id, label: itemLabel, selected, disabled }) => (
              <DropdownMenuItem
                key={id}
                aria-current={selected ? "true" : undefined}
                disabled={disabled}
                onClick={() => {
                  destination.current = tab;
                  tab.click();
                }}
              >
                {itemLabel}
                {selected && <CheckIcon aria-hidden size={16} {...applyStyles(styles.current)} />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
