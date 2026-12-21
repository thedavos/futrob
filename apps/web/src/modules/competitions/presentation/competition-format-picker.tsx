"use client";

import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { CaretRightIcon, CheckCircleIcon, TreeStructureIcon } from "@phosphor-icons/react";
import type { CompetitionFormatDto } from "@futrob/api-contracts";
import {
  AdaptiveDialog,
  AdaptiveDialogTrigger,
  AdaptiveDialogContent,
  AdaptiveDialogBody,
  AdaptiveDialogHeader,
  AdaptiveDialogTitle,
  AdaptiveDialogDescription,
  Button,
  Badge,
  applyStyles,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { ShellPitch } from "@/shared/presentation/shell/shell-pitch.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { CompetitionFormatAvailability } from "./competition-draft-fields.tsx";
import type { CompetitionSelectOption } from "./competition-draft-meta.ts";

const styles = stylex.create({
  trigger: { fontSize: "var(--text-xs)", paddingInline: 0, whiteSpace: "normal" },
  content: { backgroundColor: colors.surface, overflow: "hidden" },
  header: {
    position: "relative",
    isolation: "isolate",
    overflow: "hidden",
    paddingBlock: "1rem",
    paddingInlineStart: "1.25rem",
    gap: "0.375rem",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
  },
  pitch: {
    position: "absolute",
    zIndex: -1,
    right: "-2rem",
    top: "50%",
    width: "14rem",
    opacity: 0.5,
    color: colors.primary,
    transform: "translateY(-50%) rotate(-24deg)",
    pointerEvents: "none",
  },
  title: { display: "flex", gap: "0.625rem", alignItems: "center" },
  accent: { color: colors.primary, flexShrink: 0 },
  body: { display: "grid", gap: "0.25rem", padding: "0.625rem" },
  option: {
    display: "flex",
    alignItems: "center",
    gap: "0.75rem",
    padding: "0.75rem",
    borderRadius: "var(--corner-lg)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: { default: "transparent", ":is([aria-pressed=true])": colors.primary },
    backgroundColor: {
      default: "transparent",
      ":hover": colors.muted,
      ":is([aria-pressed=true])": colors.accent,
    },
    color: {
      default: colors.foreground,
      ":is([aria-pressed=true])": colors.primary,
      ":disabled": colors.textDisabled,
    },
    cursor: { default: "pointer", ":disabled": "not-allowed" },
    textAlign: "start",
    outlineOffset: 2,
    outlineColor: colors.ring,
  },
  diagram: { width: "2.875rem", height: "2.25rem", flexShrink: 0 },
  text: {
    display: "grid",
    gap: "0.125rem",
    flex: 1,
    fontSize: "var(--text-sm)",
    lineHeight: "1.25rem",
    fontWeight: 600,
  },
  description: {
    fontSize: "var(--text-xs)",
    fontWeight: 450,
    lineHeight: "1rem",
    color: colors.mutedForeground,
  },
});

const diagrams = {
  league: {
    lines: "M19 10H57M19 20H49M19 30H39M19 40H30",
    points: [
      [10, 10],
      [10, 20],
      [10, 30],
      [10, 40],
    ],
  },
  knockout: {
    lines: "M7 6H20V18H7 M7 32H20V44H7 M20 12H34V38H20 M34 25H54",
    points: [
      [7, 6],
      [7, 18],
      [7, 32],
      [7, 44],
      [20, 12],
      [20, 38],
      [34, 25],
      [54, 25],
    ],
  },
  "groups-knockout": {
    lines: "M23 12H37V38H23 M37 25H56",
    points: [
      [6, 8],
      [15, 8],
      [6, 16],
      [15, 16],
      [6, 34],
      [15, 34],
      [6, 42],
      [15, 42],
      [37, 12],
      [37, 38],
      [56, 25],
    ],
  },
  "league-playoffs": {
    lines: "M12 10H30 M12 20H26 M12 30H24 M12 40H19 M39 12H49V38H39 M49 25H62",
    points: [
      [5, 10],
      [5, 20],
      [5, 30],
      [5, 40],
      [39, 12],
      [39, 38],
      [62, 25],
    ],
  },
  swiss: {
    lines: "M6 24 22 10 40 24 57 10M6 24 22 38 40 24 57 38 M22 10H57 M22 38H57",
    points: [
      [6, 24],
      [22, 10],
      [22, 38],
      [40, 24],
      [57, 10],
      [57, 38],
    ],
  },
} as const satisfies Record<
  CompetitionFormatDto,
  { lines: string; points: readonly (readonly [number, number])[] }
>;

export function FormatDiagram({ format }: { readonly format: CompetitionFormatDto }) {
  const { lines, points } = diagrams[format];
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 66 50"
      fill="currentColor"
      {...applyStyles(styles.diagram)}
    >
      <path
        d={lines}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {points.map(([x, y]) => (
        <circle key={x + "-" + y} cx={x} cy={y} r="2.9" />
      ))}
    </svg>
  );
}

export function CompetitionFormatPicker({
  options,
  value,
  disabled,
  availability,
  onSelect,
}: {
  readonly options: readonly CompetitionSelectOption<CompetitionFormatDto>[];
  readonly value: CompetitionFormatDto | null;
  readonly disabled: boolean;
  readonly availability?: CompetitionFormatAvailability;
  readonly onSelect: (format: CompetitionFormatDto) => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <AdaptiveDialog open={open} onOpenChange={setOpen}>
      <AdaptiveDialogTrigger
        render={
          <Button
            type="button"
            variant="link"
            dense
            disabled={disabled}
            className={styles.trigger}
          />
        }
      >
        {t("competitions.create.compare")}
      </AdaptiveDialogTrigger>
      <AdaptiveDialogContent className={styles.content} closeLabel={t("common.close")}>
        <AdaptiveDialogHeader className={styles.header}>
          <ShellPitch {...applyStyles(styles.pitch)} />
          <AdaptiveDialogTitle className={styles.title}>
            <TreeStructureIcon size={19} aria-hidden="true" {...applyStyles(styles.accent)} />
            {t("competitions.create.choose")}
          </AdaptiveDialogTitle>
          <AdaptiveDialogDescription>{t("competitions.create.rules")}</AdaptiveDialogDescription>
        </AdaptiveDialogHeader>
        <AdaptiveDialogBody className={styles.body}>
          {options.map(({ value: format, label }) => {
            const unavailable = availability?.unavailable.has(format);
            return (
              <button
                type="button"
                key={format}
                aria-pressed={value === format}
                disabled={disabled || unavailable}
                onClick={() => {
                  onSelect(format);
                  setOpen(false);
                }}
                {...applyStyles(styles.option)}
              >
                <FormatDiagram format={format} />
                <span {...applyStyles(styles.text)}>
                  {label}
                  <span {...applyStyles(styles.description)}>
                    {t(`competitions.create.${format}`)}
                  </span>
                </span>
                {unavailable ? (
                  <Badge variant="emphasis">{availability?.badgeLabel}</Badge>
                ) : value === format ? (
                  <CheckCircleIcon size={18} weight="fill" aria-hidden="true" />
                ) : (
                  <CaretRightIcon aria-hidden="true" size={16} />
                )}
              </button>
            );
          })}
        </AdaptiveDialogBody>
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}
