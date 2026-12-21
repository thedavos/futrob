"use client";

import type { CompetitionSanctionDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Caption,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Text,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { StatusBadge } from "@/shared/presentation/status/status-badge.tsx";
import {
  sanctionDetail,
  sanctionPlayerName,
  sanctionTeamName,
  sanctionTypeLabel,
} from "./sanction-view.ts";
import { styles } from "./sanctions.styles.ts";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";

/** Read-only history shared by the team and roster pages. */
export function SanctionTable({
  label,
  sanctions,
}: {
  readonly label: string;
  readonly sanctions: readonly CompetitionSanctionDto[];
}) {
  const { locale, t } = useI18n();
  const date = getDateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  return (
    <Table aria-label={label} className={styles.table} dense>
      <TableHeader>
        <TableRow>
          <TableHead>{t("sanctions.column.sanction")}</TableHead>
          <TableHead>{t("sanctions.column.target")}</TableHead>
          <TableHead>{t("sanctions.column.reason")}</TableHead>
          <TableHead>{t("sanctions.column.imposedAt")}</TableHead>
          <TableHead>{t("sanctions.column.status")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {sanctions.map((sanction) => {
          const detail = sanctionDetail(sanction, t);
          return (
            <TableRow key={sanction.id}>
              <TableCell>
                <div {...applyStyles(styles.stack)}>
                  <Text tone="default" weight="semibold">
                    {sanctionTypeLabel(sanction.type, t)}
                  </Text>
                  {detail ? <Caption as="span">{detail}</Caption> : null}
                </div>
              </TableCell>
              <TableCell>
                <div {...applyStyles(styles.stack)}>
                  <Text tone="default">
                    {sanction.targetType === "player"
                      ? sanctionPlayerName(sanction, t)
                      : sanctionTeamName(sanction, t)}
                  </Text>
                  {sanction.targetType === "player" ? (
                    <Caption as="span">{sanctionTeamName(sanction, t)}</Caption>
                  ) : null}
                </div>
              </TableCell>
              <TableCell>
                <Text tone="default" className={styles.reason}>
                  {sanction.reason}
                </Text>
              </TableCell>
              <TableCell>
                <time dateTime={sanction.imposedAt}>
                  {date.format(new Date(sanction.imposedAt))}
                </time>
              </TableCell>
              <TableCell>
                {sanction.revocation ? (
                  <div {...applyStyles(styles.stack)}>
                    <div {...applyStyles(styles.badges)}>
                      <StatusBadge appearance="inline" domain="sanction" status="revoked" />
                    </div>
                    <Caption as="span">
                      <time dateTime={sanction.revocation.revokedAt}>
                        {date.format(new Date(sanction.revocation.revokedAt))}
                      </time>
                      {" · "}
                      {sanction.revocation.reason}
                    </Caption>
                  </div>
                ) : (
                  <StatusBadge appearance="inline" domain="sanction" status="active" />
                )}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

const SKELETON_ROWS = [0, 1, 2, 3, 4, 5] as const;

/** Table-shaped loading bones. The overflow scroller is out of the tab order. */
export function SanctionTableSkeleton() {
  const { t } = useI18n();
  return (
    <Table className={styles.table} containerTabIndex={-1} dense>
      <TableHeader>
        <TableRow>
          <TableHead>{t("sanctions.column.sanction")}</TableHead>
          <TableHead>{t("sanctions.column.target")}</TableHead>
          <TableHead>{t("sanctions.column.reason")}</TableHead>
          <TableHead>{t("sanctions.column.imposedAt")}</TableHead>
          <TableHead>{t("sanctions.column.status")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {SKELETON_ROWS.map((index) => (
          <TableRow key={index}>
            <TableCell>
              <div {...applyStyles(styles.stack)}>
                <Skeleton {...applyStyles(styles.boneType)} />
                <Skeleton {...applyStyles(styles.boneDetail)} />
              </div>
            </TableCell>
            <TableCell>
              <div {...applyStyles(styles.stack)}>
                <Skeleton {...applyStyles(styles.boneTarget)} />
                <Skeleton {...applyStyles(styles.boneTeam)} />
              </div>
            </TableCell>
            <TableCell>
              <Skeleton {...applyStyles(styles.boneReason)} />
            </TableCell>
            <TableCell>
              <Skeleton {...applyStyles(styles.boneDate)} />
            </TableCell>
            <TableCell>
              <Skeleton {...applyStyles(styles.boneBadge)} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
