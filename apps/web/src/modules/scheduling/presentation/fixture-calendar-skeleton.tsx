import { CalendarBlankIcon, RowsIcon, ListBulletsIcon } from "@phosphor-icons/react";
import { applyStyles, Skeleton, typography, LoadingIndicator } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { bones } from "./fixture-calendar-skeleton.styles.ts";
import { styles } from "./fixture-calendar.styles.ts";

export function FixtureCalendarSkeleton() {
  const { t } = useI18n();
  const label = t("fixture.loading");

  return (
    <div aria-busy="true" aria-label={label} {...applyStyles(styles.root)}>
      <span aria-label={label} role="status">
        <span aria-hidden="true" inert>
          <LoadingIndicator label={label} decorative />
        </span>
      </span>
      <div aria-hidden="true" inert {...applyStyles(styles.toolbar, bones.inert)}>
        <div {...applyStyles(bones.tabsList)}>
          <span {...applyStyles(typography.label, bones.tab)}>
            <ListBulletsIcon aria-hidden="true" {...applyStyles(bones.tabIcon)} />
            {t("fixture.views.agenda")}
          </span>
          <span {...applyStyles(typography.label, bones.tab, bones.tabActive)}>
            <RowsIcon aria-hidden="true" {...applyStyles(bones.tabIcon)} />
            {t("fixture.views.rounds")}
          </span>
          <span {...applyStyles(typography.label, bones.tab)}>
            <CalendarBlankIcon aria-hidden="true" {...applyStyles(bones.tabIcon)} />
            {t("fixture.views.month")}
          </span>
        </div>
        <div {...applyStyles(styles.controls, bones.controls)}>
          <div {...applyStyles(styles.filterSlot)}>
            <Skeleton {...applyStyles(bones.filter)} />
          </div>
          <div {...applyStyles(styles.filterSlot)}>
            <Skeleton {...applyStyles(bones.filter)} />
          </div>
        </div>
      </div>
      <div aria-hidden="true" inert {...applyStyles(bones.group)}>
        <div {...applyStyles(bones.strip)}>
          {Array.from({ length: 7 }, (_, i) => (
            <Skeleton key={i} {...applyStyles(bones.round)} />
          ))}
        </div>
        <Skeleton {...applyStyles(bones.hero)} />
        <Skeleton {...applyStyles(bones.filter)} />
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} {...applyStyles(bones.row)} />
        ))}
      </div>
    </div>
  );
}
