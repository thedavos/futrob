import * as stylex from "@stylexjs/stylex";
import { applyStyles, typography } from "@futrob/ui";
import { colors, space } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";

import league from "@/assets/trophy-league.webp";
import cup from "@/assets/trophy-cup.webp";
import groups from "@/assets/trophy-groups.webp";
import playoffs from "@/assets/trophy-playoffs.webp";
import swiss from "@/assets/trophy-supercup.webp";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";

const FORMATS = [
  ["league", league],
  ["knockout", cup],
  ["groupsKnockout", groups],
  ["leaguePlayoffs", playoffs],
  ["swiss", swiss],
] as const;

const styles = stylex.create({
  band: { backgroundColor: colors.sidebar },
  formats: {
    display: "flex",
    listStyle: "none",
    marginInline: "auto",
    maxWidth: "80rem",
    justifyContent: "space-between",
    flexWrap: "wrap",
    rowGap: space.s5,
    paddingInline: { default: space.s5, [media.sm]: space.s8 },
    paddingBlock: { default: space.s5, [media.md]: space.s8 },
  },
  format: {
    display: "flex",
    flexDirection: { default: "column", [media.lg]: "row" },
    alignItems: "center",
    textAlign: "center",
    gap: { default: space.s2, [media.lg]: space.s4 },
    flexBasis: { default: "33.33%", [media.sm]: "20%", [media.lg]: "auto" },
    flexGrow: { default: 1, [media.sm]: 0 },
  },
  trophy: { outlineStyle: "none", width: { default: "3rem", [media.lg]: "4rem" }, height: "auto" },
  label: {
    fontWeight: 600,
    fontSize: { default: "var(--text-sm)", [media.lg]: "var(--text-base)" },
  },
});

export function CompetitionFormats() {
  const { t } = useI18n();
  return (
    <div {...applyStyles(styles.band)}>
      <ul aria-label={t("competitions.setup.format.title")} {...applyStyles(styles.formats)}>
        {FORMATS.map(([format, src]) => (
          <li key={format} {...applyStyles(styles.format)}>
            <img
              src={src}
              alt=""
              loading="lazy"
              width={64}
              height={64}
              {...applyStyles(styles.trophy)}
            />
            <span {...applyStyles(typography.body, styles.label)}>
              {t(`competitions.setup.format.${format}.title`)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
