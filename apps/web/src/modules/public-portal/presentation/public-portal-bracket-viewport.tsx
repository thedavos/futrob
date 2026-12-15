import { useCallback, useRef, useSyncExternalStore, type ReactNode } from "react";
import { ArrowUpIcon, TrophyIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Button, Caption, useExternalSync } from "@futrob/ui";
import { colors, space } from "@futrob/ui/styles/tokens.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  PUBLIC_BRACKET_GEOMETRY,
  type PublicBracketStageLayout,
} from "./public-portal-bracket-model.ts";
import { bracketStyles } from "./public-portal-bracket.styles.ts";
import { useActivePortalTab } from "./use-active-portal-tab.ts";

const styles = stylex.create({
  shortcuts: {
    position: "sticky",
    top: "calc(var(--control-height) + 2px)",
    zIndex: 2,
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    paddingBlock: space.s1,
    backgroundColor: colors.background,
    marginBottom: "-0.75rem",
  },
  numbers: {
    display: "flex",
    gap: space.s1,
    overflowX: "auto",
    overscrollBehaviorX: "contain",
    padding: space.s1,
    scrollbarWidth: "thin",
  },
  shortcut: {
    minWidth: "var(--control-height-touch)",
    minHeight: "var(--control-height-touch)",
    fontVariantNumeric: "tabular-nums",
    borderRadius: "var(--corner-md)",
    backgroundColor: { default: colors.surface, ":hover": colors.muted },
  },
  current: {
    color: colors.primary,
    backgroundColor: colors.surfaceRaised,
    borderColor: colors.primary,
    fontWeight: "var(--font-weight-bold)",
  },
  champion: {
    marginInlineStart: space.s1,
  },
});

function canvasWidth(element: HTMLElement, logicalWidth: number) {
  return element.firstElementChild?.getBoundingClientRect().width || logicalWidth;
}

// The marker describes the visible column, never the competition's progress.
function visibleRound(element: HTMLElement, stage: PublicBracketStageLayout, width: number) {
  const scale = width / stage.width;
  const { nodeWidth } = PUBLIC_BRACKET_GEOMETRY;
  const middle = (element.scrollLeft + element.clientWidth / 2) / scale;
  const active = document.activeElement;
  if (active instanceof HTMLElement && element.contains(active) && active.dataset.round) {
    const card = active.getBoundingClientRect();
    const viewport = element.getBoundingClientRect();
    if (card.left >= viewport.left && card.right <= viewport.right) return active.dataset.round;
  }
  // Multiple columns can fit side by side on wide screens.
  if (element.clientWidth >= nodeWidth * 2 * scale) return "";
  if (stage.champion && element.scrollLeft + element.clientWidth >= width - 1) return "champion";
  const column = stage.columns.find(({ x }) => middle >= x && middle <= x + nodeWidth);
  return column ? String(column.round.number) : "";
}

export function focusBracketItem(item: HTMLElement | null | undefined) {
  if (!item) return;
  item.focus({ preventScroll: true });
  item.scrollIntoView({ block: "center", inline: "center" });
}

export function BracketViewport({
  children,
  onBackToSummary,
  stage,
  teamName,
  targetX,
}: {
  readonly children: ReactNode;
  readonly onBackToSummary?: () => void;
  readonly stage: PublicBracketStageLayout;
  readonly teamName: string | null;
  readonly targetX?: number;
}) {
  const { t } = useI18n();
  const scroller = useRef<HTMLDivElement>(null);
  const shortcuts = useRef<HTMLDivElement>(null);
  const subscribe = useCallback((measure: () => void) => {
    const element = scroller.current;
    const observer = globalThis.ResizeObserver && new ResizeObserver(measure);
    if (element) observer?.observe(element);
    if (element?.firstElementChild) observer?.observe(element.firstElementChild);
    element?.addEventListener("scroll", measure);
    element?.addEventListener("focusin", measure);
    element?.addEventListener("focusout", measure);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      element?.removeEventListener("scroll", measure);
      element?.removeEventListener("focusin", measure);
      element?.removeEventListener("focusout", measure);
      window.removeEventListener("resize", measure);
    };
  }, []);
  const current = useSyncExternalStore(
    subscribe,
    () => {
      const element = scroller.current;
      if (!element?.clientWidth) return null;
      const width = canvasWidth(element, stage.width);
      if (width <= element.clientWidth && element.clientHeight <= window.innerHeight) return null;
      return visibleRound(element, stage, width);
    },
    () => null,
  );
  const strip = useActivePortalTab<HTMLDivElement>(current ?? "hidden");

  useExternalSync(() => {
    const element = scroller.current;
    if (!element || !element.clientWidth) return;
    element.scrollLeft =
      targetX === undefined
        ? 0
        : (targetX + PUBLIC_BRACKET_GEOMETRY.nodeWidth / 2) *
            (canvasWidth(element, stage.width) / stage.width) -
          element.clientWidth / 2;
  }, [targetX, teamName, stage.width]);

  function jump(target: number | "champion") {
    const selector = `[data-round="${target}"]`;
    const card =
      scroller.current?.querySelector<HTMLElement>(`${selector}[data-followed]`) ??
      scroller.current?.querySelector<HTMLElement>(selector);
    focusBracketItem(card);
  }

  const stageLabel = t(`portal.bracket.stage.${stage.kind}`);
  const backLabel =
    teamName && onBackToSummary ? t("portal.bracket.back", { team: teamName }) : null;
  return (
    <>
      {current !== null && (stage.columns.length > 1 || stage.champion || backLabel) ? (
        <div
          ref={shortcuts}
          role="group"
          aria-label={`${t("portal.bracket.rounds")} · ${stageLabel}`}
          {...applyStyles(styles.shortcuts)}
        >
          {backLabel ? (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className={styles.shortcut}
              aria-label={backLabel}
              title={backLabel}
              onClick={onBackToSummary}
            >
              <ArrowUpIcon aria-hidden="true" size={18} />
            </Button>
          ) : (
            <Caption as="span">{t("portal.bracket.rounds")}</Caption>
          )}
          <div ref={strip} {...applyStyles(styles.numbers)}>
            {stage.columns.map(({ round }) => (
              <Button
                key={round.number}
                type="button"
                size="icon"
                variant="ghost"
                className={[styles.shortcut, current === String(round.number) && styles.current]}
                aria-current={current === String(round.number) ? "location" : undefined}
                aria-label={t("portal.bracket.jump", { round: round.number })}
                onClick={() => jump(round.number)}
              >
                {round.number}
              </Button>
            ))}
          </div>
          {stage.champion ? (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className={[
                styles.shortcut,
                styles.champion,
                current === "champion" && styles.current,
              ]}
              aria-current={current === "champion" ? "location" : undefined}
              aria-label={t("bracket.champion.title")}
              onClick={() => jump("champion")}
            >
              <TrophyIcon aria-hidden="true" size={18} />
            </Button>
          ) : null}
        </div>
      ) : null}
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <div
        ref={scroller}
        aria-label={t("bracket.canvasLabel", { stage: stageLabel })}
        role="region"
        onKeyDown={(event) => {
          if (event.key !== "Escape" || event.defaultPrevented) return;
          const shortcut =
            shortcuts.current?.querySelector<HTMLButtonElement>("button[aria-current]");
          if (shortcut) shortcut.focus();
          else onBackToSummary?.();
        }}
        tabIndex={0}
        {...applyStyles(bracketStyles.scroller)}
      >
        {children}
      </div>
    </>
  );
}
