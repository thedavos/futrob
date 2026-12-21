import { dataRows } from "@/shared/presentation/data-view/data-rows.styles.ts";
import { useId, useRef, useState, type ReactNode } from "react";
import { CaretDownIcon, ShieldIcon, UserIcon, CaretUpIcon } from "@phosphor-icons/react";
import type { CompetitionSanctionDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Button,
  Caption,
  EmptyState,
  EmptyStateCopy,
  EmptyStateTitle,
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  Skeleton,
  typography,
} from "@futrob/ui";
import { TeamShield } from "@/shared/presentation/competition-team-shield.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import { StatusBadge } from "@/shared/presentation/status/status-badge.tsx";
import { SanctionFilters } from "./sanction-filters.tsx";
import { groupSanctions, type SanctionSearch } from "./sanction-search.ts";
import {
  sanctionDetail,
  sanctionPlayerName,
  sanctionTeamName,
  sanctionTypeLabel,
} from "./sanction-view.ts";
import { styles } from "./sanction-groups.styles.ts";

type Action = (sanction: CompetitionSanctionDto) => ReactNode;
export type SanctionFiltersProps = {
  readonly search: SanctionSearch;
  readonly onSearchChange: (next: SanctionSearch) => void;
};

export function SanctionGroups({
  sanctions,
  action,
  search,
  onSearchChange,
}: SanctionFiltersProps & {
  readonly sanctions: readonly CompetitionSanctionDto[];
  readonly action: Action;
}) {
  const { t, locale } = useI18n();
  const [selected, setSelected] = useState<string | null>();
  const { teams, counts } = groupSanctions(sanctions, search);
  const current =
    selected === null || (selected && teams.has(selected)) ? selected : teams.keys().next().value;
  const date = getDateTimeFormat(locale, { day: "numeric", month: "short" });
  const id = useId();
  const full = getDateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  return (
    <section aria-label={t("sanctions.list.label")} {...applyStyles(styles.section)}>
      <SanctionFilters counts={counts} search={search} onChange={onSearchChange} />
      {teams.size === 0 ? (
        <EmptyState visual="filtered">
          <EmptyStateCopy>
            <EmptyStateTitle>{t("sanctions.filter.empty")}</EmptyStateTitle>
          </EmptyStateCopy>
          {!search.type && !search.target && (
            <Button dense variant="outline" onClick={() => onSearchChange({})}>
              {t("filters.clear")}
            </Button>
          )}
        </EmptyState>
      ) : (
        <div>
          {Array.from(teams, ([teamId, items], index) => {
            const first = items[0];
            if (!first) return null;
            const name = sanctionTeamName(first, t);
            const open = teamId === current;
            const revoked = items.filter((item) => item.revocation).length;
            const active = items.length - revoked;
            const panelId = `${id}-${index}`;
            const Caret = open ? CaretUpIcon : CaretDownIcon;
            return (
              <div key={teamId} {...applyStyles(styles.group, open && styles.open)}>
                <h2 {...applyStyles(styles.heading)}>
                  <button
                    type="button"
                    aria-expanded={open}
                    aria-controls={panelId}
                    onClick={() => setSelected(open ? null : teamId)}
                    {...applyStyles(styles.team, open && styles.selected)}
                  >
                    <span {...applyStyles(styles.shield)}>
                      <TeamShield name={name} />
                    </span>
                    <span {...applyStyles(styles.stack)}>
                      <span {...applyStyles(typography.body, styles.strong)}>{name}</span>
                      <span {...applyStyles(typography.caption, styles.muted)}>
                        {t("sanctions.group.count", { count: items.length })} ·{" "}
                        <time dateTime={first.imposedAt}>
                          {date.format(new Date(first.imposedAt))}
                        </time>
                      </span>
                    </span>
                    <span {...applyStyles(styles.totals)}>
                      {active > 0 && (
                        <StatusBadge
                          domain="sanction"
                          appearance="inline"
                          status="active"
                          label={t("sanctions.group.active", { count: active })}
                        />
                      )}
                      {revoked > 0 && (
                        <StatusBadge
                          domain="sanction"
                          appearance="inline"
                          status="revoked"
                          label={t("sanctions.group.revoked", { count: revoked })}
                        />
                      )}
                    </span>
                    <Caret
                      aria-hidden
                      size={16}
                      {...applyStyles(styles.muted, open && dataRows.accent)}
                    />
                  </button>
                </h2>
                <div id={panelId} hidden={!open}>
                  {open && (
                    <div {...applyStyles(styles.rows)}>
                      {items.map((row) => (
                        <SanctionRow
                          key={row.id}
                          row={row}
                          action={action}
                          date={date}
                          full={full}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function SanctionRow({
  row,
  full,
  date,
  action,
}: {
  readonly row: CompetitionSanctionDto;
  readonly date: Intl.DateTimeFormat;
  readonly full: Intl.DateTimeFormat;
  readonly action: Action;
}) {
  const { t } = useI18n();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const player = row.targetType === "player";
  const target = player ? sanctionPlayerName(row, t) : t("sanctions.target.team");
  const type = sanctionTypeLabel(row.type, t);
  const amount = sanctionDetail(row, t);
  const revoked = row.revocation;
  const badge = <StatusBadge domain="sanction" status={revoked ? "revoked" : "active"} />;
  const controls = revoked ? null : action(row);
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();
  const Caret = expanded ? CaretUpIcon : CaretDownIcon;
  const Icon = player ? UserIcon : ShieldIcon;
  const summaryLabel = t("sanctions.detail.summary", {
    target: player ? target : sanctionTeamName(row, t),
    date: full.format(new Date(row.imposedAt)),
  });
  return (
    <Sheet>
      <div {...applyStyles(styles.record, expanded && styles.highlight)}>
        <SheetTrigger render={<button type="button" {...applyStyles(styles.row)} />}>
          <span {...applyStyles(styles.symbol)}>
            <Icon size={16} aria-hidden />
          </span>
          <span {...applyStyles(styles.stack, styles.person)}>
            <span {...applyStyles(typography.body, styles.strong)}>{target}</span>
            {player && (
              <span {...applyStyles(typography.caption, styles.muted, styles.desktop)}>
                {t("sanctions.target.player")}
              </span>
            )}
          </span>
          <span {...applyStyles(styles.stack, styles.kind)}>
            <span {...applyStyles(typography.body, styles.kindLabel)}>{type}</span>
            {amount && row.type !== "administrative_defeat" && (
              <span {...applyStyles(typography.caption, styles.muted)}>{amount}</span>
            )}
          </span>
          <span {...applyStyles(typography.body, styles.reason)}>
            {expanded ? null : row.reason}
          </span>
          <time
            dateTime={row.imposedAt}
            title={full.format(new Date(row.imposedAt))}
            {...applyStyles(typography.caption, styles.date)}
          >
            {date.format(new Date(row.imposedAt))}
          </time>
          <span {...applyStyles(styles.status)}>{badge}</span>
        </SheetTrigger>
        <button
          type="button"
          aria-label={summaryLabel}
          aria-expanded={expanded}
          aria-controls={expanded ? panelId : undefined}
          onClick={() => setExpanded((value) => !value)}
          {...applyStyles(dataRows.disclosure)}
        >
          <Caret aria-hidden size={15} />
        </button>
        {expanded ? (
          <div id={panelId} {...applyStyles(styles.inline)}>
            <div {...applyStyles(styles.stack)}>
              <Caption>
                {t("sanctions.column.reason")} ·{" "}
                <time dateTime={row.imposedAt}>{full.format(new Date(row.imposedAt))}</time>
              </Caption>
              <p {...applyStyles(typography.body, styles.copy)}>{row.reason}</p>
            </div>
            {revoked ? (
              <div {...applyStyles(styles.stack)}>
                <Caption>
                  {t("sanctions.status.revoked")} ·{" "}
                  <time dateTime={revoked.revokedAt}>
                    {full.format(new Date(revoked.revokedAt))}
                  </time>
                </Caption>
                <p {...applyStyles(typography.body, styles.copy)}>{revoked.reason}</p>
              </div>
            ) : (
              <div {...applyStyles(styles.stack)}>
                <Caption>{t("sanctions.detail.effect")}</Caption>
                <p {...applyStyles(typography.body)}>{t(`sanctions.effect.${row.type}`)}</p>
              </div>
            )}
          </div>
        ) : null}
      </div>
      <SheetContent initialFocus={titleRef} side="adaptive" closeLabel={t("common.close")}>
        <SheetHeader>
          <SheetTitle ref={titleRef} tabIndex={-1}>
            {t("sanctions.detail.title")}
          </SheetTitle>
          <SheetDescription>
            {sanctionTeamName(row, t)}
            {player ? ` · ${target}` : ""}
          </SheetDescription>
        </SheetHeader>
        <SheetBody>
          <div {...applyStyles(styles.detail)}>
            <div {...applyStyles(styles.summary)}>
              <div {...applyStyles(styles.stack)}>
                <h3 {...applyStyles(typography.title)}>{type}</h3>
                {amount && <Caption>{amount}</Caption>}
              </div>
              {badge}
            </div>
            <div {...applyStyles(styles.stack)}>
              <Caption>
                {t("sanctions.column.imposedAt")} ·{" "}
                <time dateTime={row.imposedAt}>{full.format(new Date(row.imposedAt))}</time>
              </Caption>
              <p {...applyStyles(typography.body, styles.copy)}>{row.reason}</p>
            </div>
            {revoked && (
              <div {...applyStyles(styles.stack)}>
                <Caption>
                  {t("sanctions.status.revoked")} ·{" "}
                  <time dateTime={revoked.revokedAt}>
                    {full.format(new Date(revoked.revokedAt))}
                  </time>
                </Caption>
                <p {...applyStyles(typography.body, styles.copy)}>{revoked.reason}</p>
              </div>
            )}
            {(!revoked || row.type === "administrative_defeat") && (
              <div {...applyStyles(styles.stack)}>
                <Caption>{t("sanctions.detail.effect")}</Caption>
                <p {...applyStyles(typography.body)}>
                  {t(revoked ? "sanctions.effect.revokedDefeat" : `sanctions.effect.${row.type}`)}
                </p>
              </div>
            )}
            <details {...applyStyles(typography.caption, styles.muted)}>
              <summary {...applyStyles(styles.disclosure)}>{t("sanctions.detail.audit")}</summary>
              <p>
                {t("sanctions.column.imposedAt")} · {t("audit.detail.actorId")} ·{" "}
                {row.imposedByActorId}
              </p>
              <p>
                {t("audit.detail.correlationId")} · {row.requestId}
              </p>
              {revoked && (
                <>
                  <p>
                    {t("sanctions.status.revoked")} · {t("audit.detail.actorId")} ·{" "}
                    {revoked.actorId}
                  </p>
                  <p>
                    {t("audit.detail.correlationId")} · {revoked.requestId}
                  </p>
                </>
              )}
            </details>
          </div>
        </SheetBody>
        {controls && <SheetFooter>{controls}</SheetFooter>}
      </SheetContent>
    </Sheet>
  );
}

export function SanctionGroupsSkeleton() {
  return (
    <div aria-hidden {...applyStyles(styles.section)}>
      <div {...applyStyles(styles.toolbar)}>
        <Skeleton {...applyStyles(styles.controlBone)} />
        <Skeleton {...applyStyles(styles.controlBone)} />
      </div>
      <div>
        {[0, 1, 2, 3, 4].map((index) => (
          <div key={index} {...applyStyles(styles.team)}>
            <Skeleton {...applyStyles(styles.shieldBone)} />
            <div {...applyStyles(styles.stack)}>
              <Skeleton {...applyStyles(styles.nameBone)} />
              <Skeleton {...applyStyles(styles.captionBone)} />
            </div>
            <Skeleton {...applyStyles(styles.badgeBone)} />
          </div>
        ))}
      </div>
    </div>
  );
}
