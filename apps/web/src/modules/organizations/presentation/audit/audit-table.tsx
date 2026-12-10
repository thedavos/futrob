"use client";

import { CaretRightIcon, UserIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import type { OrganizationAuditEntryDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Avatar,
  AvatarFallback,
  Badge,
  Button,
  Caption,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Text,
  TextLink,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  vis,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { auditActionBadgeMeta, auditActionLabel, auditObjectMeta } from "./audit-labels.ts";
import {
  auditActorInitials,
  auditActorLabel,
  auditObjectLabel,
  auditRelativeTime,
} from "./audit-narrative.ts";
import { styles } from "./audit.styles.ts";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";

/** Marks the control that opened an event's detail, so closing the sheet returns focus there. */
export const AUDIT_DETAIL_TRIGGER = "data-audit-detail-trigger";

/** «hace 3 horas», with the exact local time on hover or focus. */
export function AuditTime({
  occurredAt,
  now,
}: {
  readonly occurredAt: string;
  readonly now: Date;
}) {
  const { locale } = useI18n();
  const exact = getDateTimeFormat(locale, { dateStyle: "long", timeStyle: "medium" }).format(
    new Date(occurredAt),
  );
  return (
    <Tooltip>
      <TooltipTrigger
        render={<time dateTime={occurredAt} tabIndex={0} {...applyStyles(styles.relativeTime)} />}
      >
        <span aria-hidden="true">{auditRelativeTime(occurredAt, now, locale)}</span>
        <span {...applyStyles(vis.srOnly)}>{exact}</span>
      </TooltipTrigger>
      <TooltipContent>{exact}</TooltipContent>
    </Tooltip>
  );
}

function AuditActionBadge({ action }: { readonly action: string }) {
  const { t } = useI18n();
  const meta = auditActionBadgeMeta(action);
  const BadgeIcon = meta.icon;
  return (
    <Badge variant={meta.variant}>
      {BadgeIcon ? <BadgeIcon aria-hidden="true" {...applyStyles(styles.badgeIcon)} /> : null}
      {auditActionLabel(action, t)}
    </Badge>
  );
}

function AuditActor({ entry }: { readonly entry: OrganizationAuditEntryDto }) {
  const { t } = useI18n();
  const label = auditActorLabel(entry, t);
  return (
    <div {...applyStyles(styles.actorCell)}>
      <Avatar aria-hidden="true" className={styles.avatar}>
        <AvatarFallback>
          {entry.actorName ? (
            auditActorInitials(entry.actorName)
          ) : (
            <UserIcon aria-hidden="true" size={12} />
          )}
        </AvatarFallback>
      </Avatar>
      <Text className={styles.actorName} tone={entry.actorId ? "default" : "muted"}>
        {label}
      </Text>
    </div>
  );
}

function AuditObjectLink({ entry }: { readonly entry: OrganizationAuditEntryDto }) {
  const { t } = useI18n();
  const objectMeta = auditObjectMeta(entry.object.type, t);
  const ObjectIcon = objectMeta.icon;
  const label = auditObjectLabel(entry, t);
  return (
    <div {...applyStyles(styles.objectCell)}>
      <ObjectIcon aria-hidden="true" {...applyStyles(styles.objectIcon)} />
      {entry.object.href ? (
        // The row opens the detail; following the resource must not open it as well.
        <TextLink
          onClick={(event) => event.stopPropagation()}
          render={<Link to={entry.object.href} />}
        >
          {label}
        </TextLink>
      ) : (
        <Text tone="default">{label}</Text>
      )}
    </div>
  );
}

export function AuditTable({
  entries,
  now,
  selectedId,
  onSelect,
}: {
  readonly entries: readonly OrganizationAuditEntryDto[];
  /** The instant relative dates are read against. */
  readonly now: Date;
  readonly selectedId?: string | null;
  readonly onSelect: (entry: OrganizationAuditEntryDto) => void;
}) {
  const { t } = useI18n();

  return (
    <>
      <div {...applyStyles(styles.desktopOnly)}>
        <Table aria-label={t("audit.table.label")} className={styles.table} dense>
          <TableHeader>
            <TableRow>
              <TableHead>{t("audit.column.date")}</TableHead>
              <TableHead>{t("audit.column.action")}</TableHead>
              <TableHead>{t("audit.column.actor")}</TableHead>
              <TableHead>{t("audit.column.object")}</TableHead>
              <TableHead>{t("audit.column.reason")}</TableHead>
              <TableHead align="end" className={styles.detailActionCell}>
                <span {...applyStyles(vis.srOnly)}>{t("audit.column.details")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {entries.map((entry) => {
              const actionLabel = auditActionLabel(entry.action, t);
              return (
                <TableRow
                  key={entry.id}
                  className={styles.clickableRow}
                  data-state={selectedId === entry.id ? "selected" : undefined}
                  onClick={() => onSelect(entry)}
                >
                  <TableCell className={styles.timeCell}>
                    <AuditTime now={now} occurredAt={entry.occurredAt} />
                  </TableCell>
                  <TableCell>
                    <AuditActionBadge action={entry.action} />
                  </TableCell>
                  <TableCell>
                    <AuditActor entry={entry} />
                  </TableCell>
                  <TableCell>
                    <AuditObjectLink entry={entry} />
                  </TableCell>
                  <TableCell>
                    {entry.reason ? (
                      <Text className={styles.reasonCell} tone="default">
                        {entry.reason}
                      </Text>
                    ) : (
                      <span aria-label={t("audit.noReason")} {...applyStyles(styles.emptyDash)}>
                        —
                      </span>
                    )}
                  </TableCell>
                  <TableCell align="end" className={styles.detailActionCell}>
                    <Button
                      aria-label={t("audit.detail.openFor", { action: actionLabel })}
                      dense
                      {...{ [AUDIT_DETAIL_TRIGGER]: entry.id }}
                      onClick={(event) => {
                        event.stopPropagation();
                        onSelect(entry);
                      }}
                      size="icon"
                      type="button"
                      variant="ghost"
                    >
                      <CaretRightIcon aria-hidden="true" size={16} />
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <div {...applyStyles(styles.mobileOnly)}>
        <ul aria-label={t("audit.table.label")} {...applyStyles(styles.mobileList)}>
          {entries.map((entry) => {
            const actionLabel = auditActionLabel(entry.action, t);
            return (
              <li key={entry.id} {...applyStyles(styles.mobileItem)}>
                <div {...applyStyles(styles.mobileRowTop)}>
                  <AuditActionBadge action={entry.action} />
                  <Caption as="span">
                    <AuditTime now={now} occurredAt={entry.occurredAt} />
                  </Caption>
                </div>
                <div {...applyStyles(styles.mobileRowMeta)}>
                  <AuditActor entry={entry} />
                  <AuditObjectLink entry={entry} />
                </div>
                {entry.reason ? (
                  <Caption as="p" className={styles.mobileReason}>
                    {entry.reason}
                  </Caption>
                ) : null}
                <div {...applyStyles(styles.mobileFooter)}>
                  <Button
                    aria-label={t("audit.detail.openFor", { action: actionLabel })}
                    dense
                    {...{ [AUDIT_DETAIL_TRIGGER]: entry.id }}
                    onClick={() => onSelect(entry)}
                    type="button"
                    variant="ghost"
                  >
                    {t("audit.detail.open")}
                    <CaretRightIcon aria-hidden="true" size={14} />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}
