import * as stylex from "@stylexjs/stylex";
import { applyStyles, Skeleton } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { BRACKET_GEOMETRY } from "./bracket-model.ts";
import { px, type BracketViewMode } from "./bracket-page-shared.ts";
import { BRACKET_HEADINGS_HEIGHT, styles } from "./bracket-page.styles.ts";

/** Representative knockout: quarters, semis, final. Unknown draws still get a tree, not a blank slab. */
const COLUMN_COUNTS = [4, 2, 1] as const;

type SkeletonNode = {
  readonly id: string;
  readonly columnIndex: number;
  readonly x: number;
  readonly y: number;
};

type SkeletonColumn = {
  readonly count: number;
  readonly x: number;
};

function elbow(source: SkeletonNode, target: SkeletonNode): string {
  const startX = source.x + BRACKET_GEOMETRY.nodeWidth;
  const endX = target.x;
  const bendX = endX - BRACKET_GEOMETRY.columnGap / 2;
  return `M${startX} ${source.y} H${bendX} V${target.y} H${endX}`;
}

function skeletonCanvasLayout() {
  const { nodeWidth, nodeHeight, rowGap, columnGap } = BRACKET_GEOMETRY;
  const pitch = nodeHeight + rowGap;
  const height = Math.max(...COLUMN_COUNTS) * pitch;
  const columns: readonly SkeletonColumn[] = COLUMN_COUNTS.map((count, columnIndex) => ({
    count,
    x: columnIndex * (nodeWidth + columnGap),
  }));
  const nodes: readonly SkeletonNode[] = columns.flatMap((column, columnIndex) => {
    const slot = height / column.count;
    return Array.from({ length: column.count }, (_, index) => ({
      id: `${columnIndex}:${index}`,
      columnIndex,
      x: column.x,
      y: slot * (index + 0.5),
    }));
  });
  const wires: { readonly id: string; readonly path: string }[] = [];
  for (let columnIndex = 1; columnIndex < columns.length; columnIndex += 1) {
    const targets = nodes.filter((node) => node.columnIndex === columnIndex);
    const sources = nodes.filter((node) => node.columnIndex === columnIndex - 1);
    for (const [targetIndex, target] of targets.entries()) {
      const home = sources[targetIndex * 2];
      const away = sources[targetIndex * 2 + 1];
      if (home) wires.push({ id: `${home.id}->${target.id}:home`, path: elbow(home, target) });
      if (away) wires.push({ id: `${away.id}->${target.id}:away`, path: elbow(away, target) });
    }
  }
  return {
    width: columns.length * nodeWidth + (columns.length - 1) * columnGap,
    height,
    columns,
    nodes,
    wires,
  };
}

function BracketCardSkeleton() {
  return (
    <div {...applyStyles(styles.card)}>
      <span {...applyStyles(styles.cardMeta)}>
        <Skeleton {...applyStyles(bones.cardNumber)} />
        <Skeleton {...applyStyles(bones.cardWhen)} />
      </span>
      <span {...applyStyles(styles.sideRow)}>
        <Skeleton {...applyStyles(bones.cardSide)} />
      </span>
      <span {...applyStyles(styles.sideRow)}>
        <Skeleton {...applyStyles(bones.cardSide)} />
      </span>
    </div>
  );
}

const SKELETON_LAYOUT = skeletonCanvasLayout();

function BracketCanvasSkeleton() {
  const { nodeWidth } = BRACKET_GEOMETRY;
  return (
    <div
      {...applyStyles(
        styles.canvas,
        styles.canvasSize(
          px(SKELETON_LAYOUT.width),
          px(SKELETON_LAYOUT.height + BRACKET_HEADINGS_HEIGHT),
          px(SKELETON_LAYOUT.width * 1.6),
        ),
      )}
    >
      <svg
        aria-hidden="true"
        height={SKELETON_LAYOUT.height}
        viewBox={`0 0 ${SKELETON_LAYOUT.width} ${SKELETON_LAYOUT.height}`}
        width="100%"
        preserveAspectRatio="none"
        {...applyStyles(styles.wires, styles.at("0px", px(BRACKET_HEADINGS_HEIGHT)))}
      >
        {SKELETON_LAYOUT.wires.map((wire) => (
          <path key={wire.id} d={wire.path} {...applyStyles(styles.wire)} />
        ))}
      </svg>
      {SKELETON_LAYOUT.columns.map((column, columnIndex) => {
        const nodes = SKELETON_LAYOUT.nodes.filter((node) => node.columnIndex === columnIndex);
        return (
          <div key={columnIndex} {...applyStyles(columnIndex !== 0 && styles.inactive)}>
            <div
              {...applyStyles(
                styles.columnHeading,
                styles.nodeWidth(`${(nodeWidth / SKELETON_LAYOUT.width) * 100}%`),
                styles.at(`${(column.x / SKELETON_LAYOUT.width) * 100}%`, "0px"),
              )}
            >
              <Skeleton {...applyStyles(bones.columnTitle)} />
              <Skeleton {...applyStyles(bones.columnMeta)} />
            </div>
            <ol {...applyStyles(styles.column)}>
              {nodes.map((node) => (
                <li
                  key={node.id}
                  {...applyStyles(
                    styles.node,
                    styles.nodeWidth(`${(nodeWidth / SKELETON_LAYOUT.width) * 100}%`),
                    styles.at(
                      `${(node.x / SKELETON_LAYOUT.width) * 100}%`,
                      px(node.y + BRACKET_HEADINGS_HEIGHT),
                    ),
                  )}
                >
                  <BracketCardSkeleton />
                </li>
              ))}
            </ol>
          </div>
        );
      })}
    </div>
  );
}

function BracketListSkeleton() {
  return (
    <div data-slot="bracket-skeleton-list" {...applyStyles(styles.list)}>
      {COLUMN_COUNTS.map((count, roundIndex) => (
        <div key={roundIndex} {...applyStyles(styles.listRound)}>
          <Skeleton {...applyStyles(bones.columnTitle)} />
          <ol {...applyStyles(styles.listItems)}>
            {Array.from({ length: count }, (_, index) => (
              <li key={index}>
                <div {...applyStyles(styles.listRow)}>
                  <Skeleton {...applyStyles(bones.cardSide)} />
                  <span {...applyStyles(styles.listRowMeta)}>
                    <Skeleton {...applyStyles(bones.fact)} />
                    <Skeleton {...applyStyles(bones.cardWhen)} />
                  </span>
                </div>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  );
}

/**
 * Knockout loading layout for the selected view (UX-BRK-001): tabs on top,
 * then the canvas or the list by round. The live status stays outside
 * `aria-busy`; the decorative tree is `inert`.
 */
export function BracketPageSkeleton({ view }: { readonly view: BracketViewMode }) {
  const { t } = useI18n();
  const label = t("bracket.loading");
  return (
    <div aria-busy="true" aria-label={label} inert {...applyStyles(styles.stack)}>
      <div aria-hidden="true" {...applyStyles(bones.skeletonTabs)}>
        <div {...applyStyles(styles.toolbar)}>
          <div {...applyStyles(styles.toolbarStart)}>
            <Skeleton {...applyStyles(bones.tabsBone)} />
          </div>
          <div {...applyStyles(styles.filter)}>
            <Skeleton {...applyStyles(bones.filterControl)} />
          </div>
        </div>
        <div {...applyStyles(styles.panel)}>
          <section {...applyStyles(styles.stage)}>
            {view === "list" ? (
              <BracketListSkeleton />
            ) : (
              <>
                <div data-slot="bracket-skeleton-scroller" {...applyStyles(styles.scroller)}>
                  <BracketCanvasSkeleton />
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

const bones = stylex.create({
  skeletonTabs: {
    display: "flex",
    flexDirection: "column",
    gap: "1.5rem",
    minWidth: 0,
  },
  tabsBone: {
    width: "9rem",
    maxWidth: "100%",
    height: "var(--control-height)",
    borderRadius: "var(--corner-full)",
  },
  filterControl: {
    width: "100%",
    height: "var(--control-height)",
  },
  fact: {
    width: "6.5rem",
    height: "1.5rem",
    borderRadius: "var(--corner-full)",
  },
  columnTitle: {
    width: "8.5rem",
    maxWidth: "100%",
    height: "1.25rem",
  },
  columnMeta: {
    width: "4.5rem",
    height: "0.75rem",
  },
  cardNumber: {
    width: "1.5rem",
    height: "0.75rem",
  },
  cardWhen: {
    width: "4rem",
    height: "0.75rem",
  },
  cardSide: {
    width: "80%",
    gridColumn: "1 / -1",
    height: "1rem",
  },
});
