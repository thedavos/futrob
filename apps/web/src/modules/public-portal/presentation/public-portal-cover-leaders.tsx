import { useId } from "react";
import { Link } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import {
  CaretRightIcon,
  ShieldIcon,
  SneakerMoveIcon,
  SoccerBallIcon,
  StarIcon,
  TrophyIcon,
} from "@phosphor-icons/react";
import type { GetPublicRankingResponse, PublicRankingKindDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Caption,
  Heading,
  type Icon,
  Score,
  Text,
  TextLink,
  typography,
} from "@futrob/ui";
import { colors, space } from "@futrob/ui/styles/tokens.stylex";
import backgroundMatchUrl from "@/assets/background-match.webp";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";
import { rankingComparisonLabel, type PortalRef } from "./public-portal-model.ts";
import { coverStyles } from "./public-portal-cover.styles.ts";

export interface CoverLeaderItem {
  readonly kind: PublicRankingKindDto;
  readonly playerName: string;
  readonly teamName: string | null;
  readonly value: number;
  readonly matchesPlayed: number;
  readonly next: { readonly playerName: string; readonly value: number } | null;
}

export function coverLeadersFromRankings(
  rankings: readonly (GetPublicRankingResponse["ranking"] | null)[],
): readonly CoverLeaderItem[] {
  const items: CoverLeaderItem[] = [];
  for (const ranking of rankings) {
    const first = ranking?.rows[0];
    if (!ranking || !first) continue;
    const next = ranking.rows[1];
    items.push({
      kind: ranking.kind,
      playerName: first.playerName,
      teamName: first.teamName,
      value: first.value,
      matchesPlayed: first.matchesPlayed,
      next: next ? { playerName: next.playerName, value: next.value } : null,
    });
  }
  return items;
}

const categoryIcons = {
  scorer: SoccerBallIcon,
  assister: SneakerMoveIcon,
  rating: StarIcon,
  mvp: TrophyIcon,
  goalkeeper: ShieldIcon,
} satisfies Record<PublicRankingKindDto, Icon>;

export function CoverLeadersCard({
  fullWidth,
  leaders,
  portalRef,
}: {
  readonly fullWidth: boolean;
  readonly leaders: readonly CoverLeaderItem[];
  readonly portalRef: PortalRef;
}) {
  const { locale, t } = useI18n();
  const headingId = useId();
  const number = getNumberFormat(locale, { maximumFractionDigits: 2 });

  return (
    <section {...applyStyles(styles.section, fullWidth && styles.fullWidth)}>
      <div {...applyStyles(styles.header)}>
        <Heading as="h2" className={typography.title} id={headingId}>
          {t("portal.cover.leaders")}
        </Heading>
        <TextLink
          className={coverStyles.sectionAction}
          render={<Link params={portalRef} to="/$organizationSlug/$competitionKey/rankings" />}
          text="caption"
        >
          {t("portal.cover.rankingsLink")}
          <CaretRightIcon aria-hidden="true" size={16} />
        </TextLink>
      </div>
      {leaders.length === 0 ? (
        <Caption as="p" className={[styles.panel, styles.empty]}>
          {t("portal.cover.leadersEmpty")}
        </Caption>
      ) : (
        <ul aria-labelledby={headingId} {...applyStyles(styles.panel, styles.list)}>
          {leaders.map((item) => {
            const CategoryIcon = categoryIcons[item.kind];
            const comparison = item.next
              ? rankingComparisonLabel(item.value, item.next, number, t)
              : null;
            return (
              <li key={item.kind} {...applyStyles(styles.item)}>
                <Link
                  params={portalRef}
                  search={{ kind: item.kind }}
                  to="/$organizationSlug/$competitionKey/rankings"
                  {...applyStyles(styles.link)}
                >
                  <img
                    alt=""
                    aria-hidden="true"
                    data-outline="none"
                    decoding="async"
                    height={558}
                    loading="lazy"
                    src={backgroundMatchUrl}
                    width={1024}
                    {...applyStyles(styles.backdrop)}
                  />
                  <span {...applyStyles(typography.label, styles.category)}>
                    <CategoryIcon aria-hidden="true" size={19} {...applyStyles(styles.icon)} />
                    {t(`competition.rankings.kind.${item.kind}`)}
                  </span>
                  <Score as="span" className={styles.value}>
                    {number.format(item.value)}
                  </Score>
                  <div {...applyStyles(styles.player)}>
                    <Text weight="semibold" className={styles.name}>
                      {item.playerName}
                    </Text>
                    <Caption as="span">
                      {[
                        item.teamName,
                        t("portal.cover.matchesPlayed", { count: item.matchesPlayed }),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Caption>
                  </div>
                  {comparison ? (
                    <Caption as="span" className={styles.comparison}>
                      {comparison}
                    </Caption>
                  ) : null}
                  <CaretRightIcon aria-hidden="true" size={16} {...applyStyles(styles.caret)} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// The same list can occupy the full cover or the standings column.
const wide = "@container cover-leaders (min-width: 54rem)";
const narrow = "@container cover-leaders (max-width: 15rem)";

const styles = stylex.create({
  section: {
    containerName: "cover-leaders",
    containerType: "inline-size",
    minWidth: 0,
  },
  fullWidth: { gridColumn: "1 / -1" },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    columnGap: space.s2,
    marginBottom: space.s2,
    minHeight: "var(--control-height-touch)",
  },
  panel: {
    margin: 0,
    borderRadius: "var(--corner-xl)",
    borderColor: colors.border,
    borderStyle: "solid",
    borderWidth: 1,
    backgroundColor: colors.surface,
    overflow: "hidden",
  },
  empty: { padding: space.s4 },
  list: {
    display: "grid",
    gridAutoFlow: { default: "row", [wide]: "column" },
    gridAutoColumns: "minmax(0, 1fr)",
    gap: 1,
    backgroundColor: colors.border,
    listStyle: "none",
    padding: 0,
  },
  item: { display: "flex", minWidth: 0 },
  link: {
    position: "relative",
    isolation: "isolate",
    display: "grid",
    gridTemplateColumns: {
      default: "minmax(4rem, max-content) minmax(0, 1fr) auto",
      [wide]: "minmax(4.125rem, max-content) minmax(0, 1fr) auto",
      [narrow]: "minmax(0, 1fr) auto",
    },
    gridTemplateAreas: {
      default: '"value category caret" "value player caret" "value comparison caret"',
      [wide]: '"category category caret" "value player player" "comparison comparison comparison"',
      [narrow]: '"category caret" "value value" "player player" "comparison comparison"',
    },
    flexGrow: 1,
    minWidth: 0,
    minHeight: "var(--control-height-touch)",
    paddingBlock: { default: space.s3, [wide]: space.s4 },
    paddingInline: { default: space.s3, [wide]: space.s5 },
    columnGap: { default: "0.625rem", [wide]: space.s3 },
    rowGap: { default: "0.125rem", [wide]: space.s3 },
    alignItems: "center",
    textDecoration: "none",
    overflowWrap: "anywhere",
    backgroundColor: { default: colors.surface, ":hover": colors.surfaceRaised },
    outlineOffset: { default: null, ":focus-visible": "-4px" },
    transitionProperty: "background-color",
    transitionDuration: "var(--duration-normal)",
    transitionTimingFunction: "var(--ease-emphasized)",
  },
  backdrop: {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    objectFit: "cover",
    opacity: 0.22,
    zIndex: -1,
    pointerEvents: "none",
  },
  category: {
    gridArea: "category",
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    color: { default: colors.mutedForeground, [wide]: colors.foreground },
    fontSize: { default: "var(--text-xs)", [wide]: "var(--text-sm)" },
  },
  icon: { display: { default: "none", [wide]: "block" }, color: colors.primary },
  caret: { gridArea: "caret", color: colors.primary },
  value: {
    gridArea: "value",
    textAlign: { default: "center", [wide]: "start", [narrow]: "start" },
    color: colors.primary,
    fontSize: { default: "var(--text-4xl)", [wide]: "var(--text-5xl)" },
    fontWeight: "var(--font-weight-bold)",
    letterSpacing: "var(--tracking-tight)",
  },
  player: { gridArea: "player", display: "grid", minWidth: 0, gap: "0.125rem" },
  name: {
    fontSize: { default: "var(--text-base)", [wide]: "var(--text-lg)" },
    lineHeight: "var(--leading-snug)",
    overflowWrap: "anywhere",
  },
  comparison: {
    gridArea: "comparison",
    fontVariantNumeric: "tabular-nums",
    borderTopWidth: { default: 0, [wide]: 1 },
    borderTopStyle: "solid",
    borderTopColor: colors.border,
    paddingTop: { default: 0, [wide]: "0.625rem" },
    alignSelf: "end",
  },
});
