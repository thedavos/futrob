import { dataRows } from "@/shared/presentation/data-view/data-rows.styles.ts";
import { useId } from "react";
import { Link } from "@tanstack/react-router";
import {
  KeyIcon,
  UserSwitchIcon,
  BuildingsIcon,
  TrophyIcon,
  CaretDownIcon,
  CaretRightIcon,
  CaretUpIcon,
  ChatTextIcon,
  UsersThreeIcon,
  UserCheckIcon,
  UserMinusIcon,
} from "@phosphor-icons/react";
import type { OrganizationAuditEntryDto as AuditEntry } from "@futrob/api-contracts";
import { calendarDaysBetween } from "@futrob/shared-kernel";
import { applyStyles, Avatar, AvatarFallback, Caption, typography, vis } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";

import { auditActionBadgeMeta, auditActionLabel, auditObjectMeta } from "./audit-labels.ts";
import {
  auditActorInitials,
  auditActorSubject,
  auditHeadline,
  auditObjectLabel,
  AUDIT_SYSTEM_DECIDED_ACTIONS,
} from "./audit-narrative.ts";
import { AUDIT_DETAIL_TRIGGER, groupAuditEntries } from "./competition-audit-model.ts";
import { styles } from "./competition-audit.styles.ts";

function ActionMark({ entry }: { readonly entry: AuditEntry }) {
  const { t } = useI18n();
  const meta = auditActionBadgeMeta(entry.action);
  const Icon =
    meta.icon ??
    (entry.action === "authorization.organization-role.changed"
      ? UserSwitchIcon
      : entry.action.startsWith("authorization.grant.")
        ? KeyIcon
        : undefined) ??
    (entry.action === "competitions.entry_approved"
      ? UserCheckIcon
      : entry.action === "competitions.entry_rejected"
        ? UserMinusIcon
        : entry.action === "competitions.entry_registered"
          ? UsersThreeIcon
          : auditObjectMeta(entry.object.type, t).icon);
  return (
    <span
      {...applyStyles(
        styles.symbol,
        entry.action.startsWith("authorization.") && styles.access,
        meta.variant === "approved" && styles.approved,
        meta.variant === "warning" && styles.warning,
        meta.variant === "destructive" && styles.danger,
      )}
    >
      <Icon aria-hidden size={17} />
    </span>
  );
}

type EventsProps = {
  readonly now: Date;
  readonly onSelect: (entry: AuditEntry) => void;
};

export function AuditEvent({
  entry,
  view = "timeline",
  scopeLabel,
  connected = false,
  now,
  onSelect,
}: EventsProps & {
  readonly entry: AuditEntry;
  readonly view?: "timeline" | "resource" | "scope";
  readonly scopeLabel?: string;
  readonly connected?: boolean;
}) {
  const { locale, t } = useI18n();
  const byScope = view === "scope";
  const byResource = view === "resource";
  const timeline = view === "timeline";
  const description = useId();
  const action = auditActionLabel(entry.action, t);
  const actor = auditActorSubject(entry, t);
  const headline = auditHeadline(entry, t);
  const object = auditObjectLabel(entry, t);
  // An unnamed sync job adds no context beyond the action. Its reference stays in the sheet.
  const unnamedSync =
    (byScope || scopeLabel) &&
    entry.object.type === "sync_job" &&
    !entry.object.label &&
    !entry.object.href;

  const noActor =
    unnamedSync &&
    !entry.actorId &&
    !entry.actorName &&
    !AUDIT_SYSTEM_DECIDED_ACTIONS.has(entry.action);
  const date = new Date(entry.occurredAt);
  const exact = getDateTimeFormat(locale, { dateStyle: "long", timeStyle: "medium" }).format(date);
  const time = (
    <time
      title={exact}
      dateTime={entry.occurredAt}
      {...applyStyles(typography.caption, styles.time)}
    >
      {!timeline && calendarDaysBetween(date, now) !== 0 ? (
        <span>{getDateTimeFormat(locale, { day: "numeric", month: "short" }).format(date)}</span>
      ) : null}
      {getDateTimeFormat(locale, {
        hour: "2-digit",
        minute: "2-digit",
        second: unnamedSync ? "2-digit" : undefined,
        hourCycle: "h23",
      }).format(date)}
    </time>
  );
  return (
    <li
      {...applyStyles(
        styles.item,
        dataRows.compact,
        connected && styles.rail,
        byResource && styles.groupItem,
        Boolean(scopeLabel) && styles.withScope,
        Boolean(scopeLabel) && connected && styles.scopeRail,

        byScope && styles.scopeItem,
      )}
    >
      <button
        type="button"
        aria-label={t("audit.detail.openFor", { action })}
        aria-describedby={description}
        title={exact}
        {...{ [AUDIT_DETAIL_TRIGGER]: entry.id }}
        onClick={() => onSelect(entry)}
        {...applyStyles(styles.trigger)}
      >
        <CaretRightIcon aria-hidden size={15} />
      </button>
      {timeline ? time : null}
      <ActionMark entry={entry} />
      <div {...applyStyles(styles.words)}>
        <span
          id={description}
          {...applyStyles(typography.body, styles.heading, byResource && styles.groupHeading)}
        >
          {byScope || noActor ? (
            <strong>{action}</strong>
          ) : byResource ? (
            <>
              <strong>{action}</strong>
              {!AUDIT_SYSTEM_DECIDED_ACTIONS.has(entry.action) ? (
                <span {...applyStyles(typography.caption, styles.actor)}>{actor}</span>
              ) : null}
            </>
          ) : headline.startsWith(actor) && !AUDIT_SYSTEM_DECIDED_ACTIONS.has(entry.action) ? (
            <>
              <strong>{actor}</strong>
              {headline.slice(actor.length)}
            </>
          ) : (
            headline
          )}
          <span {...applyStyles(vis.srOnly)}>
            {" "}
            {object} · {exact} {scopeLabel}{" "}
            {byScope && !AUDIT_SYSTEM_DECIDED_ACTIONS.has(entry.action) ? actor : null}
          </span>
        </span>
        {noActor && timeline ? (
          <span {...applyStyles(typography.caption, styles.target)}>{t("audit.systemActor")}</span>
        ) : null}
        {!byResource && !unnamedSync ? (
          <div {...applyStyles(typography.caption, styles.target)}>
            {entry.object.href ? (
              <Link to={entry.object.href} {...applyStyles(styles.resourceLink)}>
                {object}
              </Link>
            ) : (
              object
            )}
          </div>
        ) : null}
        {timeline && entry.reason ? (
          <div {...applyStyles(typography.caption, styles.reason)}>
            <ChatTextIcon aria-hidden size={14} />
            <span {...applyStyles(styles.excerpt)}>{entry.reason}</span>
          </div>
        ) : null}
      </div>
      {scopeLabel ? (
        <span {...applyStyles(typography.caption, styles.scopeLabel)}>
          {entry.competitionId ? (
            <TrophyIcon size={15} aria-hidden />
          ) : (
            <BuildingsIcon size={15} aria-hidden />
          )}
          {scopeLabel}
        </span>
      ) : null}
      {byScope ? (
        <span {...applyStyles(typography.caption, styles.scopeActor)}>
          {AUDIT_SYSTEM_DECIDED_ACTIONS.has(entry.action) ? null : (
            <>
              {entry.actorName ? (
                <Avatar aria-hidden className={styles.initials}>
                  <AvatarFallback>{auditActorInitials(entry.actorName)}</AvatarFallback>
                </Avatar>
              ) : null}
              {noActor ? t("audit.systemActor") : actor}
            </>
          )}
        </span>
      ) : null}
      {!timeline ? time : null}
    </li>
  );
}

export function AuditTimeline({
  entries,
  scopeName,
  ...props
}: EventsProps & {
  readonly entries: readonly AuditEntry[];
  readonly scopeName?: (entry: AuditEntry) => string;
}) {
  const { t, locale } = useI18n();
  const dateFormat = getDateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric" });
  const days = groupAuditEntries(entries, (entry) => dateFormat.format(new Date(entry.occurredAt)));
  return (
    <div {...applyStyles(styles.timeline)}>
      {days.map(({ key: date, events: rows }) => {
        const diff = calendarDaysBetween(new Date(rows[0]!.occurredAt), props.now);
        const relative =
          diff === 0 ? t("activity.day.today") : diff === 1 ? t("activity.day.yesterday") : null;
        return (
          <section key={date}>
            <h2 {...applyStyles(typography.body, styles.day)}>
              {relative ?? date}
              {relative ? <Caption as="span">{date}</Caption> : null}
            </h2>
            <ul {...applyStyles(styles.list)}>
              {rows.map((entry, index) => (
                <AuditEvent
                  scopeLabel={scopeName?.(entry)}
                  connected={index < rows.length - 1}
                  key={entry.id}
                  entry={entry}
                  {...props}
                />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

export function AuditResources({
  groups,
  expanded,
  onExpand,
  ...props
}: EventsProps & {
  readonly groups: ReturnType<typeof groupAuditEntries>;
  readonly expanded: string | null | undefined;
  readonly onExpand: (key: string | null) => void;
}) {
  const { t, locale } = useI18n();
  const active =
    expanded === null
      ? null
      : (groups.find((group) => group.key === expanded)?.key ?? groups[0]?.key);
  const when = getDateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  return (
    <div>
      <Caption as="p" className={styles.intro}>
        {t("audit.view.pageOnly")}
      </Caption>
      {groups.map(({ key, events }) => {
        const latest = events[0]!;
        const open = key === active;
        const meta = auditObjectMeta(
          latest.action.startsWith("competitions.entry_") && latest.object.label
            ? "team"
            : latest.object.type,
          t,
        );
        const Icon = meta.icon;
        const Caret = open ? CaretUpIcon : CaretDownIcon;
        return (
          <section key={key} {...applyStyles(styles.group, open && styles.open)}>
            <h2 {...applyStyles(styles.groupTitle)}>
              <button
                type="button"
                aria-expanded={open}
                onClick={() => onExpand(open ? null : key)}
                {...applyStyles(styles.groupButton, open && styles.selected)}
              >
                <Icon size={23} aria-hidden />
                <span {...applyStyles(styles.words)}>
                  <span {...applyStyles(typography.body, styles.primary)}>
                    {auditObjectLabel(latest, t)}
                  </span>
                  <span {...applyStyles(typography.caption, styles.secondary)}>
                    {meta.label} · {auditActionLabel(latest.action, t)}
                  </span>
                </span>
                <span {...applyStyles(typography.caption, styles.count)}>
                  {t("audit.view.count", { count: events.length })}
                </span>
                <time
                  dateTime={latest.occurredAt}
                  {...applyStyles(typography.caption, styles.last)}
                >
                  {when.format(new Date(latest.occurredAt))}
                </time>
                <Caret size={15} aria-hidden />
              </button>
            </h2>
            {open ? (
              <ul {...applyStyles(styles.list, styles.events)}>
                {events.map((entry) => (
                  <AuditEvent key={entry.id} entry={entry} view="resource" {...props} />
                ))}
              </ul>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
