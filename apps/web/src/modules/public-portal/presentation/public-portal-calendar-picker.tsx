import { useRef, useState, type KeyboardEvent, type RefObject } from "react";
import {
  CalendarDotsIcon,
  CaretDownIcon,
  CaretLeftIcon,
  CaretRightIcon,
  CheckIcon,
} from "@phosphor-icons/react";
import {
  applyStyles,
  Caption,
  Popover,
  PopoverContent,
  PopoverTrigger,
  typography,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import type { CalendarDayGroup, CalendarRound } from "./public-portal-model.ts";
import type { Destination } from "./public-portal-group-navigation.tsx";
import { groupNavigationStyles as styles } from "./public-portal-group-navigation.styles.ts";

const PAGE_SIZE = 30;
const MAX_COLUMNS = 5;

type DayDestination = CalendarDayGroup & Destination;
type RoundDestination = CalendarRound & Destination;

export type CalendarSections =
  | { readonly kind: "rounds"; readonly groups: readonly RoundDestination[] }
  | {
      readonly kind: "agenda";
      readonly groups: readonly DayDestination[];
      readonly timeZone: string;
    };

interface PickerPageProps {
  readonly index: number;
  readonly initialFocus: RefObject<HTMLAnchorElement | null>;
  readonly onJump: (event: React.MouseEvent<HTMLAnchorElement>) => void;
}

// Measure on vertical navigation so resizing an open grid never leaves a stale step.
function rowStep(links: HTMLCollection, columns: number) {
  const first = links.item(0);
  if (!(first instanceof HTMLElement)) return columns;
  for (let i = 1; i < columns; i++) {
    const cell = links.item(i);
    if (cell instanceof HTMLElement && cell.offsetTop !== first.offsetTop) return i;
  }
  return columns;
}

function moveFocus(event: KeyboardEvent<HTMLAnchorElement>, index: number, columns: number) {
  const links = event.currentTarget.parentElement?.children;
  if (!links || event.altKey || event.ctrlKey || event.metaKey) return;
  let next: number;
  switch (event.key) {
    case "ArrowRight":
      if (columns === 1) return;
      next = index + 1;
      break;
    case "ArrowLeft":
      if (columns === 1) return;
      next = index - 1;
      break;
    case "ArrowUp":
      next = index - rowStep(links, columns);
      break;
    case "ArrowDown":
      next = index + rowStep(links, columns);
      break;
    case "Home":
      next = 0;
      break;
    case "End":
      next = links.length - 1;
      break;
    default:
      return;
  }
  event.preventDefault();
  const link = links.item(next);
  if (link instanceof HTMLAnchorElement) link.focus();
}

function PageHeader({
  label,
  month = false,
  previousLabel,
  nextLabel,
  previous,
  next,
}: {
  readonly label: string;
  readonly month?: boolean;
  readonly previousLabel: string;
  readonly nextLabel: string;
  readonly previous?: () => void;
  readonly next?: () => void;
}) {
  return (
    <div {...applyStyles(styles.blockHeader)}>
      {previous || next ? (
        <button
          type="button"
          aria-label={previousLabel}
          aria-disabled={!previous}
          onClick={previous}
          {...applyStyles(styles.step, styles.blockStep)}
        >
          <span {...applyStyles(month && styles.stepIcon)}>
            <CaretLeftIcon aria-hidden="true" size={16} />
          </span>
        </button>
      ) : null}
      <span
        role="status"
        aria-atomic="true"
        {...applyStyles(
          month ? typography.body : typography.caption,
          styles.pageLabel,
          month && styles.monthText,
        )}
      >
        {label}
      </span>
      {previous || next ? (
        <button
          type="button"
          aria-label={nextLabel}
          aria-disabled={!next}
          onClick={next}
          {...applyStyles(styles.step, styles.blockStep)}
        >
          <span {...applyStyles(month && styles.stepIcon)}>
            <CaretRightIcon aria-hidden="true" size={16} />
          </span>
        </button>
      ) : null}
    </div>
  );
}

function RoundGrid({
  rounds,
  index,
  initialFocus,
  onJump,
}: PickerPageProps & { readonly rounds: readonly RoundDestination[] }) {
  const { t } = useI18n();
  const [page, setPage] = useState(Math.floor(index / PAGE_SIZE));
  const start = page * PAGE_SIZE;
  const visible = rounds.slice(start, start + PAGE_SIZE);
  // A number alone cannot distinguish the league from the knockout stage.
  const repeated = new Set(rounds.map((round) => round.roundNumber)).size < rounds.length;
  const first = visible[0];
  const last = visible.at(-1);
  if (!first || !last) return null;
  const hasPrevious = start > 0;
  const hasNext = start + PAGE_SIZE < rounds.length;
  return (
    <>
      {rounds.length > PAGE_SIZE ? (
        <PageHeader
          label={
            first === last
              ? first.title
              : repeated
                ? `${first.title} – ${last.title}`
                : t("portal.calendar.roundRange", {
                    first: first.roundNumber,
                    last: last.roundNumber,
                  })
          }
          previousLabel={t("portal.calendar.previousBlock")}
          nextLabel={t("portal.calendar.nextBlock")}
          previous={hasPrevious ? () => setPage(page - 1) : undefined}
          next={hasNext ? () => setPage(page + 1) : undefined}
        />
      ) : null}
      <div {...applyStyles(!repeated && styles.roundGrid)}>
        {visible.map((round, offset) => {
          const selected = start + offset === index;
          return (
            <a
              key={round.id}
              ref={selected ? initialFocus : undefined}
              href={`#${round.id}`}
              aria-label={round.title}
              aria-current={selected ? "location" : undefined}
              onKeyDown={(event) => moveFocus(event, offset, repeated ? 1 : MAX_COLUMNS)}
              onClick={onJump}
              {...applyStyles(
                typography.label,
                repeated ? styles.dayRow : styles.roundCell,
                selected && styles.currentRound,
              )}
            >
              {repeated ? round.title : round.roundNumber}
            </a>
          );
        })}
      </div>
    </>
  );
}

// Returning to a long month leaves focus on its arrow. Reveal the selected
// row within the list without moving focus or scrolling the calendar behind it.
function revealSelectedDay(list: HTMLDivElement | null) {
  const selected = list?.querySelector<HTMLElement>('[aria-current="location"]');
  if (list && selected && list.scrollHeight > list.clientHeight) {
    list.scrollTop = selected.offsetTop - (list.clientHeight - selected.offsetHeight) / 2;
  }
}

// The visible dates are sorted in tournament time. Step directly to a neighbouring
// date outside the displayed month, even when filters leave gaps of several months.
function MonthList({
  days,
  timeZone,
  index,
  initialFocus,
  onJump,
}: PickerPageProps & {
  readonly days: readonly DayDestination[];
  readonly timeZone: string;
}) {
  const { locale, t } = useI18n();
  const [anchor, setAnchor] = useState(index);
  const day = days[anchor];
  if (!day) return null;
  const month = day.dateKey.slice(0, 7);
  let start = anchor;
  let end = anchor + 1;
  while (days[start - 1]?.dateKey.startsWith(month)) start--;
  while (days[end]?.dateKey.startsWith(month)) end++;
  const monthFormat = getDateTimeFormat(locale, { month: "long", year: "numeric", timeZone });
  const weekdayFormat = getDateTimeFormat(locale, { weekday: "long", timeZone });
  const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
  return (
    <>
      <PageHeader
        month
        label={capitalize(monthFormat.format(new Date(day.firstIso)))}
        previousLabel={t("portal.calendar.previousMonth")}
        nextLabel={t("portal.calendar.nextMonth")}
        previous={start > 0 ? () => setAnchor(start - 1) : undefined}
        next={end < days.length ? () => setAnchor(end) : undefined}
      />
      <div key={month} ref={revealSelectedDay} {...applyStyles(styles.dayList)}>
        {days.slice(start, end).map((date, offset) => {
          const selected = start + offset === index;
          const count = date.entries.length;
          const matches = t("portal.calendar.summary", { shown: count, total: count });
          const Icon = selected ? CheckIcon : CaretRightIcon;
          return (
            <a
              key={date.id}
              href={`#${date.id}`}
              ref={selected ? initialFocus : undefined}
              aria-label={`${date.title} · ${matches}`}
              aria-current={selected ? "location" : undefined}
              onClick={onJump}
              onKeyDown={(event) => moveFocus(event, offset, 1)}
              {...applyStyles(
                typography.body,
                styles.monthText,
                styles.dayRow,
                selected && styles.selectedDay,
              )}
            >
              <span {...applyStyles(styles.dayNumber)}>{Number(date.dateKey.slice(-2))}</span>
              {capitalize(weekdayFormat.format(new Date(date.firstIso)))}
              <Caption className={styles.dayCount}>{matches}</Caption>
              <Icon aria-hidden="true" size={16} />
            </a>
          );
        })}
      </div>
    </>
  );
}

// Keep page state inside the lazy popup. Each opening starts at the tapped heading.
export function CalendarPicker({
  sections,
  index,
}: {
  readonly sections: CalendarSections;
  readonly index: number;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const initialFocus = useRef<HTMLAnchorElement>(null);
  const jumping = useRef(false);
  const current = sections.groups[index];
  if (!current) return null;
  const label = t(
    sections.kind === "rounds" ? "portal.calendar.chooseRound" : "portal.calendar.chooseDay",
  );
  const pageProps: PickerPageProps = {
    index,
    initialFocus,
    onJump(event) {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      jumping.current = true;
      setOpen(false);
    },
  };
  return (
    <Popover
      mobileSheet
      open={open}
      onOpenChange={(next) => {
        if (next) jumping.current = false;
        setOpen(next);
      }}
    >
      <PopoverTrigger aria-label={current.title} title={label} {...applyStyles(styles.picker)}>
        {current.shortTitle ?? current.title}
        <CaretDownIcon aria-hidden="true" size={14} {...applyStyles(styles.caret)} />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={label}
        header={{
          title: label,
          icon: <CalendarDotsIcon size={18} aria-hidden />,
          closeLabel: t("common.close"),
        }}
        bodyClassName={[styles.calendarPopup, sections.kind === "agenda" && styles.dayPopup]}
        className={[
          sections.kind === "rounds" &&
            sections.groups.length < MAX_COLUMNS &&
            styles.shortPopup(sections.groups.length),
        ]}
        initialFocus={initialFocus}
        // Native fragment navigation focuses the heading. Only restore the trigger on dismissal.
        finalFocus={() => !jumping.current}
      >
        {sections.kind === "rounds" ? (
          <RoundGrid rounds={sections.groups} {...pageProps} />
        ) : (
          <MonthList days={sections.groups} timeZone={sections.timeZone} {...pageProps} />
        )}
      </PopoverContent>
    </Popover>
  );
}
