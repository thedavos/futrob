import {
  CalendarBlankIcon,
  ClipboardTextIcon,
  SoccerBallIcon,
  ChartBarIcon,
} from "@phosphor-icons/react";
import { applyStyles, TabsCount, TabsList, TabsTrigger } from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { styles } from "./encounter-page.styles.ts";

export type EncounterTab = "overview" | "selection" | "schedule" | "review";

export function isEncounterTab(value: string): value is EncounterTab {
  return (
    value === "overview" || value === "selection" || value === "schedule" || value === "review"
  );
}

/** A tab's count badge; `alert` marks something that waits on the viewer. */
export type TabCount = { readonly count: number; readonly alert: boolean };

/**
 * The Encounter tabs. `null` for `schedule` or `review` leaves the tab out; `undefined` on a
 * shown tab leaves its count out while it loads.
 */
export function EncounterTabList({
  candidates,
  review,
  schedule,
  t,
}: {
  readonly candidates: number | null;
  readonly review: TabCount | null | undefined;
  readonly schedule: TabCount | null | undefined;
  readonly t: Translator;
}) {
  const operator = review !== null;
  const icon = applyStyles(styles.tabIcon);
  const overview = (
    <TabsTrigger value="overview">
      <ChartBarIcon aria-hidden size={16} {...icon} />
      {t("encounter.tabs.overview")}
    </TabsTrigger>
  );
  return (
    <TabsList
      aria-label={t("encounter.tabs.label")}
      className={styles.tabList}
      moreLabel={t("common.more")}
    >
      {operator ? (
        <TabsTrigger value="review">
          <ClipboardTextIcon aria-hidden size={16} {...icon} />
          {t("encounter.tabs.review")}
          {review && (review.count > 0 || review.alert) ? (
            <TabsCount alert={review.alert}>{review.count}</TabsCount>
          ) : null}
        </TabsTrigger>
      ) : (
        overview
      )}
      <TabsTrigger value="selection" title={t("encounter.tabs.selection")}>
        <SoccerBallIcon aria-hidden size={16} {...icon} />
        {t(operator ? "encounter.detail.ea" : "encounter.tabs.selection")}
        {candidates !== null && (!operator || candidates > 0) ? (
          <TabsCount>{candidates}</TabsCount>
        ) : null}
      </TabsTrigger>
      {schedule !== null && (
        <TabsTrigger value="schedule" title={t("encounter.tabs.schedule")}>
          <CalendarBlankIcon aria-hidden size={16} {...icon} />
          {t(operator ? "encounter.review.schedule" : "encounter.tabs.schedule")}
          {schedule && (!operator || schedule.count > 0) ? (
            <TabsCount alert={schedule.alert}>{schedule.count}</TabsCount>
          ) : null}
        </TabsTrigger>
      )}
      {operator && overview}
    </TabsList>
  );
}
