import { useId, useRef, useState } from "react";
import { FunnelSimpleIcon, XIcon } from "@phosphor-icons/react";
import type { PublicEncounterStatusDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Button,
  Caption,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  Text,
  typography,
  vis,
} from "@futrob/ui";
import { timeZoneCity } from "@/shared/presentation/time-zone-options.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  calendarRoundId,
  calendarRoundLabel,
  type CalendarRound,
  type PortalCalendarFilters,
} from "./public-portal-model.ts";
import { calendarStyles } from "./public-portal-calendar.styles.ts";

const ALL = "all";
const STATUS_OPTIONS: readonly PublicEncounterStatusDto[] = [
  "official",
  "awaiting_result",
  "scheduled",
];

function CalendarSelect({
  items,
  value,
  placeholder,
  label,
  onChange,
}: {
  readonly items: { label: string; value: string }[];
  readonly value: string;
  readonly placeholder: string;
  readonly label: string;
  readonly onChange: (value: string) => void;
}) {
  const selected = value === items[0]?.value ? null : items.find((item) => item.value === value);
  return (
    <Select items={items} value={value} onValueChange={(next) => onChange(next ?? "")}>
      <SelectTrigger
        aria-label={label}
        title={selected?.label ?? label}
        className={[calendarStyles.filterTrigger, !!selected && calendarStyles.selected]}
      >
        <Text truncate className={calendarStyles.filterText}>
          {selected?.label ?? placeholder}
        </Text>
      </SelectTrigger>
      <SelectContent align="end" className={calendarStyles.menu}>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value} className={calendarStyles.option}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function CalendarFilters({
  teams,
  allRounds,
  activeFilters,
  shown,
  total,
  timeZone,
  onChange,
  onReset,
}: {
  readonly teams: readonly string[];
  readonly allRounds: readonly CalendarRound[];
  readonly activeFilters: PortalCalendarFilters;
  readonly shown: number;
  readonly total: number;
  readonly timeZone: string;
  readonly onChange: (patch: Partial<PortalCalendarFilters>) => void;
  readonly onReset: () => void;
}) {
  const { t } = useI18n();
  const controlsId = useId();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersToggle = useRef<HTMLButtonElement>(null);
  // The team is always visible, so only count the filters inside the mobile disclosure.
  const secondary: { key: "round" | "status"; label: string }[] = [];
  const selectedRound = allRounds.find((round) => calendarRoundId(round) === activeFilters.round);
  if (selectedRound) {
    secondary.push({
      key: "round",
      label: calendarRoundLabel(selectedRound, t),
    });
  }
  if (activeFilters.status) {
    secondary.push({ key: "status", label: t(`portal.encounter.status.${activeFilters.status}`) });
  }
  const hasActiveFilters = !!activeFilters.team || secondary.length > 0;
  const multipleRounds = allRounds.length > 1;
  const teamItems = [
    { value: "", label: t("portal.calendar.filter.allTeams") },
    ...teams.map((name) => ({ value: name, label: name })),
  ];
  const roundItems = [
    { value: ALL, label: t("portal.calendar.filter.allRounds") },
    ...allRounds.map((round) => ({
      value: calendarRoundId(round),
      label: calendarRoundLabel(round, t),
    })),
  ];
  const statusItems = [
    { value: ALL, label: t("portal.calendar.filter.allStatuses") },
    ...STATUS_OPTIONS.map((status) => ({
      value: status,
      label: t(`portal.encounter.status.${status}`),
    })),
  ];

  return (
    <>
      {teams.length > 1 ? (
        <div {...applyStyles(calendarStyles.teamSlot)}>
          <CalendarSelect
            label={t("portal.calendar.filter.team")}
            placeholder={t("fixture.filters.team")}
            items={teamItems}
            value={activeFilters.team ?? ""}
            onChange={(value) => onChange({ team: value || null })}
          />
        </div>
      ) : null}

      <div {...applyStyles(calendarStyles.metaBar)}>
        <Caption as="p" role="status">
          <span>{t("portal.calendar.summary", { shown, total })}</span>
          <span aria-hidden="true" title={timeZone}>
            {" "}
            · {timeZoneCity(timeZone)}
          </span>
          <span {...applyStyles(vis.srOnly)}>
            {" "}
            {t("portal.header.timeZone", { zone: timeZone })}
          </span>
        </Caption>
        <Button
          ref={filtersToggle}
          type="button"
          variant="ghost"
          className={calendarStyles.filtersToggle}
          aria-expanded={filtersOpen}
          aria-controls={controlsId}
          onClick={() => setFiltersOpen(!filtersOpen)}
        >
          <FunnelSimpleIcon aria-hidden="true" size={15} />
          {t(multipleRounds ? "portal.calendar.filters" : "portal.calendar.status")}
          {secondary.length > 0 ? (
            <span {...applyStyles(calendarStyles.count)}>{secondary.length}</span>
          ) : null}
        </Button>
      </div>

      <div
        id={controlsId}
        aria-label={t("fixture.filters.label")}
        role="group"
        {...applyStyles(calendarStyles.controls, !filtersOpen && calendarStyles.controlsCollapsed)}
      >
        {multipleRounds ? (
          <CalendarSelect
            label={t("portal.calendar.filter.round")}
            placeholder={t("portal.calendar.matchday")}
            items={roundItems}
            value={activeFilters.round ?? ALL}
            onChange={(value) =>
              onChange({
                round: !value || value === ALL ? null : value,
              })
            }
          />
        ) : null}
        <CalendarSelect
          label={t("portal.calendar.filter.status")}
          placeholder={t("portal.calendar.status")}
          items={statusItems}
          value={activeFilters.status ?? ALL}
          onChange={(value) =>
            onChange({
              status:
                value === "official" || value === "awaiting_result" || value === "scheduled"
                  ? value
                  : null,
            })
          }
        />
      </div>

      {hasActiveFilters ? (
        <div
          {...applyStyles(calendarStyles.actions, !secondary.length && calendarStyles.desktopOnly)}
        >
          {secondary.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              aria-label={t("filters.remove", { filter: label })}
              onClick={() => {
                onChange({ [key]: null });
                filtersToggle.current?.focus();
              }}
              {...applyStyles(calendarStyles.remove)}
            >
              <span {...applyStyles(typography.label, calendarStyles.chip)}>
                {label}
                <XIcon aria-hidden="true" size={12} />
              </span>
            </button>
          ))}
          {shown > 0 ? (
            <Button
              onClick={onReset}
              type="button"
              variant="ghost"
              className={calendarStyles.clear}
            >
              {t("portal.calendar.filter.clear")}
            </Button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
