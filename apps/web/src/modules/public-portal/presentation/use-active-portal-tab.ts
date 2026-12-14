import { useRef } from "react";
import { useExternalSync } from "@futrob/ui";

function revealSection(strip: HTMLElement, link: HTMLElement) {
  const item = link.parentElement;
  const first = strip.firstElementChild;
  if (!item || !first) return;
  // Leave room for the previous destination when it fits beside the current one.
  const previous = item.previousElementSibling;
  const padding = parseFloat(getComputedStyle(strip).paddingInlineStart);
  const start =
    previous &&
    item.getBoundingClientRect().right - previous.getBoundingClientRect().left <=
      strip.clientWidth - 2 * padding
      ? previous
      : item;
  strip.scrollLeft = start.getBoundingClientRect().left - first.getBoundingClientRect().left;
}

/** Leave partially visible links in keyboard order and let the browser handle swipes. */
function observeSectionEdges(strip: HTMLElement, resize: ResizeObserver | undefined) {
  const items = Array.from(strip.children);
  const edges =
    globalThis.IntersectionObserver &&
    new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          entry.target.toggleAttribute("data-partial", entry.intersectionRatio < 0.99);
        }
      },
      { root: strip, threshold: 0.99 },
    );
  for (const item of items) {
    edges?.observe(item);
    resize?.observe(item);
  }
  const onFocus = (event: FocusEvent) => {
    const link = event.target;
    if (
      link instanceof HTMLAnchorElement &&
      link.matches(":focus-visible") &&
      link.parentElement?.hasAttribute("data-partial")
    )
      revealSection(strip, link);
  };
  strip.addEventListener("focusin", onFocus);
  return () => {
    strip.removeEventListener("focusin", onFocus);
    edges?.disconnect();
    for (const item of items) item.removeAttribute("data-partial");
  };
}

/** Reveal the current section or round without scrolling the page. */
export function useActivePortalTab<T extends HTMLElement>(
  section: string,
  mode: "center" | "sections" = "center",
) {
  const list = useRef<T>(null);
  useExternalSync(() => {
    const strip = list.current;
    if (!strip) return;
    const active = strip.querySelector<HTMLElement>("[aria-current]");
    const reveal = () => {
      if (mode === "sections" && getComputedStyle(strip).scrollSnapType === "x mandatory") {
        const target = strip.querySelector<HTMLElement>("a:focus-visible") ?? active;
        if (target) revealSection(strip, target);
        return;
      }
      if (!active) return;
      const bounds = strip.getBoundingClientRect();
      const tab = active.getBoundingClientRect();
      if (tab.left < bounds.left || tab.right > bounds.right) {
        strip.scrollLeft += tab.left - bounds.left - (bounds.width - tab.width) / 2;
      }
    };
    reveal();
    const observer = globalThis.ResizeObserver && new ResizeObserver(reveal);
    observer?.observe(strip);
    if (active) observer?.observe(active);
    const cleanup = mode === "sections" ? observeSectionEdges(strip, observer) : undefined;
    return () => {
      cleanup?.();
      observer?.disconnect();
    };
  }, [section, mode]);
  return list;
}
