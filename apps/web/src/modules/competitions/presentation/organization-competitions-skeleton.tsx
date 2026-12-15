"use client";

import {
  applyStyles,
  Card,
  CardContent,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@futrob/ui";
import { LoadingStatus } from "@/shared/presentation/loading-status.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { styles } from "./organization-competitions-page.styles.ts";

export const ORGANIZATION_COMPETITIONS_SKELETON_ROWS = 5;

const ROWS = Array.from({ length: ORGANIZATION_COMPETITIONS_SKELETON_ROWS }, (_, index) => index);

/**
 * Polite loading announcement kept outside the busy results container so
 * assistive technology can hear it, then cleared when the query settles.
 */
export function OrganizationCompetitionsLoadingStatus({ active }: { readonly active: boolean }) {
  const { t } = useI18n();
  return <LoadingStatus message={active ? t("org.competitions.loading") : ""} />;
}

/**
 * Loading bones for the organization competitions index. Mirrors the desktop table
 * and stacked mobile list so the page does not jump when the first read resolves.
 */
export function OrganizationCompetitionsSkeleton() {
  const { t } = useI18n();
  const bodyCell = applyStyles(styles.bodyCell);

  return (
    <Card aria-hidden="true" className={styles.card}>
      <CardContent className={styles.cardContent}>
        <div {...applyStyles(styles.desktopOnly)}>
          <Table containerTabIndex={-1}>
            <TableHeader>
              <TableRow>
                <TableHead>{t("org.home.table.name")}</TableHead>
                <TableHead>{t("org.home.table.status")}</TableHead>
                <TableHead align="end">{t("org.competitions.table.capacity")}</TableHead>
                <TableHead>{t("org.home.table.start")}</TableHead>
                <TableHead align="center">{t("org.home.table.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ROWS.map((index) => (
                <TableRow key={index}>
                  <TableCell className={bodyCell.className} style={bodyCell.style}>
                    <div {...applyStyles(styles.identity)}>
                      <Skeleton {...applyStyles(styles.coverBone)} />
                      <span {...applyStyles(styles.copy)}>
                        <Skeleton {...applyStyles(styles.nameBone)} />
                        <Skeleton {...applyStyles(styles.metaBone)} />
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className={bodyCell.className} style={bodyCell.style}>
                    <Skeleton {...applyStyles(styles.badgeBone)} />
                  </TableCell>
                  <TableCell align="end" className={bodyCell.className} style={bodyCell.style}>
                    <Skeleton {...applyStyles(styles.capacityBone)} />
                  </TableCell>
                  <TableCell className={bodyCell.className} style={bodyCell.style}>
                    <Skeleton {...applyStyles(styles.startBone)} />
                  </TableCell>
                  <TableCell align="center" className={bodyCell.className} style={bodyCell.style}>
                    <Skeleton {...applyStyles(styles.actionBone)} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <ul {...applyStyles(styles.mobileOnly, styles.mobileList)}>
          {ROWS.map((index) => (
            <li key={index} {...applyStyles(styles.mobileItem)}>
              <div {...applyStyles(styles.mobileTop)}>
                <div {...applyStyles(styles.identity)}>
                  <Skeleton {...applyStyles(styles.coverBone)} />
                  <span {...applyStyles(styles.copy)}>
                    <Skeleton {...applyStyles(styles.nameBone)} />
                    <Skeleton {...applyStyles(styles.metaBone)} />
                  </span>
                </div>
                <Skeleton {...applyStyles(styles.actionBone)} />
              </div>
              <div {...applyStyles(styles.mobileMeta)}>
                <Skeleton {...applyStyles(styles.badgeBone)} />
                <Skeleton {...applyStyles(styles.startBone)} />
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
