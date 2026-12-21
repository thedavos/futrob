import { Fragment, useRef, useState, useSyncExternalStore, type MouseEvent } from "react";
import { useRouter } from "@tanstack/react-router";
import { flushSync } from "react-dom";
import * as stylex from "@stylexjs/stylex";
import {
  GearSixIcon,
  MonitorIcon,
  ShieldCheckIcon,
  TrashIcon,
  UserCircleIcon,
  type Icon,
} from "@phosphor-icons/react";
import {
  AdaptiveDialog,
  AdaptiveDialogContent,
  AdaptiveDialogDescription,
  AdaptiveDialogTitle,
  applyStyles,
  hasBrowserWindow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  vis,
  type AdaptiveDialogContentProps,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import {
  DirtyFormScopeProvider,
  useChildDirtyFormScope,
} from "@/shared/presentation/forms/dirty-form-guard.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { AccountChip } from "./account-chip.tsx";
import { defaultAccountAuth, type AccountAuth } from "./account-auth.ts";
import { DeleteAccountSection } from "./account-delete-section.tsx";
import { PreferencesSection } from "./preferences-section.tsx";
import { SecuritySection } from "./account-sections.tsx";
import { SessionsSection } from "./account-sessions-section.tsx";
import { ProfileContent, useProfileStates, type ProfileStates } from "./profile-content.tsx";

export const ACCOUNT_SECTIONS = [
  "profile",
  "preferences",
  "security",
  "sessions",
  "delete",
] as const;
export type AccountSection = (typeof ACCOUNT_SECTIONS)[number];

const SECTION_LABELS = {
  profile: "settings.section.profile",
  preferences: "settings.section.preferences",
  security: "settings.section.security",
  sessions: "settings.section.sessions",
  delete: "settings.section.delete",
} as const satisfies Record<AccountSection, string>;

const SECTION_ICONS = {
  profile: UserCircleIcon,
  preferences: GearSixIcon,
  security: ShieldCheckIcon,
  sessions: MonitorIcon,
  delete: TrashIcon,
} as const satisfies Record<AccountSection, Icon>;

/** Rail groups, in reading order; together they list every section once. */
const SECTION_GROUPS = [
  { label: "settings.group.personal", sections: ["profile", "preferences"] },
  { label: "settings.group.access", sections: ["security", "sessions"] },
  { label: "settings.group.danger", sections: ["delete"] },
] as const satisfies readonly {
  readonly label: string;
  readonly sections: readonly AccountSection[];
}[];

const WIDE_QUERY = "(min-width: 48rem)";

function subscribeWide(onChange: () => void) {
  if (!hasBrowserWindow()) return () => undefined;
  const list = window.matchMedia(WIDE_QUERY);
  list.addEventListener("change", onChange);
  return () => list.removeEventListener("change", onChange);
}

/**
 * Arrow keys follow the layout: up and down in the rail from `md`, left and right in the
 * tabs below it. Keep the selected mobile tab in view without moving keyboard focus.
 */
function useWideLayout(): boolean {
  return useSyncExternalStore(
    subscribeWide,
    () => (hasBrowserWindow() ? window.matchMedia(WIDE_QUERY).matches : true),
    () => true,
  );
}

const styles = stylex.create({
  popup: {
    maxWidth: { default: "none", [media.md]: "min(52rem, calc(100vw - 2rem))" },
    // A fixed height keeps the frame still while sections of different lengths swap.
    height: { default: "85dvh", [media.md]: "min(40rem, calc(100dvh - 2rem))" },
    overflow: "hidden",
  },
  layout: {
    backgroundColor: colors.background,
    display: "grid",
    flexGrow: 1,
    minHeight: 0,
    gap: 0,
    gridTemplateColumns: { default: "minmax(0, 1fr)", [media.md]: "15rem minmax(0, 1fr)" },
    gridTemplateRows: {
      default: "auto auto minmax(0, 1fr)",
      [media.md]: "auto minmax(0, 1fr) auto",
    },
    gridTemplateAreas: {
      default: '"header" "nav" "body"',
      [media.md]: '"nav header" "nav body" "chip body"',
    },
  },
  header: {
    gridArea: "header",
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "0.5rem",
    minWidth: 0,
    // Centred on the popup's close button: 16px + 44px / 2 below the handle, 12px + 44px / 2 from md.
    boxSizing: "border-box",
    minHeight: { default: "3.25rem", [media.md]: "4.25rem" },
    paddingBlock: "0.25rem",
    paddingInlineStart: { default: "1.25rem", [media.md]: "1.5rem" },
    // Room for the close button the popup places in this corner.
    paddingInlineEnd: "4rem",
    borderBottomWidth: { default: 0, [media.md]: 1 },
    borderBottomStyle: "solid",
    borderBottomColor: colors.borderSubtle,
    fontSize: "0.9375rem",
    lineHeight: "1.5rem",
  },
  crumbRoot: {
    fontSize: "inherit",
    lineHeight: "inherit",
    fontWeight: 500,
    letterSpacing: "normal",
    color: colors.mutedForeground,
  },
  crumbSeparator: { color: colors.mutedForeground },
  crumbCurrent: { fontWeight: 600, color: colors.foreground },
  nav: {
    gridArea: "nav",
    flexDirection: { default: "row", [media.md]: "column" },
    alignItems: { default: "stretch", [media.md]: "stretch" },
    gap: { default: "0.25rem", [media.md]: "0.125rem" },
    minHeight: { default: "var(--control-height-touch)", [media.md]: 0 },
    overflowX: { default: "auto", [media.md]: "visible" },
    overflowY: { default: "hidden", [media.md]: "auto" },
    scrollbarWidth: "none",
    paddingInline: { default: "0.75rem", [media.md]: "0.75rem" },
    paddingTop: { default: 0, [media.md]: "1rem" },
    paddingBottom: { default: 0, [media.md]: "0.75rem" },
    backgroundColor: { default: "transparent", [media.md]: colors.sidebar },
    color: { default: colors.mutedForeground, [media.md]: colors.sidebarForeground },
    borderBottomWidth: { default: 1, [media.md]: 0 },
    borderBottomStyle: "solid",
    borderBottomColor: colors.borderSubtle,
    borderInlineEndWidth: { default: 0, [media.md]: 1 },
    borderInlineEndStyle: "solid",
    borderInlineEndColor: colors.sidebarBorder,
  },
  groupLabel: {
    display: { default: "none", [media.md]: "block" },
    paddingInline: "0.75rem",
    paddingTop: { default: "0.75rem", ":first-child": 0 },
    paddingBottom: "0.25rem",
    fontSize: "0.75rem",
    lineHeight: "1rem",
    fontWeight: 500,
    color: colors.mutedForeground,
  },
  trigger: {
    position: "relative",
    justifyContent: "flex-start",
    gap: "0.625rem",
    minHeight: {
      default: "var(--control-height-touch)",
      [media.md]: "var(--control-height-dense)",
    },
    paddingInline: "0.75rem",
    borderRadius: { default: 0, [media.md]: "var(--corner-md)" },
    // Below md the active tab is underlined; in the rail it gets a lime bar at its start.
    borderBottomWidth: { default: 2, [media.md]: 0 },
    borderBottomColor: {
      default: "transparent",
      ":is([data-active])": { default: colors.primary, [media.md]: "transparent" },
    },
    borderInlineStartWidth: { default: 0, [media.md]: 2 },
    borderInlineStartStyle: "solid",
    borderInlineStartColor: {
      default: "transparent",
      ":is([data-active])": { default: "transparent", [media.md]: colors.primary },
    },
    backgroundColor: {
      default: "transparent",
      ":hover": { default: "transparent", [media.md]: colors.surfaceRaised },
      ":is([data-active])": { default: "transparent", [media.md]: colors.surfaceRaised },
    },
  },
  triggerIcon: { width: "1.125rem", height: "1.125rem", flexShrink: 0 },
  chip: {
    gridArea: "chip",
    display: { default: "none", [media.md]: "flex" },
  },
  body: {
    gridArea: "body",
    minHeight: 0,
    minWidth: 0,
    overflowY: "auto",
    overscrollBehavior: "contain",
    padding: { default: "1.25rem", [media.md]: "1.5rem" },
  },
  panel: {
    // Inactive panels stay mounted with `hidden`; keep that winning over the flex layout.
    display: { default: "flex", ":is([hidden])": "none" },
    flexDirection: "column",
    gap: "2rem",
    minWidth: 0,
    paddingTop: 0,
  },
});

function revealMobileTab(tab: HTMLElement | null) {
  if (!tab) return;
  const reveal = () => tab.scrollIntoView?.({ block: "nearest", inline: "center" });
  reveal();
  // A narrower sheet can clip the last tab without crossing the desktop breakpoint.
  if (!tab.parentElement || !globalThis.ResizeObserver) return;
  const observer = new ResizeObserver(reveal);
  observer.observe(tab.parentElement);
  return () => observer.disconnect();
}

type SettingsDialogProps = {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** Where the dialog opens: Profile or Preferences from the account menu. */
  readonly initialSection?: AccountSection;
  readonly auth?: Partial<AccountAuth>;
  readonly finalFocus?: AdaptiveDialogContentProps["finalFocus"];
  /** Runs when a Profile shortcut navigates away, before the dialog closes. */
  readonly onNavigate?: () => void;
  /** The active space, shown under the name at the foot of the rail. */
  readonly contextLabel?: string;
  /** Fixed Profile states instead of the live queries, for stories and tests. */
  readonly profile?: ProfileStates;
};

type ShortcutHandler = (event: MouseEvent<HTMLAnchorElement>) => void;

/**
 * Account: one adaptive popup for Profile, Preferences, Security, Sessions and Delete. From `md`
 * a rail lists the sections beside the open one; below it the popup is a bottom sheet with
 * scrolling tabs. Every section stays mounted, so switching keeps what was typed.
 *
 * Escape, the backdrop, the close button and a Profile shortcut all leave the popup. With an
 * unsaved name they ask first, and a shortcut only navigates once the edit is discarded.
 */
export function SettingsDialog({
  open,
  onOpenChange,
  initialSection = "preferences",
  auth: authOverrides,
  finalFocus,
  onNavigate,
  contextLabel,
  profile,
}: SettingsDialogProps) {
  const { t } = useI18n();
  const auth = { ...defaultAccountAuth, ...authOverrides };
  const scope = useChildDirtyFormScope();
  const router = useRouter({ warn: false });
  const leave = () => {
    onNavigate?.();
    onOpenChange(false);
  };
  const followShortcut: ShortcutHandler = (event) => {
    // The router leaves modified clicks to the browser. Keep both overlays and drafts intact.
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    if (!scope.isDirty()) {
      leave();
      return;
    }
    // Closing first would unmount the editor and its guard, so the draft would vanish unasked.
    event.preventDefault();
    const href = event.currentTarget.getAttribute("href");
    // Another page also leaves the page's own forms behind: one question covers all of them.
    const afterDiscard =
      href && router && leavesPage(href, router.state.location.pathname)
        ? scope.store.afterDiscardAll
        : scope.afterDiscard;
    afterDiscard(() => {
      leave();
      if (href && router) void router.navigate({ href, ignoreBlocker: true });
    });
  };
  const shared = { auth, contextLabel, initialSection, onNavigate: followShortcut };
  return (
    <AdaptiveDialog
      onOpenChange={(next) => {
        if (next) onOpenChange(true);
        else scope.afterDiscard(() => onOpenChange(false));
      }}
      open={open}
    >
      <AdaptiveDialogContent
        className={styles.popup}
        closeLabel={t("account.close")}
        finalFocus={finalFocus}
      >
        {/* The popup unmounts on close: every section, and the Profile queries, start clean. */}
        <DirtyFormScopeProvider scope={scope}>
          {profile ? (
            <AccountPanes {...shared} profile={profile} />
          ) : (
            <ConnectedAccountPanes {...shared} />
          )}
        </DirtyFormScopeProvider>
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}

function leavesPage(href: string, pathname: string): boolean {
  return new URL(href, window.location.origin).pathname !== pathname;
}

type PanesProps = {
  readonly auth: AccountAuth;
  readonly initialSection: AccountSection;
  readonly onNavigate: ShortcutHandler;
  readonly contextLabel?: string;
};

function ConnectedAccountPanes(props: PanesProps) {
  return <AccountPanes {...props} profile={useProfileStates()} />;
}

function AccountPanes({
  auth,
  initialSection,
  onNavigate,
  contextLabel,
  profile,
}: PanesProps & { readonly profile: ProfileStates }) {
  const { t } = useI18n();
  const [section, setSection] = useState<AccountSection>(initialSection);
  const wide = useWideLayout();
  const body = useRef<HTMLDivElement>(null);
  return (
    <Tabs
      className={styles.layout}
      onValueChange={(value: AccountSection) => {
        flushSync(() => setSection(value));
        // Arrow keys only move between sections; choosing one hands focus to its panel.
        // The outgoing panel can still be visible during its exit transition.
        body.current?.querySelector<HTMLElement>('[role="tabpanel"]:not([inert])')?.focus();
      }}
      orientation={wide ? "vertical" : "horizontal"}
      value={section}
    >
      <div {...applyStyles(styles.header)}>
        <AdaptiveDialogTitle className={styles.crumbRoot}>
          {t("settings.title")}
        </AdaptiveDialogTitle>
        <span aria-hidden="true" {...applyStyles(styles.crumbSeparator)}>
          /
        </span>
        <span {...applyStyles(styles.crumbCurrent)}>{t(SECTION_LABELS[section])}</span>
        <AdaptiveDialogDescription className={vis.srOnly}>
          {t("settings.description")}
        </AdaptiveDialogDescription>
      </div>
      <TabsList aria-label={t("settings.sections")} className={styles.nav}>
        {SECTION_GROUPS.map((group) => (
          <Fragment key={group.label}>
            {/* Visual grouping only: the tab names already say where each one leads. */}
            <span aria-hidden="true" {...applyStyles(styles.groupLabel)}>
              {t(group.label)}
            </span>
            {group.sections.map((id) => {
              const SectionIcon = SECTION_ICONS[id];
              const icon = applyStyles(styles.triggerIcon);
              return (
                <TabsTrigger
                  className={styles.trigger}
                  key={id}
                  value={id}
                  ref={!wide && section === id ? revealMobileTab : undefined}
                >
                  <SectionIcon aria-hidden className={icon.className} style={icon.style} />
                  {t(SECTION_LABELS[id])}
                </TabsTrigger>
              );
            })}
          </Fragment>
        ))}
      </TabsList>
      <AccountChip
        className={styles.chip}
        contextLabel={contextLabel}
        identity={profile.identity}
      />
      <div ref={body} {...applyStyles(styles.body)}>
        <TabsContent className={styles.panel} keepMounted value="profile">
          <ProfileContent {...profile} headingLevel="h3" onNavigate={onNavigate} />
        </TabsContent>
        <TabsContent className={styles.panel} keepMounted value="preferences">
          <PreferencesSection />
        </TabsContent>
        <TabsContent className={styles.panel} keepMounted value="security">
          <SecuritySection active={section === "security"} auth={auth} />
        </TabsContent>
        <TabsContent className={styles.panel} keepMounted value="sessions">
          <SessionsSection active={section === "sessions"} auth={auth} />
        </TabsContent>
        <TabsContent className={styles.panel} keepMounted value="delete">
          <DeleteAccountSection active={section === "delete"} auth={auth} />
        </TabsContent>
      </div>
    </Tabs>
  );
}
