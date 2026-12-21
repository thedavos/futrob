import { type ReactNode, useState } from "react";
import {
  applyStyles,
  hasOptionSearch,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  typography,
} from "@futrob/ui";
import { CaretDownIcon } from "@phosphor-icons/react";
import { OptionSelect } from "@/shared/presentation/option-select.tsx";
import { WorkspaceClubCrest } from "@/shared/presentation/club-crest-avatar.tsx";
import { styles } from "./ranking-comparison.styles.ts";

export type ComparisonSlot = "A" | "B";

export function ComparisonMetric({
  left,
  right,
  label,
  max,
  format,
  active,
  total,
  wideNumbers,
}: {
  readonly left: number | null;
  readonly right: number | null;
  readonly max: number;
  readonly label: string;
  readonly format: (n: number | null, slot: ComparisonSlot) => ReactNode;
  readonly active?: boolean;
  readonly wideNumbers?: boolean;
  readonly total?: boolean;
}) {
  const bar = (slot: ComparisonSlot, value: number | null) => (
    <span aria-hidden="true" {...applyStyles(styles.track, slot === "A" && styles.mirror)}>
      <span
        {...applyStyles(
          styles.bar,
          styles[slot],
          styles.fraction(max > 0 && value !== null ? value / max : 0),
        )}
      />
    </span>
  );
  return (
    <div
      {...applyStyles(
        typography.label,
        styles.metric,
        wideNumbers && styles.wideNumbers,
        total && styles.total,
      )}
    >
      <span {...applyStyles(total && styles.totalValue)}>{format(left, "A")}</span>
      {bar("A", left)}
      <span
        {...applyStyles(typography.caption, styles.metricLabel, (active || total) && styles.active)}
      >
        {label}
      </span>
      {bar("B", right)}
      <span {...applyStyles(styles.end, total && styles.totalValue)}>{format(right, "B")}</span>
    </div>
  );
}

export function ComparisonPicker({
  slot,
  name,
  crest,
  caption,
  label,
  options,
  optionCount,
  onChoose,
}: {
  readonly slot: ComparisonSlot;
  readonly name: string;
  readonly crest?: string | undefined;
  readonly caption?: string | undefined;
  readonly label: string;
  readonly optionCount: number;
  readonly options: () => readonly { readonly id: string; readonly label: string }[];
  readonly onChoose: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const right = slot === "B";
  const identity = (
    <>
      {" "}
      {crest ? <WorkspaceClubCrest name={crest} imageUrl={null} className={styles.crest} /> : null}
      <span {...applyStyles(styles.identity)}>
        <span
          title={name}
          {...applyStyles(typography.label, styles.clip, styles[slot], styles.name)}
        >
          {name}
        </span>
        {caption ? (
          <span title={caption} {...applyStyles(typography.caption, styles.clip, styles.note)}>
            {caption}
          </span>
        ) : null}
      </span>
    </>
  );
  if (hasOptionSearch(optionCount))
    return (
      <OptionSelect
        aria-label={label}
        align={right ? "end" : "start"}
        className={[styles.picker, right && styles.right]}
        value={null}
        items={options().map(({ id, label }) => ({ value: id, label }))}
        onValueChange={onChoose}
      >
        {identity}
      </OptionSelect>
    );
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger
        aria-label={label}
        {...applyStyles(styles.picker, right && styles.right)}
      >
        {identity}
        <CaretDownIcon aria-hidden size={14} {...applyStyles(styles.caret)} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align={right ? "end" : "start"} className={styles.menu}>
        {open &&
          options().map((option) => (
            <DropdownMenuItem key={option.id} onClick={() => onChoose(option.id)}>
              <span {...applyStyles(styles.menuName)}>{option.label}</span>
            </DropdownMenuItem>
          ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
