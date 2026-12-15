import { useLocation } from "@tanstack/react-router";
import { applyStyles, Caption, Heading } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { CalendarPicker, type CalendarSections } from "./public-portal-calendar-picker.tsx";
import { calendarStyles as styles } from "./public-portal-calendar.styles.ts";
import { calendarRoundId } from "./public-portal-model.ts";
import { focusGroupOnEntry, GroupSteps } from "./public-portal-group-navigation.tsx";

export function CalendarGroupHeader({
  sections,
  index,
  current,
  hydrated,
}: {
  readonly sections: CalendarSections;
  readonly index: number;
  readonly current: CalendarSections["groups"][number];
  readonly hydrated: boolean;
}) {
  const { t } = useI18n();
  // Router navigation can scroll to a fragment without setting the browser's :target.
  const sharedId = "roundNumber" in current ? calendarRoundId(current) : undefined;
  const linked = useLocation({
    select: ({ hash }) => hash === current.id || hash === sharedId,
  });
  const { groups } = sections;
  const agenda = sections.kind === "agenda";
  const canJump = groups.length > 1;
  const title = current.shortTitle ?? current.title;
  const total = current.entries.length;
  const official = current.entries.filter((entry) => entry.status === "official").length;
  const count =
    total === 1 || official === 0
      ? t("portal.calendar.summary", { shown: total, total })
      : t("portal.calendar.groupOfficial", { official, total });
  return (
    <div {...applyStyles(styles.groupHeader)}>
      <Heading
        as="h2"
        ref={linked ? focusGroupOnEntry : undefined}
        id={current.id}
        tabIndex={-1}
        className={[styles.groupTitle, agenda && styles.agendaTitle]}
        aria-label={current.title}
        aria-current={hydrated ? linked && "location" : undefined}
      >
        {!canJump || !hydrated ? title : <CalendarPicker sections={sections} index={index} />}
      </Heading>
      <Caption as="p" className={styles.officialCount}>
        {count}
      </Caption>
      {canJump ? (
        <GroupSteps
          groups={groups}
          index={index}
          previousLabel={t(
            agenda ? "portal.calendar.previousDay" : "portal.calendar.previousRound",
          )}
          nextLabel={t(agenda ? "portal.calendar.nextDay" : "portal.calendar.nextRound")}
        />
      ) : null}
    </div>
  );
}
