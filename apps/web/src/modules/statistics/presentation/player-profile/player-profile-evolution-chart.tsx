import { SectionHeading } from "@/shared/presentation/section-heading.tsx";
import {
  CaretLeftIcon,
  CaretRightIcon,
  ChartLineUpIcon,
  SoccerBallIcon,
} from "@phosphor-icons/react";
import { useRef, useState } from "react";
import type { PlayerGameProfileDto } from "@futrob/api-contracts";
import { Button, motion, applyStyles, Caption, typography } from "@futrob/ui";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { outcomeLabel, outcomeShortLabel } from "./player-profile-copy.ts";
import {
  formOutcomeSplit,
  ratingEvolutionView,
  type MatchOutcome,
} from "./player-profile-model.ts";
import { profileLayout } from "./player-profile-layout.ts";
import { styles } from "./player-profile-evolution.styles.ts";

type Props = {
  readonly dateFormat: Intl.DateTimeFormat;
  readonly numberFormat: Intl.NumberFormat;
  readonly profile: PlayerGameProfileDto;
  readonly t: Translator;
};

function formatMatches({ profile, dateFormat, numberFormat, t }: Props) {
  const time = getDateTimeFormat(dateFormat.resolvedOptions().locale, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const ratingLabel = t("player.statistics.evolution.rating");
  return profile.evolution.map(({ occurredAt, rating, outcome }, index) => {
    const instant = new Date(occurredAt);
    const day = dateFormat.format(instant);
    const date = day + " · " + time.format(instant);
    const value = rating === null ? t("player.noData") : numberFormat.format(rating);
    const result = outcomeLabel(outcome, t);
    return {
      index,
      occurredAt,
      rating,
      outcome,
      value,
      day,
      date,
      result,
      label: [result, date, ratingLabel + " " + value].join(", "),
    };
  });
}

export function PlayerProfileEvolutionChart(props: Props) {
  const matches = formatMatches(props);
  return (
    <RatingHistory
      key={matches.map((match) => match.occurredAt).join(",")}
      numberFormat={props.numberFormat}
      profile={props.profile}
      matches={matches}
      t={props.t}
    />
  );
}

function RatingHistory({
  matches,
  numberFormat,
  profile,
  t,
}: Pick<Props, "profile" | "t" | "numberFormat"> & {
  readonly matches: ReturnType<typeof formatMatches>;
}) {
  const [selected, setSelected] = useState(matches.length - 1);
  const plot = useRef<HTMLOListElement>(null);
  const view = ratingEvolutionView(profile.evolution);
  const ratingLabel = t("player.statistics.evolution.rating");
  const average = profile.summary.partial.rating ? null : profile.summary.averages.rating;
  const current = matches[selected];
  const recent = matches.slice(-5).reverse();
  const recentTitle =
    recent.length === 5 ? t("player.statistics.form.lastFive") : t("player.statistics.form.recent");

  function reveal(index: number, focus: boolean) {
    const bar = plot.current?.children[index]?.firstElementChild;
    if (!(bar instanceof HTMLButtonElement)) return;
    if (focus) bar.focus({ preventScroll: true });
    const scroller = plot.current?.parentElement;
    if (scroller) {
      const bounds = scroller.getBoundingClientRect();
      const rect = bar.getBoundingClientRect();
      if (rect.left < bounds.left) scroller.scrollLeft += rect.left - bounds.left;
      else if (rect.right > bounds.right) scroller.scrollLeft += rect.right - bounds.right;
    }
    setSelected(index);
  }
  return (
    <div {...applyStyles(profileLayout.charts, motion.reveal)}>
      <section {...applyStyles(profileLayout.panel, styles.chart)}>
        <SectionHeading
          icon={ChartLineUpIcon}
          title={t("player.statistics.evolution")}
          end={
            view === "ready" &&
            matches.length > 1 && (
              <div {...applyStyles(styles.arrows)}>
                <Button
                  dense
                  size="icon"
                  variant="secondary"
                  aria-label={t("player.statistics.evolution.previous")}
                  disabled={selected === 0}
                  onClick={() => reveal(selected - 1, false)}
                >
                  <CaretLeftIcon size={16} aria-hidden />
                </Button>
                <Button
                  dense
                  size="icon"
                  variant="secondary"
                  aria-label={t("player.statistics.evolution.next")}
                  disabled={selected === matches.length - 1}
                  onClick={() => reveal(selected + 1, false)}
                >
                  <CaretRightIcon size={16} aria-hidden />
                </Button>
              </div>
            )
          }
        />
        <div {...applyStyles(styles.meta)}>
          <Legend profile={profile} t={t} />
          {view === "ready" && average !== null && (
            <span {...applyStyles(typography.caption, styles.average)}>
              <span aria-hidden {...applyStyles(styles.sampleLine)} />
              <span>{t("player.statistics.evolution.average")}</span>
              <strong>{numberFormat.format(average)}</strong>
            </span>
          )}
        </div>
        {view !== "ready" || !current ? (
          <>
            <Caption>
              {t(
                view === "empty"
                  ? "player.statistics.evolution.empty"
                  : "player.statistics.evolution.ratingUnavailable",
              )}
            </Caption>
            {matches.length > 5 && (
              <ol
                aria-label={t("player.statistics.evolution.listLabel")}
                {...applyStyles(typography.caption, styles.unrated)}
              >
                {matches.map((match) => (
                  <li key={match.index}>
                    {match.result} · {match.date}
                  </li>
                ))}
              </ol>
            )}
          </>
        ) : (
          <>
            <div {...applyStyles(styles.graph)}>
              <div aria-hidden {...applyStyles(styles.axis, typography.caption)}>
                {[10, 8, 6, 4, 2, 0].map((tick) => (
                  <div key={tick} {...applyStyles(styles.gridline)}>
                    <span {...applyStyles(styles.tick)}>{tick}</span>
                  </div>
                ))}
                {average !== null && (
                  <span {...applyStyles(styles.reference, styles.position(average))} />
                )}
              </div>
              {/* Anchor long samples at the newest end while keeping DOM and reading order chronological. */}
              <div dir="rtl" {...applyStyles(styles.scroller)}>
                <ol
                  dir="ltr"
                  aria-label={t("player.statistics.evolution.listLabel")}
                  ref={plot}
                  {...applyStyles(styles.columns)}
                >
                  {matches.map(({ index, occurredAt, rating, value, label, outcome, day }) => (
                    <li key={index + "-" + occurredAt} {...applyStyles(styles.column)}>
                      <button
                        type="button"
                        aria-label={label}
                        aria-pressed={selected === index}
                        tabIndex={selected === index ? 0 : -1}
                        onFocus={() => setSelected(index)}
                        onPointerEnter={(e) => {
                          if (e.pointerType === "mouse") setSelected(index);
                        }}
                        onClick={() => setSelected(index)}
                        onKeyDown={(event) => {
                          const next = {
                            ArrowRight: index + 1,
                            ArrowLeft: index - 1,
                            Home: 0,
                            End: matches.length - 1,
                          }[event.key];
                          if (next === undefined) return;
                          event.preventDefault();
                          reveal(next, true);
                        }}
                        {...applyStyles(
                          styles.target,
                          styles[outcome],
                          selected === index && styles.activeTarget,
                        )}
                      >
                        <span {...applyStyles(styles.track)}>
                          <span
                            {...applyStyles(
                              styles.bar,
                              rating !== null && styles.height(rating),
                              selected === index && styles.selectedBar,
                              rating === null && styles.missing,
                              rating === 0 && styles.zero,
                            )}
                          >
                            <span
                              {...applyStyles(
                                typography.caption,
                                styles.value,
                                selected === index && styles.highlight,
                              )}
                            >
                              {rating === null ? "—" : value}
                            </span>
                          </span>
                          <span
                            {...applyStyles(
                              styles.marker,
                              rating !== null && rating < 3 && styles.lowMarker(rating),
                            )}
                          >
                            <Result outcome={outcome} t={t} />
                          </span>
                        </span>
                        <time
                          dateTime={occurredAt}
                          {...applyStyles(
                            typography.caption,
                            styles.day,
                            selected === index && styles.highlight,
                          )}
                        >
                          {day}
                        </time>
                      </button>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
            <div
              role="status"
              aria-atomic="true"
              {...applyStyles(styles.selection, typography.caption)}
            >
              <Result outcome={current.outcome} t={t} />
              <strong>{current.result}</strong>
              <time dateTime={current.occurredAt} {...applyStyles(styles.date)}>
                {current.date}
              </time>
              <span {...applyStyles(styles.trailing)}>
                {ratingLabel} <strong {...applyStyles(styles.highlight)}>{current.value}</strong>
              </span>
            </div>
          </>
        )}
      </section>
      <section
        {...applyStyles(
          profileLayout.panel,
          styles.recent,
          view === "ready" && styles.desktopRecent,
        )}
      >
        <SectionHeading
          icon={SoccerBallIcon}
          title={recentTitle}
          end={<Caption>{ratingLabel}</Caption>}
        />
        {recent.length === 0 ? (
          <Caption>{t("player.statistics.form.empty")}</Caption>
        ) : (
          <ol aria-label={recentTitle} {...applyStyles(styles.list)}>
            {recent.map(({ index, date, occurredAt, label, outcome, value }) => (
              <li key={index} {...applyStyles(styles.item)}>
                <button
                  type="button"
                  aria-label={label}
                  disabled={view !== "ready"}
                  aria-pressed={view === "ready" && selected === index}
                  onClick={() => reveal(index, false)}
                  {...applyStyles(
                    typography.caption,
                    styles.row,
                    view === "ready" && selected === index && styles.selectedRow,
                  )}
                >
                  <Result outcome={outcome} t={t} />
                  <time dateTime={occurredAt}>{date}</time>
                  <strong {...applyStyles(styles.trailing)}>{value}</strong>
                </button>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

function Result({ outcome, t }: { readonly outcome: MatchOutcome; readonly t: Translator }) {
  return (
    <span aria-hidden {...applyStyles(typography.caption, styles.badge, styles[outcome])}>
      {outcomeShortLabel(outcome, t)}
    </span>
  );
}

function Legend({ profile, t }: Pick<Props, "profile" | "t">) {
  const { wins, draws, losses, unknowns } = formOutcomeSplit(profile.summary, profile.evolution);
  const labels = {
    win: t("player.statistics.form.wins", { count: wins }),
    draw: t("player.statistics.form.draws", { count: draws }),
    loss: t("player.statistics.form.losses", { count: losses }),
    unknown: t("player.statistics.form.unknowns", { count: unknowns }),
  };
  return (
    <div {...applyStyles(styles.legend, typography.caption)}>
      {(["win", "draw", "loss", "unknown"] as const).map((outcome) =>
        outcome === "unknown" && !unknowns ? null : (
          <span key={outcome} {...applyStyles(styles.legendItem)}>
            <span {...applyStyles(styles.dot, styles[outcome])} />
            {labels[outcome]}
          </span>
        ),
      )}
    </div>
  );
}
