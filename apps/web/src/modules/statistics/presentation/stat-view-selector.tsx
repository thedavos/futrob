import { useId } from "react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, ChoiceGroup, ChoiceGroupItem, vis } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { STAT_VIEWS, type StatView } from "./competition-statistics.ts";
const styles = stylex.create({
  selector: { width: { default: "auto", "@container (width < 48rem)": "100%" } },
  views: {
    display: "grid",
    gridTemplateColumns: "repeat(3,minmax(0,1fr))",
    gap: "0.125rem",
    padding: "0.1875rem",
    borderRadius: "var(--corner-lg)",
    backgroundColor: colors.surface,
  },
  option: {
    fontWeight: 600,
    borderColor: { default: "transparent", ":is([data-checked])": colors.border },
    backgroundColor: {
      default: "transparent",
      ":is([data-checked])": colors.muted,
      ":is([data-checked]):hover": colors.muted,
    },
    color: { default: colors.mutedForeground, ":is([data-checked])": colors.foreground },
    borderRadius: "var(--corner-md)",
    paddingInline: "0.5rem",
    whiteSpace: "nowrap",
    fontSize: { default: "0.875rem", "@container (width < 36rem)": "0.8125rem" },
  },
});
export const VIEW_LABEL = {
  totals: "competition.teamStats.view.totals",
  averages: "competition.teamStats.view.averages",
  per90: "competition.teamStats.view.per90",
} as const satisfies Record<StatView, ParameterlessMessageKey>;

export function StatViewSelector({
  onViewChange,
  t,
  view,
}: {
  readonly onViewChange: (view: StatView) => void;
  readonly t: Translator;
  readonly view: StatView;
}) {
  const labelId = useId();
  return (
    <div {...applyStyles(styles.selector)}>
      <span id={labelId} {...applyStyles(vis.srOnly)}>
        {t("competition.teamStats.view.label")}
      </span>
      <ChoiceGroup<StatView>
        aria-labelledby={labelId}
        className={styles.views}
        onValueChange={(next) => onViewChange(next)}
        value={view}
      >
        {STAT_VIEWS.map((option) => (
          <ChoiceGroupItem
            appearance="pill"
            className={styles.option}
            dense
            key={option}
            value={option}
          >
            {t(VIEW_LABEL[option])}
          </ChoiceGroupItem>
        ))}
      </ChoiceGroup>
    </div>
  );
}
