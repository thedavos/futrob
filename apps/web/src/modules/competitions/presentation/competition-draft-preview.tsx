"use client";

import * as stylex from "@stylexjs/stylex";
import {
  EyeIcon,
  TreeStructureIcon,
  GameControllerIcon,
  GlobeHemisphereWestIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";
import { applyStyles, typography, useObjectUrl } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { DEFAULT_GAME_EDITION } from "@futrob/api-contracts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import stadium from "@/assets/landing-stadium-small.webp";
import { competitionCoverSrc } from "./competition-cover-assets.ts";
import { competitionPlatformLabel, competitionDraftFormatLabel } from "./competition-draft-meta.ts";
import { competitionRegionLabel } from "./competition-labels.ts";
import type { CompetitionProfileFieldsValue } from "./competition-profile-fields-value.ts";
import type { CompetitionDraftFieldsValue } from "./validate-competition-draft-input.ts";

const wide = "@container (min-width: 42rem)";
const styles = stylex.create({
  card: {
    minWidth: 0,
    borderRadius: "var(--corner-xl)",
    overflow: "hidden",
    backgroundColor: colors.surface,
  },
  hero: {
    position: "relative",
    isolation: "isolate",
    display: "grid",
    alignItems: "center",
    gridTemplateColumns: { default: "4.5rem minmax(0,1fr)", [wide]: "minmax(0,1fr)" },
    columnGap: "0.75rem",
    rowGap: "0.25rem",
    padding: { default: "0.875rem", [wide]: "1rem 1rem 1.25rem" },
    textAlign: { default: "start", [wide]: "center" },
    backgroundColor: colors.background,
  },
  photo: {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    objectFit: "cover",
    objectPosition: "center 62%",
    zIndex: -2,
  },
  shade: {
    position: "absolute",
    inset: 0,
    zIndex: -1,
    backgroundImage: {
      default: "linear-gradient(90deg, #10121473, #101214e8 42%)",
      [wide]:
        "radial-gradient(ellipse at 50% 39%, #101214fb, #101214c9 27%, transparent 63%),linear-gradient(0deg,#141819 0%,#141819e0 26%,#10121466 73%)",
    },
  },
  line: { display: "flex", gap: "0.375rem", alignItems: "center" },
  bar: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    alignSelf: "end",
    gap: "0.5rem",
    flexWrap: "wrap",
  },
  badge: {
    display: { default: "none", [wide]: "inline-flex" },
    backgroundColor: "color-mix(in oklab, var(--background) 75%, transparent)",
    borderRadius: "var(--corner-md)",
    padding: "0.1875rem 0.5rem",
  },
  crest: {
    width: { default: "4.5rem", [wide]: "7rem" },
    height: { default: "4.5rem", [wide]: "7rem" },
    gridRow: { default: "1 / 3", [wide]: "auto" },
    objectFit: "contain",
    justifySelf: "center",
    marginBottom: { default: 0, [wide]: "0.5rem" },
  },
  title: { alignSelf: "start", display: "grid", gap: "0.25rem", overflowWrap: "anywhere" },
  name: { fontSize: "1.125rem", fontWeight: 600, lineHeight: "1.375rem", margin: 0 },
  byline: { color: colors.mutedForeground },
  details: {
    display: { default: "none", [wide]: "block" },
    padding: "0.375rem 0.875rem",
    margin: 0,
  },
  row: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.5rem",
    paddingBlock: "0.625rem",
    borderTopWidth: { default: 1, ":first-child": 0 },
    borderTopStyle: "solid",
    borderTopColor: colors.border,
  },
  value: {
    margin: 0,
    textAlign: "end",
    fontWeight: 550,
    overflowWrap: "anywhere",
    fontVariantNumeric: "tabular-nums",
  },
});

export function CompetitionDraftPreview({
  draft,
  profile,
  organization,
}: {
  readonly draft: CompetitionDraftFieldsValue;
  readonly profile: CompetitionProfileFieldsValue;
  readonly organization: string;
}) {
  const { t } = useI18n();
  const { cover, minTeams, maxTeams } = profile;
  const localImage = useObjectUrl(cover.kind === "file" ? cover.file : null);
  const src = cover.kind === "file" ? localImage : competitionCoverSrc(cover);
  const unset = t("competitions.create.unset");
  const capacity = !minTeams
    ? unset
    : maxTeams
      ? minTeams + " – " + maxTeams
      : minTeams + " " + t("competitions.create.orMore");
  const rows = [
    [
      TreeStructureIcon,
      t("competitions.form.format"),
      draft.format ? competitionDraftFormatLabel(draft.format, t) : unset,
    ],
    [
      GameControllerIcon,
      t("competitions.setup.info.platform"),
      draft.platform ? competitionPlatformLabel(draft.platform) : unset,
    ],
    [
      GlobeHemisphereWestIcon,
      t("competitions.setup.info.region"),
      draft.region ? competitionRegionLabel(draft.region, t) : unset,
    ],
    [UsersThreeIcon, t("competitionRules.format.teams"), capacity],
  ] as const;
  return (
    <section aria-label={t("competitions.setup.review.preview")} {...applyStyles(styles.card)}>
      <div {...applyStyles(styles.hero)}>
        <img src={stadium} alt="" data-outline="none" {...applyStyles(styles.photo)} />
        <span {...applyStyles(styles.shade)} />
        <div {...applyStyles(typography.caption, styles.bar)}>
          <span {...applyStyles(styles.line)}>
            <EyeIcon aria-hidden size={15} />
            {t("competitions.setup.review.preview")}
          </span>
          <span {...applyStyles(styles.badge)}>{t("competitionRules.status.draft")}</span>
        </div>
        <img
          alt={cover.kind === "preset" ? "" : t("competitions.form.cover.previewAlt")}
          data-outline="none"
          src={src ?? undefined}
          {...applyStyles(styles.crest)}
        />
        <div {...applyStyles(styles.title)}>
          <h2 {...applyStyles(styles.name)}>
            {draft.name.trim() || t("competitions.create.fallback")}
          </h2>
          <span {...applyStyles(typography.caption, styles.byline)}>
            {organization} · {DEFAULT_GAME_EDITION.toUpperCase().replace("FC", "FC ")}
          </span>
        </div>
      </div>
      <dl {...applyStyles(typography.caption, styles.details)}>
        {rows.map(([Icon, label, value]) => (
          <div key={label} {...applyStyles(styles.row)}>
            <dt {...applyStyles(styles.line, styles.byline)}>
              <Icon size={16} aria-hidden />
              {label}
            </dt>
            <dd {...applyStyles(styles.value)}>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
