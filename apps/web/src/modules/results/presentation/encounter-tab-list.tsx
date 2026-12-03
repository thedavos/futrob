import { applyStyles, TabsList, TabsTrigger } from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { styles } from "./encounter-page.styles.ts";

/** A tab's count badge; `alert` marks something that waits on the viewer. */
export type TabCount = { readonly count: number; readonly alert: boolean };

function CountBadge({ count, alert }: TabCount) {
  return <span {...applyStyles(styles.tabCount, alert && styles.tabCountAlert)}>{count}</span>;
}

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
  return (
    <TabsList aria-label={t("encounter.tabs.label")}>
      <TabsTrigger value="overview">{t("encounter.tabs.overview")}</TabsTrigger>
      <TabsTrigger value="selection">
        {t("encounter.tabs.selection")}
        {candidates !== null ? <CountBadge alert={false} count={candidates} /> : null}
      </TabsTrigger>
      {schedule !== null ? (
        <TabsTrigger value="schedule">
          {t("encounter.tabs.schedule")}
          {schedule ? <CountBadge {...schedule} /> : null}
        </TabsTrigger>
      ) : null}
      {review !== null ? (
        <TabsTrigger value="review">
          {t("encounter.tabs.review")}
          {review ? <CountBadge {...review} /> : null}
        </TabsTrigger>
      ) : null}
    </TabsList>
  );
}
