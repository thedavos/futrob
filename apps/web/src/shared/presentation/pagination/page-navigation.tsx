import { Fragment } from "react";
import * as stylex from "@stylexjs/stylex";
import { CaretDoubleLeftIcon, CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react";
import { applyStyles, Button, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { PaginationFooter } from "./pagination-footer.tsx";

const compact = "@container (max-width: 35rem)";
const styles = stylex.create({
  nav: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: { default: "0.25rem", [compact]: 0 },
    fontVariantNumeric: "tabular-nums",
    maxWidth: "100%",
    flexWrap: "wrap",
  },
  cursor: { gap: "0.375rem" },
  label: { display: { default: "inline", [compact]: "none" } },
  arrow: {
    paddingInline: { default: "0.75rem", [compact]: 0 },
    minWidth: {
      default: "var(--control-height-dense)",
      [media.denseTouch]: "var(--control-height-touch)",
    },
  },
  page: {
    color: colors.primary,
    backgroundColor: colors.accent,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    paddingInline: "0.625rem",
    borderRadius: "var(--corner-lg)",
    minHeight: {
      default: "var(--control-height-dense)",
      [media.denseTouch]: "var(--control-height-touch)",
    },
    whiteSpace: "nowrap",
  },
  gap: {
    color: colors.mutedForeground,
    textAlign: "center",
    width: { default: "1rem", [compact]: "0.75rem" },
  },
  wide: { display: { default: "inline-flex", [compact]: "none" } },
  small: { display: { default: "none", [compact]: "inline-flex" } },
});

type Pages = {
  readonly page: number;
  readonly pages: number;
  readonly onPage: (page: number) => void;
};
type Cursor = {
  readonly page?: number;
  readonly previousToFirst: boolean;
  readonly onPrevious?: () => void;
  readonly onNext?: () => void;
  readonly updating?: boolean;
};

// The current page is one-based. Keep the first and last reachable even on a phone.
function pageLinks(page: number, pages: number) {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  if (page <= 4) return [1, 2, 3, 4, 5, pages];
  if (page >= pages - 3) return [1, pages - 4, pages - 3, pages - 2, pages - 1, pages];
  return [1, page - 1, page, page + 1, pages];
}

export function PageNavigation({
  summary,
  ...source
}: { readonly summary: string } & (Pages | Cursor)) {
  const { t } = useI18n();
  const numbered = "pages" in source;
  const busy = !numbered && source.updating;
  const previous = numbered
    ? source.page > 1
      ? () => source.onPage(source.page - 1)
      : undefined
    : source.onPrevious;
  const next = numbered
    ? source.page < source.pages
      ? () => source.onPage(source.page + 1)
      : undefined
    : source.onNext;
  const first = !numbered && source.previousToFirst;
  const backLabel = t(first ? "audit.firstPage" : "pagination.previous");
  const nextLabel = t("pagination.next");
  function jumps(pager: Pages) {
    const links = pageLinks(pager.page, pager.pages);
    const compactLinks =
      pager.pages <= 3
        ? links
        : [1, Math.min(pager.pages - 1, Math.max(2, pager.page)), pager.pages];
    return links.map((n, index) => {
      const smallIndex = compactLinks.indexOf(n);
      const gap = n - (links[index - 1] ?? 0) > 1;
      const compactGap = smallIndex > 0 && n - (compactLinks[smallIndex - 1] ?? 0) > 1;
      return (
        <Fragment key={n}>
          {gap || compactGap ? (
            <span
              aria-hidden
              {...applyStyles(styles.gap, !gap && styles.small, !compactGap && styles.wide)}
            >
              …
            </span>
          ) : null}
          <Button
            dense
            type="button"
            size="icon"
            className={smallIndex < 0 ? styles.wide : undefined}
            variant={n === pager.page ? "default" : "ghost"}
            aria-label={t("pagination.page", { page: n })}
            aria-current={n === pager.page ? "page" : undefined}
            onClick={() => pager.onPage(n)}
          >
            {n}
          </Button>
        </Fragment>
      );
    });
  }
  return (
    <PaginationFooter
      summary={summary}
      numbered={numbered}
      busy={busy}
      progress={numbered ? { value: source.page, total: source.pages } : undefined}
    >
      <nav
        aria-label={t("pagination.label")}
        {...applyStyles(styles.nav, !numbered && styles.cursor)}
      >
        <Button
          dense
          type="button"
          variant={numbered ? "ghost" : "outline"}
          className={styles.arrow}
          disabled={!previous || busy}
          onClick={previous}
          aria-label={backLabel}
          title={backLabel}
        >
          {first ? <CaretDoubleLeftIcon aria-hidden /> : <CaretLeftIcon aria-hidden />}
          {!numbered ? <span {...applyStyles(styles.label)}>{backLabel}</span> : null}
        </Button>
        {numbered ? (
          jumps(source)
        ) : source.page !== undefined ? (
          <span {...applyStyles(typography.label, styles.page)} aria-current="page">
            {t("pagination.page", { page: source.page })}
          </span>
        ) : null}
        <Button
          dense
          type="button"
          variant={numbered ? "ghost" : "outline"}
          className={styles.arrow}
          disabled={!next || busy}
          onClick={next}
          aria-label={nextLabel}
          title={nextLabel}
        >
          {!numbered ? <span {...applyStyles(styles.label)}>{nextLabel}</span> : null}
          <CaretRightIcon aria-hidden />
        </Button>
      </nav>
    </PaginationFooter>
  );
}
