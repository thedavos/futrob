import { useId, useRef, useState, type RefObject } from "react";
import * as stylex from "@stylexjs/stylex";
import { ArrowRightIcon, CaretDownIcon, CheckIcon, FunnelSimpleIcon } from "@phosphor-icons/react";
import {
  applyStyles,
  Caption,
  Sheet,
  SheetBody,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  Text,
  typography,
  useExternalSync,
  vis,
} from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import { colors, space } from "@futrob/ui/styles/tokens.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import type { PortalCalendar } from "./public-portal-cover.tsx";
import {
  calendarDays,
  calendarDayLabel,
  filterCalendarEntries,
  type CalendarDayGroup,
  type PortalCalendarFilters,
} from "./public-portal-model.ts";
import type { CalendarSections } from "./public-portal-calendar-picker.tsx";

type AgendaDays = Extract<CalendarSections, { kind: "agenda" }>["groups"];

// The days are chronological. Keep replacing earlier matches until reaching
// the first date on or after the visible one, for both home and away clubs.
function teamDestinations(days: readonly CalendarDayGroup[], origin: string) {
  const targets = new Map<string, CalendarDayGroup>();
  for (const day of days) {
    for (const match of day.entries) {
      for (const club of [match.homeTeamName, match.awayTeamName]) {
        const previous = targets.get(club);
        if (!previous || previous.dateKey < origin) targets.set(club, day);
      }
    }
  }
  return targets;
}

export function AgendaTeamBar({
  toolbar,
  days,
  teams,
  calendar,
  filters,
  onChange,
}: {
  readonly toolbar: RefObject<HTMLDivElement | null>;
  readonly days: AgendaDays;
  readonly teams: readonly string[];
  readonly calendar: PortalCalendar;
  readonly filters: PortalCalendarFilters;
  readonly onChange: (team: string | null) => void;
}) {
  const { locale, t } = useI18n();
  const { team } = filters;
  const descriptionId = useId();
  const [preview, setPreview] = useState<{
    origin: AgendaDays[number];
    targets: ReadonlyMap<string, CalendarDayGroup>;
  } | null>(null);
  const [pastFilters, setPastFilters] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  const current = useRef<HTMLButtonElement>(null);
  const pending = useRef<{ team: string | null; dateKey: string | undefined } | null>(null);

  useExternalSync(() => {
    const controls = toolbar.current;
    if (!controls || !globalThis.IntersectionObserver) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1);
        if (entry)
          setPastFilters(
            !entry.isIntersecting &&
              entry.boundingClientRect.bottom <= (entry.rootBounds?.top ?? 0),
          );
      },
      { rootMargin: "-46px 0px 0px" },
    );
    observer.observe(controls);
    return () => observer.disconnect();
  }, [toolbar]);

  // Restore only after the URL-backed filter (or local preview) has committed.
  useExternalSync(() => {
    const target = pending.current;
    if (!target || target.team !== team) return;
    pending.current = null;
    const day = days.find((item) => item.dateKey === target.dateKey);
    const heading = day && document.getElementById(day.id);
    if (heading) {
      heading.focus({ preventScroll: true });
      heading.scrollIntoView?.({ block: "start" });
    } else {
      toolbar.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
    }
  }, [days, team, toolbar]);

  if (!pastFilters || !days.length) return null;
  const all = t("portal.calendar.filter.allTeams");
  const label = t("portal.calendar.filter.team");

  function openPreview() {
    // A long day's heading may have scrolled away while its matches are still visible.
    const top = bar.current?.getBoundingClientRect().bottom ?? 0;
    // Near the footer the linked date cannot always scroll up to the bar.
    const linked = days.find((day) => `#${day.id}` === window.location.hash);
    const bounds = linked && document.getElementById(linked.id)?.getBoundingClientRect();
    const visible =
      bounds && bounds.bottom > top && bounds.top < window.innerHeight
        ? linked
        : (days.find((day) => {
            const section = document.getElementById(day.id)?.closest("section");
            return section && section.getBoundingClientRect().bottom > top;
          }) ?? days.at(-1));
    if (!visible) return;
    // Compute only on open, without changing the round or status restrictions.
    const available =
      team === null
        ? days
        : calendarDays(
            filterCalendarEntries(calendar.entries, { ...filters, team: null }),
            calendar.timeZone,
          );
    setPreview({ origin: visible, targets: teamDestinations(available, visible.dateKey) });
  }

  function dateHint(day: CalendarDayGroup, origin: string) {
    const label = getDateTimeFormat(locale, {
      day: "numeric",
      month: "short",
      year: day.dateKey.slice(0, 4) !== origin.slice(0, 4) ? "numeric" : undefined,
      timeZone: calendar.timeZone,
    }).format(new Date(day.firstIso));
    return { label, description: calendarDayLabel(day.firstIso, calendar.timeZone, locale) };
  }

  return (
    <div ref={bar} {...applyStyles(styles.bar)}>
      <Sheet
        onOpenChange={(open) => {
          if (open) openPreview();
        }}
        onOpenChangeComplete={(open) => {
          // Wait for scroll lock to release before moving to the selected date.
          if (!open) {
            setPreview(null);
            if (pending.current) onChange(pending.current.team);
          }
        }}
      >
        <SheetTrigger
          aria-label={`${label} · ${team ?? all}`}
          title={team ?? all}
          {...applyStyles(styles.trigger)}
        >
          <Caption as="span" className={styles.title}>
            {t("portal.calendar.views.agenda")}
          </Caption>
          <FunnelSimpleIcon aria-hidden="true" size={16} />
          <Text truncate className={styles.name}>
            {team ?? all}
          </Text>
          <CaretDownIcon aria-hidden="true" size={14} />
        </SheetTrigger>
        <SheetContent
          side="adaptive"
          initialFocus={current}
          finalFocus={() => !pending.current}
          closeLabel={t("common.close")}
        >
          <SheetHeader>
            <SheetTitle>{label}</SheetTitle>
            {preview ? (
              <SheetDescription>
                {[
                  preview.origin.shortTitle ?? preview.origin.title,
                  filters.round !== null && t("portal.calendar.round", { round: filters.round }),
                  filters.status && t(`portal.encounter.status.${filters.status}`),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </SheetDescription>
            ) : null}
          </SheetHeader>
          <SheetBody className={styles.body}>
            {preview &&
              [null, ...teams].map((name, index) => {
                const selected = name === team;
                const day = name === null ? preview.origin : preview.targets.get(name);
                const hint =
                  day && day.dateKey !== preview.origin.dateKey
                    ? dateHint(day, preview.origin.dateKey)
                    : null;
                const description = day ? hint?.description : t("portal.calendar.noTeamMatches");
                const id = `${descriptionId}-${index}`;
                return (
                  <SheetClose
                    key={name ?? ""}
                    ref={selected ? current : undefined}
                    aria-pressed={selected}
                    aria-label={name ?? all}
                    aria-describedby={description ? id : undefined}
                    onClick={() => {
                      if (!selected) {
                        pending.current = { team: name, dateKey: day?.dateKey };
                      }
                    }}
                    {...applyStyles(typography.body, styles.option, selected && styles.selected)}
                  >
                    {name ? (
                      <ClubCrestAvatar name={name} imageUrl={null} className={styles.crest} />
                    ) : null}
                    <span {...applyStyles(styles.clubName)}>{name ?? all}</span>
                    {description ? (
                      <>
                        <span id={id} {...applyStyles(vis.srOnly)}>
                          {description}
                        </span>
                        <Caption as="span" aria-hidden="true" className={styles.hint}>
                          {hint ? <ArrowRightIcon size={14} /> : null}
                          {hint?.label ?? description}
                        </Caption>
                      </>
                    ) : null}
                    {selected ? (
                      <CheckIcon size={16} aria-hidden="true" {...applyStyles(styles.check)} />
                    ) : null}
                  </SheetClose>
                );
              })}
          </SheetBody>
        </SheetContent>
      </Sheet>
    </div>
  );
}

const styles = stylex.create({
  bar: {
    position: "sticky",
    top: "calc(var(--control-height-touch) + 2px)",
    zIndex: 9,
    marginInline: { default: "-1.25rem", [media.sm]: 0 },
    marginBottom: "calc(-1 * var(--control-height-touch))",
    flexShrink: 0,
    minWidth: 0,
    backgroundColor: colors.sidebar,
    boxShadow: `inset 0 -1px 0 ${colors.border}`,
  },
  trigger: {
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    width: "100%",
    minHeight: "var(--control-height-touch)",
    color: colors.primary,
    backgroundColor: { default: "transparent", ":hover": colors.surface },
    borderWidth: 0,
    paddingInline: { default: space.s5, [media.sm]: space.s3 },
    cursor: "pointer",
    outlineOffset: "-3px",
  },
  title: { marginInlineEnd: "auto", flexShrink: 0 },
  name: {
    fontWeight: "var(--font-weight-semibold)",
    fontSize: "var(--text-sm)",
    color: "inherit",
    minWidth: 0,
  },
  body: { padding: space.s3, flexBasis: "auto", minHeight: 0 },
  option: {
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    textAlign: "start",
    width: "100%",
    minHeight: "var(--control-height-touch)",
    paddingInline: space.s3,
    color: colors.foreground,
    backgroundColor: { default: "transparent", ":hover": colors.surface },
    borderWidth: 0,
    borderRadius: "var(--corner-md)",
    cursor: "pointer",
    overflowWrap: "anywhere",
  },
  selected: {
    backgroundColor: colors.accent,
    color: colors.primary,
    fontWeight: "var(--font-weight-semibold)",
  },
  crest: { width: "1.5rem", height: "1.5rem", backgroundColor: colors.surface },
  clubName: { minWidth: 0 },
  hint: {
    display: "inline-flex",
    alignItems: "center",
    gap: space.s1,
    flexShrink: 0,
    marginInlineStart: "auto",
    fontVariantNumeric: "tabular-nums",
  },
  check: { marginInlineStart: "auto", flexShrink: 0 },
});
