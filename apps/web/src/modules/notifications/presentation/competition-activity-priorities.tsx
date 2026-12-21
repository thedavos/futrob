import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowUpRightIcon, CaretRightIcon, ScalesIcon } from "@phosphor-icons/react";
import { applyStyles, Button, Caption, typography } from "@futrob/ui";
import type { ActivityEntryDto } from "@futrob/api-contracts";
import stadium from "@/assets/landing-stadium-small.webp";
import { TeamShield } from "@/shared/presentation/competition-team-shield.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import { activityDayGroup } from "./activity-filters.ts";
import { competitionActivityAction, competitionActivityRow } from "./competition-activity-view.ts";
import { styles } from "./competition-activity.styles.ts";

function Subject({
  entry,
  fallback,
}: {
  readonly entry: ActivityEntryDto;
  readonly fallback?: string;
}) {
  const { encounterLabel, teamName, competitionName } = entry.subject;
  // The snapshot only carries a label, so keep ambiguous or incomplete matchups intact.
  const sides = encounterLabel?.split(" vs ");
  const names =
    sides?.length === 2 && sides.every((side) => side.trim())
      ? sides
      : [encounterLabel ?? teamName ?? competitionName ?? fallback];
  return (
    <div {...applyStyles(styles.teams)}>
      {names.map((name, index) =>
        name ? (
          <div key={index} {...applyStyles(typography.title, styles.team)}>
            {teamName || sides?.length === 2 ? (
              <span {...applyStyles(styles.crest)}>
                <TeamShield name={name} />
              </span>
            ) : null}
            {name}
          </div>
        ) : null,
      )}
    </div>
  );
}

export function CompetitionActivityPriorities({
  entries,
  organization = false,
  now,
  name,
  more,
  onShowAll,
}: {
  readonly organization?: boolean;
  readonly entries: readonly ActivityEntryDto[];
  readonly now: Date;
  readonly name?: string;
  readonly more: boolean;
  readonly onShowAll: () => void;
}) {
  const { locale, t } = useI18n();
  const [selected, setSelected] = useState<string | null>(null);
  const current = entries.find((entry) => entry.id === selected) ?? entries[0];
  if (!current) return null;
  const others = entries.filter((entry) => entry.id !== current.id);
  const view = competitionActivityRow(current, now);
  const Icon = current.kind === "match_dispute" ? ScalesIcon : view.icon;
  const time = getDateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const day = getDateTimeFormat(locale, { day: "numeric", month: "short" });
  const when = getDateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  return (
    <section
      aria-label={t("activity.filter.pending")}
      {...applyStyles(styles.hero, !!others.length && styles.split)}
    >
      <div {...applyStyles(styles.pitch)}>
        <img src={stadium} alt="" data-outline="none" {...applyStyles(styles.photo)} />
        <div aria-live="polite" aria-atomic="true" {...applyStyles(styles.headline)}>
          <h2
            {...applyStyles(
              typography.body,
              styles.topic,
              current.kind === "match_dispute" && styles.danger,
            )}
          >
            <Icon aria-hidden size={17} />
            {t(view.titleKey)}
          </h2>
          <Subject entry={current} fallback={name} />
        </div>
        <div {...applyStyles(styles.actions)}>
          {view.destination ? (
            <Button dense role="link" render={<Link {...view.destination} />}>
              {t(competitionActivityAction(view))}
              <ArrowUpRightIcon aria-hidden size={16} />
            </Button>
          ) : null}
          <div {...applyStyles(styles.context)}>
            {organization && current.subject.competitionName ? (
              <span {...applyStyles(typography.caption, styles.title)}>
                {current.subject.competitionName}
              </span>
            ) : null}
            <time
              dateTime={current.expiresAt ?? current.lastEventAt}
              {...applyStyles(typography.caption, styles.time)}
            >
              {current.expiresAt
                ? t("activity.personal.deadline", {
                    date: day.format(new Date(current.expiresAt)),
                    time: time.format(new Date(current.expiresAt)),
                  })
                : when.format(view.at)}
            </time>
          </div>
        </div>
      </div>
      {others.length ? (
        <div {...applyStyles(styles.others)}>
          {!organization ? (
            <div {...applyStyles(styles.between)}>
              <h2 {...applyStyles(typography.body, styles.title)}>
                {t("activity.competition.others")}{" "}
                {!more ? (
                  <span {...applyStyles(typography.caption, styles.count)}>{others.length}</span>
                ) : null}
              </h2>
              {more ? (
                <Button variant="link" dense type="button" onClick={onShowAll}>
                  {t("activity.competition.open")}
                </Button>
              ) : null}
            </div>
          ) : null}
          <div {...applyStyles(styles.options)}>
            {others.map((entry, index) => {
              const other = competitionActivityRow(entry, now);
              const Badge = entry.kind === "match_dispute" ? ScalesIcon : other.icon;
              return (
                <button
                  type="button"
                  key={index}
                  {...applyStyles(styles.option)}
                  onClick={() => setSelected(entry.id)}
                >
                  <span
                    {...applyStyles(styles.badge, entry.kind === "match_dispute" && styles.urgent)}
                  >
                    <Badge aria-hidden size={17} />
                  </span>
                  <span {...applyStyles(styles.copy)}>
                    <span {...applyStyles(typography.body, styles.title)}>{t(other.titleKey)}</span>
                    {organization && entry.subject.competitionName ? (
                      <Caption as="span">
                        {entry.subject.competitionName}
                        {entry.expiresAt
                          ? " · " +
                            t("activity.personal.deadline", {
                              date: day.format(new Date(entry.expiresAt)),
                              time: time.format(new Date(entry.expiresAt)),
                            })
                          : null}
                      </Caption>
                    ) : null}
                    {other.subtitle ? <Caption as="span">{other.subtitle}</Caption> : null}
                  </span>
                  <time
                    dateTime={entry.lastEventAt}
                    title={when.format(other.at)}
                    {...applyStyles(typography.caption, styles.stamp)}
                  >
                    {activityDayGroup(other.at, now) === "today"
                      ? time.format(other.at)
                      : day.format(other.at)}
                  </time>
                  <CaretRightIcon aria-hidden size={16} {...applyStyles(styles.caret)} />
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </section>
  );
}
