"use client";

import { useId, useRef, type RefObject } from "react";
import {
  ArrowUpRightIcon,
  CaretDownIcon,
  FunnelSimpleIcon,
  CaretLeftIcon,
  CaretRightIcon,
  TrophyIcon,
  UserIcon,
} from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import type { OrganizationAuditEntryDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Avatar,
  AvatarFallback,
  Badge,
  Body,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Button,
  Caption,
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  Text,
  TextLink,
  vis,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import type { AuditFilters } from "./audit-filters.tsx";
import { auditActionBadgeMeta, auditActionLabel, auditObjectMeta } from "./audit-labels.ts";
import {
  auditActorHeadingKey,
  auditActorInitials,
  auditHeadline,
  auditObjectLabel,
  auditRelativeTime,
} from "./audit-narrative.ts";
import { AuditTechnicalDetails } from "./audit-technical-details.tsx";
import { AUDIT_DETAIL_TRIGGER } from "./competition-audit-model.ts";
import { styles } from "./audit.styles.ts";

/** The control that opened this event, when it is still on screen (desktop row or phone card). */
function detailTrigger(entryId: string): HTMLElement | null {
  const triggers = [...document.querySelectorAll<HTMLElement>(`[${AUDIT_DETAIL_TRIGGER}]`)].filter(
    (element) => element.getAttribute(AUDIT_DETAIL_TRIGGER) === entryId,
  );
  return triggers.find((element) => element.getClientRects().length > 0) ?? triggers[0] ?? null;
}

/**
 * One sheet for the whole page: the page owns which event is shown (by ID, from the rows on
 * screen) and whether it is open. Previous and Next walk the visible rows without closing it.
 */
export function AuditDetailSheet({
  entry,
  open,
  now,
  position,
  filters,
  competitionScoped,
  competitionName,
  entries,
  onSelect,
  onPrevious,
  onNext,
  onClose,
  onFilter,
}: {
  /** Stays set while the sheet animates closed, so its content does not blank out. */
  readonly entry: OrganizationAuditEntryDto | null;
  readonly open: boolean;
  readonly now: Date;
  /** One-based position of `entry` among the visible rows. */
  readonly position: { readonly index: number; readonly total: number } | null;
  readonly filters: AuditFilters;
  /** The competition audit keeps its competition fixed: no competition shortcut there. */
  readonly competitionScoped: boolean;
  readonly competitionName?: string;
  /** Absent at the first visible row. */
  readonly entries: readonly OrganizationAuditEntryDto[];
  readonly onSelect: (index: number) => void;
  readonly onPrevious?: () => void;
  /** Absent at the last visible row. */
  readonly onNext?: () => void;
  readonly onClose: () => void;
  readonly onFilter: (filters: AuditFilters) => void;
}) {
  const { t } = useI18n();
  const positionId = useId();
  // Open on the headline: it names the event, and the body stays scrolled to the top on short
  // screens instead of jumping to the first control.
  const titleRef = useRef<HTMLHeadingElement>(null);

  return (
    <Sheet open={open && entry !== null} onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <SheetContent
        closeLabel={t("audit.detail.close")}
        finalFocus={() => (entry ? detailTrigger(entry.id) : null)}
        initialFocus={titleRef}
        side="adaptive"
      >
        {entry ? (
          <AuditDetailContent
            competitionName={competitionName}
            competitionScoped={competitionScoped}
            entry={entry}
            filters={filters}
            now={now}
            onClose={onClose}
            onFilter={onFilter}
            onNext={onNext}
            entries={entries}
            onSelect={onSelect}
            onPrevious={onPrevious}
            position={position}
            positionId={positionId}
            titleRef={titleRef}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function AuditDetailContent({
  entry,
  now,
  position,
  positionId,
  filters,
  competitionScoped,
  competitionName,
  entries,
  onSelect,
  onPrevious,
  onNext,
  onClose,
  onFilter,
  titleRef,
}: {
  readonly entry: OrganizationAuditEntryDto;
  readonly now: Date;
  readonly position: { readonly index: number; readonly total: number } | null;
  readonly positionId: string;
  readonly filters: AuditFilters;
  readonly competitionScoped: boolean;
  readonly competitionName?: string;
  readonly entries: readonly OrganizationAuditEntryDto[];
  readonly onSelect: (index: number) => void;
  readonly onPrevious?: () => void;
  readonly onNext?: () => void;
  readonly onClose: () => void;
  readonly onFilter: (filters: AuditFilters) => void;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
}) {
  const { t, locale } = useI18n();
  const badgeMeta = auditActionBadgeMeta(entry.action);
  const BadgeIcon = badgeMeta.icon;
  const objectMeta = auditObjectMeta(entry.object.type, t);
  const ObjectIcon = objectMeta.icon;
  const objectLabel = auditObjectLabel(entry, t);
  const headline = auditHeadline(entry, t);
  const eventTime = getDateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const exact = getDateTimeFormat(locale, { dateStyle: "long", timeStyle: "medium" }).format(
    new Date(entry.occurredAt),
  );

  const narrowByActor =
    entry.actorId && entry.actorId !== filters.actorId ? entry.actorId : undefined;
  const narrowByCompetition =
    !competitionScoped && entry.competitionId && entry.competitionId !== filters.competitionId
      ? entry.competitionId
      : undefined;
  const narrow = (next: AuditFilters) => {
    onFilter(next);
    onClose();
  };
  const positionLabel = position
    ? t("audit.detail.position", { index: position.index, total: position.total })
    : null;

  return (
    <>
      <SheetHeader>
        <div {...applyStyles(styles.sheetHeaderMeta)}>
          <Badge variant={badgeMeta.variant}>
            {BadgeIcon ? <BadgeIcon aria-hidden="true" {...applyStyles(styles.badgeIcon)} /> : null}
            {auditActionLabel(entry.action, t)}
          </Badge>
          <Caption as="span">
            {/* Plain text: the exact time is the description below, and a focusable tooltip
                here would take the sheet's initial focus. */}
            <time dateTime={entry.occurredAt}>
              {auditRelativeTime(entry.occurredAt, now, locale)}
            </time>
          </Caption>
        </div>
        <SheetTitle className={styles.sheetTitle} ref={titleRef} tabIndex={-1}>
          {headline}
        </SheetTitle>
        <SheetDescription>
          <time dateTime={entry.occurredAt}>{exact}</time>
        </SheetDescription>
      </SheetHeader>

      <SheetBody key={entry.id}>
        <div {...applyStyles(styles.sheetBodyStack)}>
          <section {...applyStyles(styles.sheetSection)}>
            <h3 {...applyStyles(styles.sheetLabel)}>{t("audit.detail.object")}</h3>
            <div {...applyStyles(styles.objectCell)}>
              <ObjectIcon aria-hidden="true" {...applyStyles(styles.objectIcon)} />
              {entry.object.href ? (
                <TextLink className={styles.sheetLink} render={<Link to={entry.object.href} />}>
                  {objectLabel}
                </TextLink>
              ) : (
                <Text tone="default">{objectLabel}</Text>
              )}
              {entry.object.label ? <Caption>· {objectMeta.label}</Caption> : null}
              {entry.object.href ? (
                <Button
                  dense
                  nativeButton={false}
                  render={<Link to={entry.object.href} />}
                  role="link"
                  variant="ghost"
                  size="icon"
                  aria-label={t("audit.detail.openObject")}
                >
                  <ArrowUpRightIcon aria-hidden="true" size={14} />
                </Button>
              ) : null}
            </div>
          </section>

          {entry.reason ? (
            <section {...applyStyles(styles.sheetSection)}>
              <h3 {...applyStyles(styles.sheetLabel)}>{t("audit.detail.reason")}</h3>
              <div {...applyStyles(styles.reasonBlock)}>
                <Body>{entry.reason}</Body>
              </div>
            </section>
          ) : null}

          <section {...applyStyles(styles.sheetSection, styles.filterRow)}>
            <div {...applyStyles(styles.rowLabel)}>
              <h3 {...applyStyles(styles.sheetLabel)}>{t(auditActorHeadingKey(entry))}</h3>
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
                <Text tone={entry.actorName ? "default" : "muted"} weight="medium">
                  {entry.actorName ??
                    t(entry.actorId ? "audit.detail.unnamedActor" : "audit.systemActor")}
                </Text>
              </div>
            </div>
            {narrowByActor ? (
              <Button
                dense
                variant="ghost"
                type="button"
                className={styles.inlineFilter}
                aria-label={t("audit.detail.filterByActor")}
                onClick={() => narrow({ ...filters, actorId: narrowByActor })}
              >
                <FunnelSimpleIcon size={14} aria-hidden="true" />
                {t("audit.detail.filter")}
              </Button>
            ) : null}
          </section>

          {/* Without the catalog (a reader may lack competitions.read) the event still names
              its scope: no link to a page the reader may be denied, and the ID stays in the
              technical details. */}
          {!competitionScoped && entry.competitionId ? (
            <section {...applyStyles(styles.sheetSection, styles.filterRow)}>
              <div {...applyStyles(styles.rowLabel)}>
                <h3 {...applyStyles(styles.sheetLabel)}>{t("audit.detail.competition")}</h3>
                <div {...applyStyles(styles.objectCell)}>
                  <TrophyIcon aria-hidden="true" {...applyStyles(styles.objectIcon)} />
                  {competitionName ? (
                    <TextLink
                      className={styles.sheetLink}
                      render={
                        <Link
                          params={{
                            orgId: entry.organizationId,
                            competitionId: entry.competitionId,
                          }}
                          to="/orgs/$orgId/competitions/$competitionId"
                        />
                      }
                    >
                      {competitionName}
                    </TextLink>
                  ) : (
                    <Text tone="muted">{t("audit.detail.unnamedCompetition")}</Text>
                  )}
                </div>
              </div>
              {narrowByCompetition ? (
                <Button
                  dense
                  variant="ghost"
                  type="button"
                  className={styles.inlineFilter}
                  aria-label={t("audit.detail.filterByCompetition")}
                  onClick={() => narrow({ ...filters, competitionId: narrowByCompetition })}
                >
                  <FunnelSimpleIcon size={14} aria-hidden="true" />
                  {t("audit.detail.filter")}
                </Button>
              ) : null}
            </section>
          ) : null}

          {entries.length > 1 ? (
            <Collapsible>
              <CollapsibleTrigger className={styles.technicalTrigger}>
                <span>{t("audit.detail.pageEvents")}</span>
                <CaretDownIcon aria-hidden="true" {...applyStyles(styles.technicalCaret)} />
              </CollapsibleTrigger>
              <CollapsibleContent>
                <ol {...applyStyles(styles.eventList)}>
                  {entries.map((item, index) => (
                    <li key={item.id}>
                      <Button
                        dense
                        type="button"
                        variant="ghost"
                        aria-current={entry.id === item.id ? "true" : undefined}
                        className={styles.eventJump}
                        onClick={() => {
                          onSelect(index);
                          titleRef.current?.focus({ preventScroll: true });
                        }}
                      >
                        <span
                          aria-hidden="true"
                          {...applyStyles(
                            styles.eventDot,
                            entry.id === item.id && styles.currentDot,
                          )}
                        />
                        <span {...applyStyles(styles.rowLabel)}>
                          {auditHeadline(item, t)}
                          <Caption as="span">{eventTime.format(new Date(item.occurredAt))}</Caption>
                        </span>
                      </Button>
                    </li>
                  ))}
                </ol>
              </CollapsibleContent>
            </Collapsible>
          ) : null}
          <AuditTechnicalDetails entry={entry} />
        </div>
      </SheetBody>

      <SheetFooter className={styles.sheetFooter}>
        <nav aria-label={t("audit.detail.navigation")} {...applyStyles(styles.sheetPager)}>
          <Button
            aria-describedby={positionLabel ? positionId : undefined}
            dense
            disabled={!onPrevious}
            focusableWhenDisabled
            onClick={onPrevious}
            type="button"
            variant="ghost"
            className={styles.pagerAction}
          >
            <CaretLeftIcon aria-hidden="true" size={14} />
            {t("audit.detail.previous")}
          </Button>
          {positionLabel ? (
            <Caption as="span" className={styles.sheetPosition} id={positionId}>
              {positionLabel}
            </Caption>
          ) : null}
          <Button
            aria-describedby={positionLabel ? positionId : undefined}
            dense
            disabled={!onNext}
            focusableWhenDisabled
            onClick={onNext}
            type="button"
            variant="ghost"
            className={styles.pagerAction}
          >
            {t("audit.detail.next")}
            <CaretRightIcon aria-hidden="true" size={14} />
          </Button>
        </nav>
        {/* Walking events keeps focus on the pager; say where it landed. */}
        <span aria-live="polite" {...applyStyles(vis.srOnly)}>
          {positionLabel ? `${positionLabel}: ${headline}` : headline}
        </span>
      </SheetFooter>
    </>
  );
}
