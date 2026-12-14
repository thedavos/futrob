import { CalendarBlankIcon, GlobeIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, typography } from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import { colors, space } from "@futrob/ui/styles/tokens.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";

export function PendingCoverFacts({
  region,
  schedule,
}: {
  readonly region: string;
  readonly schedule: string | null;
}) {
  const { t } = useI18n();
  return (
    <dl {...applyStyles(styles.facts)}>
      <div {...applyStyles(styles.fact)}>
        <dt {...applyStyles(typography.caption, styles.label)}>
          <GlobeIcon aria-hidden="true" size={18} />
          {t("portal.cover.region")}
        </dt>
        <dd {...applyStyles(typography.caption, styles.value)}>{region}</dd>
      </div>
      {schedule ? (
        <div {...applyStyles(styles.fact)}>
          <dt {...applyStyles(typography.caption, styles.label)}>
            <CalendarBlankIcon aria-hidden="true" size={18} />
            {t("portal.cover.dates")}
          </dt>
          <dd {...applyStyles(typography.caption, styles.value)}>{schedule}</dd>
        </div>
      ) : null}
    </dl>
  );
}

const styles = stylex.create({
  facts: {
    display: "grid",
    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    columnGap: space.s3,
    width: { default: "100%", [media.sm]: "20rem" },
    alignSelf: "flex-end",
    margin: 0,
    paddingTop: space.s4,
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: colors.border,
  },
  fact: {
    paddingInline: space.s1,
    overflowWrap: "anywhere",
  },
  label: {
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    color: colors.mutedForeground,
  },
  value: {
    margin: 0,
    marginTop: space.s1,
    paddingInlineStart: `calc(18px + ${space.s2})`,
    color: colors.foreground,
    fontWeight: "var(--font-weight-semibold)",
    textWrap: "balance",
  },
});
