import { useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { Link, useHydrated } from "@tanstack/react-router";
import {
  BookOpenIcon,
  CalendarBlankIcon,
  CaretDownIcon,
  CaretRightIcon,
  CheckIcon,
  HouseIcon,
  RankingIcon,
  TableIcon,
  TreeStructureIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";
import type { PublicCompetitionDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Button,
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  typography,
  useExternalSync,
} from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import { colors, space } from "@futrob/ui/styles/tokens.stylex";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  PORTAL_SECTIONS,
  portalSections,
  type PortalRef,
  type PortalSection,
} from "./public-portal-model.ts";
import { layoutStyles as styles } from "./public-portal-layout.styles.ts";
import { useActivePortalTab } from "./use-active-portal-tab.ts";

const SECTION_ROUTES = {
  cover: "/$organizationSlug/$competitionKey",
  calendar: "/$organizationSlug/$competitionKey/calendar",
  standings: "/$organizationSlug/$competitionKey/standings",
  bracket: "/$organizationSlug/$competitionKey/bracket",
  teams: "/$organizationSlug/$competitionKey/teams",
  rankings: "/$organizationSlug/$competitionKey/rankings",
  rules: "/$organizationSlug/$competitionKey/rules",
} as const satisfies Record<PortalSection, string>;

const SECTION_LABELS = {
  cover: "portal.section.cover",
  calendar: "portal.section.calendar",
  standings: "portal.section.standings",
  bracket: "portal.section.bracket",
  teams: "portal.section.teams",
  rankings: "portal.section.rankings",
  rules: "portal.section.rules",
} as const satisfies Record<PortalSection, ParameterlessMessageKey>;

export const SECTION_ICONS = {
  cover: HouseIcon,
  calendar: CalendarBlankIcon,
  standings: TableIcon,
  bracket: TreeStructureIcon,
  teams: UsersThreeIcon,
  rankings: RankingIcon,
  rules: BookOpenIcon,
} as const;

/** Route path of a portal section, for links that stay inside the portal. */
export function portalSectionRoute<S extends PortalSection>(
  section: S,
): (typeof SECTION_ROUTES)[S] {
  return SECTION_ROUTES[section];
}

export function PortalNavigation({
  competition,
  portalRef,
  section,
}: {
  readonly competition?: PublicCompetitionDto;
  readonly portalRef?: PortalRef;
  readonly section: PortalSection | null;
}) {
  const { t } = useI18n();
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  const currentLink = useRef<HTMLAnchorElement>(null);
  const restoreTriggerFocus = useRef(false);
  const current = section ?? "teams";
  const tabs = competition ? portalSections(competition.format) : PORTAL_SECTIONS;
  const interactive = Boolean(hydrated && competition && portalRef);
  const tabsRef = useActivePortalTab<HTMLUListElement>(
    current,
    interactive ? "sections" : "center",
  );

  // Measure the whole row, including space currently occupied by the shortcut.
  const [overflow, setOverflow] = useState(true);
  useExternalSync(() => {
    const list = tabsRef.current;
    const row = list?.parentElement;
    if (!interactive || !list || !row || !globalThis.ResizeObserver) return;
    const observer = new ResizeObserver(() => {
      const style = getComputedStyle(row);
      const width =
        row.clientWidth - parseFloat(style.paddingInlineStart) - parseFloat(style.paddingInlineEnd);
      if (width > 0) setOverflow(list.scrollWidth > width + 1);
    });
    observer.observe(row);
    for (const item of list.children) observer.observe(item);
    return () => observer.disconnect();
  }, [interactive, tabsRef, competition?.format]);

  const CurrentIcon = SECTION_ICONS[current];
  const showNativeMenu = !hydrated && competition && portalRef && tabs.includes(current);

  function links(mode: "tabs" | "native" | "sheet") {
    const inSheet = mode === "sheet";
    return tabs.map((item) => {
      const active = item === current;
      const count = item === "teams" ? competition?.approvedTeamCount : undefined;
      const Icon = SECTION_ICONS[item];
      const label = t(SECTION_LABELS[item]);
      const tab = applyStyles(
        typography.label,
        styles.tab,
        interactive && styles.sectionTab,
        active && styles.tabActive,
      );
      return (
        <li key={item} {...applyStyles(mode === "tabs" && interactive && styles.sectionTabItem)}>
          {portalRef ? (
            <Link
              ref={inSheet && active ? currentLink : undefined}
              activeOptions={{ exact: true, includeSearch: false }}
              aria-current={active ? (section ? "page" : "location") : undefined}
              params={portalRef}
              to={portalSectionRoute(item)}
              onClick={inSheet ? () => setOpen(false) : undefined}
              {...(mode === "tabs"
                ? tab
                : applyStyles(
                    inSheet ? typography.body : typography.label,
                    styles.sectionLink,
                    mode === "native" && native.link,
                    active && styles.sectionCurrent,
                  ))}
            >
              {inSheet ? (
                <Icon aria-hidden="true" size={20} />
              ) : mode === "tabs" ? (
                <Icon aria-hidden size={16} {...applyStyles(styles.tabIcon)} />
              ) : null}
              <span>{label}</span>
              {count ? (
                <span
                  aria-hidden="true"
                  {...applyStyles(
                    styles.tabCount,
                    inSheet && styles.sectionCount,
                    active && styles.activeCount,
                  )}
                >
                  {count}
                </span>
              ) : null}
              {inSheet || (mode === "native" && active) ? (
                <span aria-hidden="true" {...applyStyles(styles.sectionMark)}>
                  {active ? <CheckIcon size={18} weight="bold" /> : <CaretRightIcon size={16} />}
                </span>
              ) : null}
            </Link>
          ) : (
            <span {...tab}>{label}</span>
          )}
        </li>
      );
    });
  }

  return (
    <nav aria-label={t("portal.nav.label")} {...applyStyles(styles.tabsBar)}>
      <div {...applyStyles(styles.container, styles.tabRow)}>
        <ul
          ref={tabsRef}
          // Keep the router from restoring another section's offset over the newly revealed tab.
          data-scroll-restoration-id={`portal-sections-${current}`}
          aria-label={portalRef ? undefined : t("portal.nav.label")}
          tabIndex={portalRef ? undefined : 0}
          {...applyStyles(
            styles.tabs,
            interactive && styles.sectionTabs,
            showNativeMenu && native.desktopTabs,
          )}
        >
          {links("tabs")}
        </ul>
        {showNativeMenu ? (
          <details
            ref={(menu) => {
              // Keep the picker open if someone expanded it while the scripts loaded.
              if (menu?.open) setOpen(true);
              else if (menu && menu.querySelector("summary") === document.activeElement) {
                restoreTriggerFocus.current = true;
              }
            }}
            {...applyStyles(native.menu, stylex.defaultMarker())}
          >
            <summary {...applyStyles(native.summary)}>
              <span {...applyStyles(typography.body, native.current)}>
                <CurrentIcon aria-hidden="true" size={19} {...applyStyles(native.icon)} />
                {t(SECTION_LABELS[current])}
              </span>
              <span {...applyStyles(typography.label, native.prompt)}>
                {t("portal.nav.sections")}
                <CaretDownIcon aria-hidden="true" size={16} {...applyStyles(native.caret)} />
              </span>
            </summary>
            <ul {...applyStyles(styles.sectionList, native.list)}>{links("native")}</ul>
          </details>
        ) : null}
        {hydrated && competition && portalRef && (overflow || open) ? (
          <Sheet open={open} onOpenChange={setOpen}>
            <div {...applyStyles(styles.sectionTrigger)}>
              <SheetTrigger
                ref={(trigger: HTMLElement | null) => {
                  if (trigger && restoreTriggerFocus.current) {
                    restoreTriggerFocus.current = false;
                    trigger.focus({ preventScroll: true });
                  }
                }}
                render={
                  <Button
                    aria-label={t("portal.nav.open")}
                    dense
                    className={styles.more}
                    variant="secondary"
                  />
                }
              >
                {t("common.more")} <CaretDownIcon aria-hidden size={14} />
              </SheetTrigger>
            </div>
            <SheetContent
              side="adaptive"
              closeLabel={t("common.close")}
              initialFocus={tabs.includes(current) ? currentLink : undefined}
            >
              <SheetHeader>
                <SheetTitle>{t("portal.nav.label")}</SheetTitle>
                <SheetDescription className={styles.sectionCompetition}>
                  {competition.name}
                </SheetDescription>
              </SheetHeader>
              <SheetBody className={styles.sectionBody}>
                <ul {...applyStyles(styles.sectionList)}>{links("sheet")}</ul>
              </SheetBody>
            </SheetContent>
          </Sheet>
        ) : null}
      </div>
    </nav>
  );
}

const native = stylex.create({
  desktopTabs: { display: { default: "none", [media.md]: "flex" } },
  menu: { display: { default: "block", [media.md]: "none" }, width: "100%" },
  summary: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: space.s2,
    paddingInline: "1.25rem",
    minHeight: "var(--control-height-touch)",
    cursor: "pointer",
    listStyle: "none",
    outlineOffset: { default: null, ":focus-visible": "-3px" },
    "::-webkit-details-marker": { display: "none" },
  },
  current: {
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    fontWeight: "var(--font-weight-semibold)",
    overflowWrap: "anywhere",
  },
  icon: { color: colors.primary, flexShrink: 0 },
  prompt: {
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    color: colors.mutedForeground,
    flexShrink: 0,
  },
  caret: { rotate: { default: "0deg", [stylex.when.ancestor("[open]")]: "180deg" } },
  list: {
    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    backgroundColor: colors.card,
    padding: space.s2,
    maxHeight: "50svh",
    overflowY: "auto",
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: colors.border,
  },
  link: {
    minHeight: "var(--control-height-touch)",
    gap: space.s1,
    overflowWrap: "anywhere",
  },
});
