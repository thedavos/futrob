"use client";

import { useId } from "react";
import {
  applyStyles,
  SectionTitle,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableRow,
} from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { styles } from "./team-performance-page.styles.ts";

const SKELETON_ROWS = Array.from({ length: 6 }, (_, index) => index);

export function TeamPerformanceSkeleton({ t }: { readonly t: Translator }) {
  return (
    <div aria-busy="true" {...applyStyles(styles.content)}>
      <Skeleton aria-hidden="true" {...applyStyles(styles.skeletonComparison)} />
      <RankingTableSkeleton t={t} />
      <CriteriaSkeleton t={t} />
    </div>
  );
}

function RankingTableSkeleton({ t }: { readonly t: Translator }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} {...applyStyles(styles.section)}>
      <div {...applyStyles(styles.sectionHead)}>
        <SectionTitle id={titleId}>{t("teamPerformance.table.title")}</SectionTitle>
        <Skeleton {...applyStyles(styles.skeletonCaption)} />
      </div>
      <div aria-hidden="true" {...applyStyles(styles.skeletonTableWrap)}>
        <Table dense aria-hidden="true" containerTabIndex={-1} className={styles.table}>
          <TableBody>
            {SKELETON_ROWS.map((index) => (
              <TableRow key={index}>
                <TableCell>
                  <Skeleton {...applyStyles(styles.teamSkeleton)} />
                </TableCell>
                <TableCell align="end">
                  <Skeleton {...applyStyles(styles.skeletonNumeric)} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}

function CriteriaSkeleton({ t }: { readonly t: Translator }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} {...applyStyles(styles.criteria)}>
      <div {...applyStyles(styles.criteriaTop)}>
        <div {...applyStyles(styles.sectionHead)}>
          <SectionTitle id={titleId}>{t("teamPerformance.criteria.title")}</SectionTitle>
          <Skeleton {...applyStyles(styles.skeletonCriteriaMeta)} />
        </div>
        <Skeleton {...applyStyles(styles.skeletonCriteriaTrigger)} />
      </div>
    </section>
  );
}
