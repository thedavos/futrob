"use client";
import { rounds } from "./competition-encounters-rounds.styles.ts";

import { CaretDownIcon, CaretUpIcon, ClockIcon, SoccerBallIcon } from "@phosphor-icons/react";
import {
  applyStyles,
  Badge,
  Button,
  Heading,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  typography,
} from "@futrob/ui";
import { StatusBadge } from "@/shared/presentation/status/status-badge.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { encounterRoundLabel } from "./competition-encounters-labels.ts";
import {
  orderedEncounterRounds,
  type CompetitionEncountersFilters,
  type EncounterRoundGroup,
} from "./competition-encounters-model.ts";
import {
  EncounterRow,
  encounterFormatLabel,
  type EncounterRowContext,
} from "./competition-encounters-rows.tsx";

type RoundProps = EncounterRowContext & {
  readonly filters: CompetitionEncountersFilters;
  readonly groups: readonly EncounterRoundGroup[];
  readonly withStage: boolean;
};

function RoundProgress({ group }: { readonly group: EncounterRoundGroup }) {
  const { t } = useI18n();
  const { awaitingCount, officialCount: official, encounters } = group;
  const total = encounters.length;
  if (awaitingCount) {
    return (
      <StatusBadge
        appearance="inline"
        domain="encounter"
        status="awaiting_result"
        label={t("encounters.manage.awaiting", { count: awaitingCount })}
      />
    );
  }
  if (official === total) {
    return (
      <StatusBadge
        appearance="inline"
        domain="encounter"
        status="official"
        label={t("encounters.list.roundProgress.official", { official, total })}
      />
    );
  }
  if (official) {
    return (
      <Badge appearance="inline">
        {t("encounters.list.roundProgress.partial", { official, total })}
      </Badge>
    );
  }
  return (
    <StatusBadge
      appearance="inline"
      domain="encounter"
      status="scheduled"
      label={t("encounters.list.roundProgress.scheduled")}
    />
  );
}

export function EncounterRounds({ filters, groups, ...context }: RoundProps) {
  const { t } = useI18n();
  const order = filters.order ?? "pending";
  const options = [
    { value: "pending", label: t("encounters.manage.pending") },
    { value: "oldest", label: t("encounters.manage.oldest") },
    { value: "newest", label: t("encounters.manage.newest") },
  ];
  const sorted = orderedEncounterRounds(groups, filters.order);
  const first = groups[0]?.encounters[0];
  const uniform =
    first &&
    groups.every((group) =>
      group.encounters.every(
        (item) =>
          item.officialMatchCount === first.officialMatchCount &&
          item.resolutionMode === first.resolutionMode,
      ),
    );
  const keys = sorted.map((group) => group.round.key);
  const selected = filters.openRounds === "all" ? keys : filters.openRounds;
  const available = new Set(keys);
  const expanded = new Set(selected?.filter((key) => available.has(key)));
  if (!selected || (selected.length && !expanded.size)) expanded.add(keys[0]!);
  const allOpen = expanded.size === keys.length;
  const setExpanded = (next: Set<string>) =>
    context.onFiltersChange({
      ...filters,
      openRounds: next.size === keys.length ? "all" : [...next],
    });
  const { withStage, ...rowContext } = context;
  return (
    <div>
      <div {...applyStyles(rounds.roundToolbar)}>
        <Heading as="h2" className={[typography.title, rounds.grow]}>
          {t("encounters.manage.byRound")}
        </Heading>
        <Select
          items={options}
          value={order}
          onValueChange={(value) => {
            context.onFiltersChange({
              ...filters,
              openRounds: undefined,
              order: value === "oldest" || value === "newest" ? value : undefined,
            });
          }}
        >
          <SelectTrigger dense aria-label={t("encounters.manage.order")} className={rounds.select}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {options.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {groups.length > 1 && (
          <Button
            dense
            variant="ghost"
            className={[rounds.desktop, rounds.selected]}
            onClick={() => setExpanded(new Set(allOpen ? [] : keys))}
          >
            {allOpen ? t("encounters.manage.collapse") : t("encounters.manage.expand")}
          </Button>
        )}
      </div>
      {sorted.map((group) => {
        const { round, encounters } = group;
        const open = expanded.has(round.key);
        const label = encounterRoundLabel(round, withStage, t);
        const shortLabel = encounterRoundLabel({ ...round, total: null }, withStage, t);
        const start = new Date(group.firstKickoffIso);
        const date = group.spansMultipleDays
          ? context.dateFormat.formatRange(start, new Date(group.lastKickoffIso))
          : context.dateFormat.format(start);
        const Caret = open ? CaretUpIcon : CaretDownIcon;
        return (
          <section key={round.key} {...applyStyles(rounds.roundSection)}>
            <h3 aria-label={label} {...applyStyles(rounds.heading)}>
              <button
                type="button"
                aria-expanded={open}
                {...applyStyles(rounds.roundButton, rounds.interactive)}
                onClick={() => {
                  const next = new Set(expanded);
                  if (open) next.delete(round.key);
                  else next.add(round.key);
                  setExpanded(next);
                }}
              >
                <span {...applyStyles(rounds.roundInfo)}>
                  <span {...applyStyles(typography.subtitle, rounds.roundTitle)}>{shortLabel}</span>
                  <span {...applyStyles(typography.caption, rounds.muted)}>{date}</span>
                </span>
                <span {...applyStyles(typography.label, rounds.inline, rounds.muted)}>
                  <RoundProgress group={group} />
                  <Caret size={14} aria-hidden />
                </span>
              </button>
            </h3>
            {open && (
              <ol aria-label={label} {...applyStyles(rounds.list)}>
                {encounters.map((encounter) => (
                  <li key={encounter.encounterId} {...applyStyles(rounds.listItem)}>
                    <EncounterRow
                      {...rowContext}
                      showFormat={!uniform}
                      encounter={encounter}
                      roundLabel={label}
                      showDate={group.spansMultipleDays}
                    />
                  </li>
                ))}
              </ol>
            )}
          </section>
        );
      })}
      <footer {...applyStyles(typography.caption, rounds.footer)}>
        <span {...applyStyles(rounds.inline)}>
          <ClockIcon aria-hidden size={14} />
          {t("encounters.list.timeZone", { zone: context.timeZone })}
        </span>
        {uniform && (
          <span {...applyStyles(rounds.inline)}>
            <SoccerBallIcon aria-hidden size={14} />
            {encounterFormatLabel(first, t)}
          </span>
        )}
      </footer>
    </div>
  );
}
