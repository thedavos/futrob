"use client";

import { applyStyles, Skeleton } from "@futrob/ui";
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

export function OrganizationCompetitionsSkeleton() {
  return (
    <div aria-hidden="true">
      <div {...applyStyles(styles.controls)}>
        <Skeleton {...applyStyles(styles.search, styles.controlBone)} />
        <Skeleton {...applyStyles(styles.controlBone)} />
        <Skeleton {...applyStyles(styles.controlBone)} />
      </div>
      <Skeleton {...applyStyles(styles.titleBone)} />
      {ROWS.map((index) => (
        <div key={index} {...applyStyles(styles.row)}>
          <Skeleton {...applyStyles(styles.cover)} />
          <Skeleton {...applyStyles(styles.copy, styles.nameBone)} />
          <Skeleton {...applyStyles(styles.status, styles.badgeBone)} />
          <Skeleton {...applyStyles(styles.metadata, styles.metaBone)} />
          <Skeleton {...applyStyles(styles.actions, styles.controlBone)} />
        </div>
      ))}
    </div>
  );
}
