import { OptionSelect } from "@/shared/presentation/option-select.tsx";
import { useId, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { CaretDownIcon, CaretUpIcon, TrophyIcon } from "@phosphor-icons/react";
import { applyStyles, Button, Caption, typography } from "@futrob/ui";
import { colors, space } from "@futrob/ui/styles/tokens.stylex";
import type { ActivityEntryDto, CompetitionDto } from "@futrob/api-contracts";
import { ActivityCompetitionCover } from "./activity-competition-cover.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import { ActivityTimeline } from "./player-activity-timeline.tsx";
import { isActionable } from "./activity-filters.ts";

export interface OrganizationActivityControls {
  readonly competitions: readonly CompetitionDto[];
  readonly grouped: boolean;
  readonly onGroup: (grouped: boolean) => void;
  readonly onSelect: (id: string | undefined) => void;
}

const narrow = "@container (max-width: 28rem)";
const styles = stylex.create({
  select: { width: { default: "min(16rem,100%)", [narrow]: "100%" }, minWidth: 0 },
  title: { fontWeight: 600, margin: 0 },
  header: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: space.s2,
    justifyContent: "space-between",
  },
  switcher: {
    display: "flex",
    backgroundColor: colors.surfaceRaised,
    borderRadius: "var(--corner-lg)",
    padding: space.s1,
    maxWidth: "100%",
    marginInlineStart: { default: "auto", [narrow]: 0 },
    width: { default: "fit-content", [narrow]: "100%" },
  },
  toggle: { flexGrow: 1, color: colors.mutedForeground, paddingInline: space.s2, minWidth: 0 },
  active: { color: colors.foreground, backgroundColor: colors.background },
  groups: { display: "grid", gap: space.s1, minWidth: 0, gridTemplateColumns: "minmax(0,1fr)" },
  group: { borderRadius: "var(--corner-xl)", minWidth: 0 },
  selected: { backgroundColor: colors.surface },
  button: {
    display: "grid",
    alignItems: "center",
    gap: space.s3,
    rowGap: space.s1,
    gridTemplateColumns: {
      default: "auto minmax(0,1fr) auto auto",
      [narrow]: "auto minmax(0,1fr) auto",
    },
    textAlign: "start",
    padding: { default: space.s4, [narrow]: space.s3 },
    borderWidth: 0,
    width: "100%",
    backgroundColor: { default: "transparent", ":hover": colors.surfaceRaised },
    borderRadius: "var(--corner-xl)",
    cursor: "pointer",
    color: colors.foreground,
    outlineOffset: -2,
    outlineColor: colors.primary,
  },
  copy: { display: "grid", gap: space.s1, overflowWrap: "anywhere" },
  arrow: { gridColumnStart: -2, gridRowStart: 1, color: colors.mutedForeground },
  tasks: {
    color: colors.warning,
    gridColumnStart: { default: 3, [narrow]: 2 },
    gridRowStart: { default: 1, [narrow]: 2 },
  },

  body: {
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: colors.border,
    paddingTop: space.s2,
    marginInline: { default: space.s4, [narrow]: space.s2 },
    paddingBottom: space.s3,
  },
});

export function ActivityCompetitionSelect({
  controls,
  selected,
}: {
  readonly controls: OrganizationActivityControls;
  readonly selected?: string;
}) {
  const { t } = useI18n();
  const items = [
    { value: "", label: t("org.teams.filter.allCompetitions") },
    ...controls.competitions.map((c) => ({ value: c.id, label: c.name })),
  ];
  if (selected && !items.some((item) => item.value === selected))
    items.push({ value: selected, label: t("activity.org.unavailable") });
  return (
    <div {...applyStyles(styles.select)}>
      <OptionSelect
        items={items}
        value={selected ?? ""}
        onValueChange={(value) => controls.onSelect(value || undefined)}
        dense
        aria-label={t("audit.filter.competition")}
        icon={<TrophyIcon aria-hidden size={16} />}
      />
    </div>
  );
}

function CompetitionGroups({
  activities,
  competitions,
  now,
}: {
  readonly activities: readonly ActivityEntryDto[];
  readonly competitions: ReadonlyMap<string, CompetitionDto>;
  readonly now: Date;
}) {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState<string | null>();
  const id = useId();
  const date = getDateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const groups = new Map<string, ActivityEntryDto[]>();
  for (const entry of activities) {
    const key = entry.competitionId ?? "";
    const group = groups.get(key);
    if (group) group.push(entry);
    else groups.set(key, [entry]);
  }
  return (
    <div {...applyStyles(styles.groups)}>
      {[...groups].map(([key, rows], index) => {
        const first = rows[0]!;
        const competition = competitions.get(key);
        const name =
          competition?.name ??
          first.subject.competitionName ??
          t(key ? "activity.org.unavailable" : "activity.org.unassigned");
        const tasks = rows.filter((row) => isActionable(row, now)).length;
        const allPending = tasks === rows.length;
        const countLabel = allPending
          ? t(tasks === 1 ? "activity.org.task" : "activity.org.tasks")
          : t(rows.length === 1 ? "activity.org.event" : "activity.org.events");
        const expanded = open === undefined ? index === 0 : open === key;
        const Arrow = expanded ? CaretUpIcon : CaretDownIcon;
        const panel = id + index;
        return (
          <section key={key} {...applyStyles(styles.group, expanded && styles.selected)}>
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={expanded ? panel : undefined}
              onClick={() => setOpen(expanded ? null : key)}
              {...applyStyles(styles.button)}
            >
              <ActivityCompetitionCover competition={competition} />
              <span {...applyStyles(styles.copy)}>
                <span {...applyStyles(typography.body, styles.title)}>{name}</span>
                <Caption as="span">
                  {rows.length} {countLabel} · {date.format(new Date(first.lastEventAt))}
                </Caption>
              </span>
              {tasks > 0 && !allPending ? (
                <span {...applyStyles(typography.caption, styles.tasks)}>
                  {tasks} {t(tasks === 1 ? "activity.org.task" : "activity.org.tasks")}
                </span>
              ) : null}
              <Arrow aria-hidden size={16} {...applyStyles(styles.arrow)} />
            </button>
            {expanded ? (
              <div id={panel} {...applyStyles(styles.body)}>
                <ActivityTimeline competition grouped activities={rows} now={now} />
              </div>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

export function OrganizationActivityHistory({
  controls,
  activities,
  now,
  hasMore,
  showTitle,
}: {
  readonly controls: OrganizationActivityControls;
  readonly activities: readonly ActivityEntryDto[];
  readonly now: Date;
  readonly hasMore: boolean;
  readonly showTitle: boolean;
}) {
  const { t } = useI18n();
  const competitions = new Map(controls.competitions.map((c) => [c.id, c]));
  return (
    <>
      <div {...applyStyles(styles.header)}>
        {showTitle ? (
          <h2 {...applyStyles(typography.title, styles.title)}>{t("activity.org.history")}</h2>
        ) : null}
        <div role="group" aria-label={t("activity.org.grouping")} {...applyStyles(styles.switcher)}>
          {[false, true].map((grouped) => (
            <Button
              key={String(grouped)}
              dense
              type="button"
              variant="ghost"
              aria-pressed={controls.grouped === grouped}
              className={[
                typography.caption,
                styles.toggle,
                controls.grouped === grouped && styles.active,
              ]}
              onClick={() => controls.onGroup(grouped)}
            >
              {t(grouped ? "activity.org.byCompetition" : "activity.org.timeline")}
            </Button>
          ))}
        </div>
      </div>
      {controls.grouped && hasMore ? <Caption>{t("activity.org.loaded")}</Caption> : null}
      {controls.grouped ? (
        <CompetitionGroups activities={activities} competitions={competitions} now={now} />
      ) : (
        <ActivityTimeline
          competition
          competitions={competitions}
          activities={activities}
          now={now}
        />
      )}
    </>
  );
}
