import { useRef } from "react";
import { CaretDownIcon, CaretLeftIcon, CaretRightIcon, CheckIcon } from "@phosphor-icons/react";
import {
  applyStyles,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@futrob/ui";
import { groupNavigationStyles as styles } from "./public-portal-group-navigation.styles.ts";

export interface Destination {
  readonly id: string;
  readonly title: string;
  readonly shortTitle?: string;
}

// Client navigation scrolls to a fragment but leaves keyboard focus on the document.
export function focusGroupOnEntry(heading: HTMLElement | null) {
  if (heading && document.activeElement === document.body) heading.focus({ preventScroll: true });
}

export function focusLinkedGroup(heading: HTMLElement | null) {
  if (heading && window.location.hash === `#${heading.id}`) focusGroupOnEntry(heading);
}

// Render the options inside the lazy popup, not once per header on long pages.
function Destinations({
  groups,
  current,
  onJump,
}: {
  readonly groups: readonly Destination[];
  readonly current: Destination;
  readonly onJump: (id: string) => void;
}) {
  return groups.map((group) => (
    <DropdownMenuItem
      key={group.id}
      className={styles.destination}
      aria-current={group === current ? "location" : undefined}
      render={<a href={`#${group.id}`} />}
      onClick={() => onJump(group.id)}
    >
      {group.title}
      {group === current ? (
        <CheckIcon aria-hidden="true" size={16} {...applyStyles(styles.check)} />
      ) : null}
    </DropdownMenuItem>
  ));
}

function Step({
  target,
  label,
  previous = false,
}: {
  readonly target: Destination | undefined;
  readonly label: string;
  readonly previous?: boolean;
}) {
  const Icon = previous ? CaretLeftIcon : CaretRightIcon;
  const icon = (
    <span {...applyStyles(styles.stepIcon)}>
      <Icon aria-hidden="true" size={16} />
    </span>
  );
  return target ? (
    <a href={`#${target.id}`} aria-label={label} title={target.title} {...applyStyles(styles.step)}>
      {icon}
    </a>
  ) : (
    <button type="button" disabled aria-label={label} {...applyStyles(styles.step)}>
      {icon}
    </button>
  );
}

interface GroupNavigationProps {
  readonly groups: readonly Destination[];
  readonly mobileOnly?: boolean;
}

export function GroupPicker({
  groups,
  current,
  label,
  mobileOnly,
}: GroupNavigationProps & {
  readonly current: Destination;
  readonly label: string;
}) {
  const destination = useRef<HTMLElement | null>(null);
  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (open) destination.current = null;
      }}
    >
      <DropdownMenuTrigger
        aria-label={current.title}
        title={label}
        {...applyStyles(styles.picker, mobileOnly && styles.mobileOnly)}
      >
        {current.shortTitle ?? current.title}
        <CaretDownIcon aria-hidden="true" size={14} {...applyStyles(styles.caret)} />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        className={styles.jumpMenu}
        finalFocus={() => destination.current ?? true}
      >
        <Destinations
          groups={groups}
          current={current}
          onJump={(id) => {
            destination.current = document.getElementById(id);
          }}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function GroupSteps({
  groups,
  index,
  previousLabel,
  nextLabel,
  mobileOnly,
}: GroupNavigationProps & {
  readonly index: number;
  readonly previousLabel: string;
  readonly nextLabel: string;
}) {
  return (
    <div {...applyStyles(styles.steps, mobileOnly && styles.mobileOnly)}>
      <Step previous target={groups[index - 1]} label={previousLabel} />
      <Step target={groups[index + 1]} label={nextLabel} />
    </div>
  );
}
