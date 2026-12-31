import type { ReactNode } from "react";
import { CheckIcon, PlusIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Button, Score, typography } from "@futrob/ui";
import { colors, corner } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { useI18n } from "../i18n/i18n-provider.tsx";
import { getDateTimeFormat } from "../intl-formatters.ts";
import { Action } from "./controls.tsx";
import { displayScore, useFlow, type Candidate } from "./session.tsx";

const styles = stylex.create({
  group: { display: "grid", gap: "0.75rem", minWidth: 0 },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: "0.5rem",
    overflowWrap: "anywhere",
  },
  muted: { color: colors.mutedForeground, whiteSpace: "nowrap" },
  list: { display: "grid", gap: "0.375rem", gridTemplateColumns: "minmax(0,1fr)" },
  cards: {
    gridTemplateColumns: "repeat(3,minmax(0,1fr))",
    gap: { default: "0.375rem", [media.sm]: "0.625rem" },
  },
  choice: {
    width: "100%",
    minWidth: 0,
    height: "auto",
    minHeight: 44,
    paddingLeft: { default: "0.625rem", [media.sm]: "0.875rem" },
    paddingRight: { default: "0.625rem", [media.sm]: "0.875rem" },
    paddingBlock: "0.5rem",
    display: "grid",
    gridTemplateColumns: "1fr auto 1fr",
    gap: "0.375rem",
    backgroundColor: {
      default: colors.surface,
      ":hover": colors.surfaceRaised,
      ":disabled": colors.surface,
    },
    borderColor: { default: colors.border, ":hover": colors.borderStrong },
    color: { default: colors.foreground, ":disabled": colors.textDisabled },
  },
  inactive: { color: colors.textDisabled },
  tile: {
    gridTemplateColumns: "minmax(0,1fr)",
    justifyItems: "center",
    paddingLeft: "0.125rem",
    paddingRight: "0.125rem",
    paddingBlock: "0.75rem",
    gap: "0.625rem",
  },
  selected: {
    backgroundColor: { default: colors.accent, ":hover": colors.accent },
    borderColor: { default: colors.primary, ":hover": colors.primary },
  },
  meta: {
    display: "flex",
    flexDirection: { default: "column", [media.sm]: "row" },
    alignItems: { default: "flex-start", [media.sm]: "center" },
    gap: { default: 0, [media.sm]: "0.75rem" },
  },
  time: {
    fontSize: "var(--text-base)",
    fontWeight: "var(--font-weight-bold)",
    fontVariantNumeric: "tabular-nums",
  },
  score: {
    fontSize: { default: "var(--text-2xl)", [media.sm]: "var(--text-3xl)" },
    lineHeight: 1.15,
    whiteSpace: "nowrap",
  },
  pick: {
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: { default: "0.25rem", [media.sm]: "0.375rem" },
  },
  chosen: { color: colors.accentForeground },
  slots: {
    display: "grid",
    gridTemplateColumns: "repeat(2,minmax(0,1fr))",
    gap: { default: "0.375rem", [media.sm]: "0.75rem" },
  },
  slot: {
    display: "flex",
    alignItems: "center",
    minHeight: 50,
    gap: "0.5rem",
    paddingInline: "0.625rem",
    borderRadius: corner.lg,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.borderStrong,
    color: colors.mutedForeground,
  },
  filled: { backgroundColor: colors.accent, borderColor: colors.accent, borderStyle: "solid" },
  number: {
    display: "grid",
    placeItems: "center",
    width: 22,
    height: 22,
    borderRadius: corner.full,
    backgroundColor: colors.border,
    color: colors.foreground,
    fontWeight: "var(--font-weight-bold)",
  },
  assigned: { backgroundColor: colors.primary, color: colors.primaryForeground },
  slotScore: { fontSize: "var(--text-lg)", lineHeight: 1.2, whiteSpace: "nowrap" },
  slotTime: { marginInlineStart: "auto", display: { default: "none", [media.sm]: "inline" } },
});

const copy = {
  es: {
    choose: "Elegir",
    remove: "Quitar",
    match: "partido de las",
    empty: "Por elegir",
    single: "Elige 1",
    chosen: "1 elegido",
    progress: "de 2 elegidos",
    review: "Revisar selección",
  },
  en: {
    choose: "Choose",
    remove: "Remove",
    match: "match at",
    empty: "Choose a match",
    single: "Choose 1",
    chosen: "1 selected",
    progress: "of 2 selected",
    review: "Review selection",
  },
};

export function Selection({ children }: { children: ReactNode }) {
  const { league, update, go } = useFlow();
  const { locale, t } = useI18n();
  const { candidates, proposal, home, away, games } = league;
  const series = games === 2;
  const full = proposal.length === games;
  const labels = copy[locale];
  const kickoff = Date.parse(league.kickoff + ":00-05:00");
  const clock = getDateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "America/Lima",
  });
  const time = (candidate: Candidate) => clock.format(kickoff + candidate.offset * 60_000);
  const count = series
    ? proposal.length + " " + labels.progress
    : full
      ? labels.chosen
      : labels.single;
  return (
    <>
      <section aria-label={t("encounter.candidates.title")} {...applyStyles(styles.group)}>
        <div {...applyStyles(styles.header)}>
          <span {...applyStyles(typography.label)}>
            {home} · {away}
          </span>
          <span aria-live="polite" {...applyStyles(typography.caption, styles.muted)}>
            {count}
          </span>
        </div>
        {series && (
          <div {...applyStyles(styles.slots)}>
            {[0, 1].map((slot) => {
              const match = candidates.find((item) => item.score === proposal[slot]);
              return (
                <div
                  key={slot}
                  {...applyStyles(typography.caption, styles.slot, !!match && styles.filled)}
                >
                  <span {...applyStyles(styles.number, !!match && styles.assigned)}>
                    {slot + 1}
                  </span>
                  {match ? (
                    <>
                      <Score as="span" className={styles.slotScore}>
                        {displayScore(match.score)}
                      </Score>
                      <span {...applyStyles(styles.slotTime)}>{time(match)}</span>
                    </>
                  ) : (
                    labels.empty
                  )}
                </div>
              );
            })}
          </div>
        )}
        <div {...applyStyles(styles.list, series && styles.cards)}>
          {candidates.map((match) => {
            const { score, minutes } = match;
            const slot = proposal.indexOf(score);
            const selected = slot >= 0;
            const disabled = !selected && full;
            const when = time(match);
            const action = selected ? labels.remove : labels.choose;
            const duration = t("encounter.candidate.duration", { minutes });
            const Icon = selected ? CheckIcon : PlusIcon;
            return (
              <Button
                key={match.offset}
                variant="outline"
                static
                className={[styles.choice, series && styles.tile, selected && styles.selected]}
                aria-label={`${action} ${labels.match} ${when} · ${home} ${displayScore(score)} ${away} · ${duration}`}
                disabled={disabled}
                onClick={() =>
                  update({
                    proposal: selected
                      ? proposal.filter((item) => item !== score)
                      : [...proposal, score],
                  })
                }
              >
                {series ? (
                  <span
                    {...applyStyles(typography.caption, styles.muted, disabled && styles.inactive)}
                  >
                    EA · {when}
                  </span>
                ) : (
                  <span {...applyStyles(styles.meta)}>
                    <span {...applyStyles(styles.time)}>{when}</span>
                    <span
                      {...applyStyles(
                        typography.caption,
                        styles.muted,
                        disabled && styles.inactive,
                      )}
                    >
                      EA · {duration}
                    </span>
                  </span>
                )}
                <Score
                  as="span"
                  align="center"
                  className={[styles.score, disabled && styles.inactive]}
                >
                  {displayScore(score)}
                </Score>
                <span {...applyStyles(styles.pick, selected && styles.chosen)}>
                  {disabled ? (
                    "—"
                  ) : (
                    <>
                      <Icon aria-hidden size={16} weight="bold" />
                      {action}
                    </>
                  )}
                </span>
              </Button>
            );
          })}
        </div>
      </section>
      <div {...applyStyles(styles.group)}>
        <Action disabled={!full} onClick={() => go("/preview")}>
          {labels.review}
        </Action>
        {children}
      </div>
    </>
  );
}
