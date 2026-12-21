import type { RefObject } from "react";
import { applyStyles, Caption } from "@futrob/ui";
import {
  ArrowElbowDownLeftIcon,
  ArrowUpRightIcon,
  BuildingsIcon,
  CaretRightIcon,
  CheckCircleIcon,
  GameControllerIcon,
  PlusCircleIcon,
  TrophyIcon,
} from "@phosphor-icons/react";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type {
  CommandPaletteGroup,
  CommandPaletteItem,
  CommandPaletteIconKind,
} from "./command-palette-model.ts";
import { SHELL_NAV_ICONS } from "./nav-icons.ts";
import { styles } from "./command-palette.styles.ts";

export type PaletteFilter = "all" | CommandPaletteGroup["category"];

const filters = [
  ["all", "shell.commandPalette.filter.all"],
  ["pages", "shell.commandPalette.group.pages"],
  ["spaces", "shell.commandPalette.filter.spaces"],
  ["actions", "shell.commandPalette.group.actions"],
] as const;

export function PaletteFilters({
  groups,
  filter,
  onChange,
}: {
  readonly groups: readonly CommandPaletteGroup[];
  readonly filter: PaletteFilter;
  readonly onChange: (filter: PaletteFilter) => void;
}) {
  const { t } = useI18n();
  const available = new Set(groups.map((group) => group.category));
  if (available.size < 2 && filter === "all") return null;
  return (
    <div
      role="group"
      aria-label={t("shell.commandPalette.filter.label")}
      {...applyStyles(styles.filters)}
    >
      {filters.map(([id, key]) =>
        id === "all" || filter === id || available.has(id) ? (
          <button
            key={id}
            type="button"
            aria-pressed={filter === id}
            onClick={() => onChange(id)}
            {...applyStyles(styles.filter, filter === id && styles.selectedFilter)}
          >
            {t(key)}
          </button>
        ) : null,
      )}
    </div>
  );
}

function CommandPaletteIcon({
  active,
  icon,
}: {
  readonly active: boolean;
  readonly icon: CommandPaletteIconKind;
}) {
  const iconStyles = applyStyles(styles.optionIcon, active && styles.optionIconActive);
  switch (icon.kind) {
    case "nav": {
      const NavIcon = SHELL_NAV_ICONS[icon.icon];
      return <NavIcon aria-hidden="true" weight="regular" {...iconStyles} />;
    }
    case "competition":
      return <TrophyIcon aria-hidden="true" weight="regular" {...iconStyles} />;
    case "organization":
      return <BuildingsIcon aria-hidden="true" weight="regular" {...iconStyles} />;
    case "club":
      return <GameControllerIcon aria-hidden="true" weight="regular" {...iconStyles} />;
    case "action":
      return <PlusCircleIcon aria-hidden="true" weight="regular" {...iconStyles} />;
    default: {
      const _exhaustive: never = icon;
      return _exhaustive;
    }
  }
}

export function PaletteResults({
  groups,
  listboxId,
  activeId,
  showCounts,
  onHighlight,
  onSelect,
  optionRefs,
}: {
  readonly groups: readonly CommandPaletteGroup[];
  readonly listboxId: string;
  readonly activeId?: string;
  readonly showCounts: boolean;
  readonly onHighlight: (id: string) => void;
  readonly onSelect: (item: CommandPaletteItem) => void;
  readonly optionRefs: RefObject<Map<string, HTMLDivElement>>;
}) {
  const { t } = useI18n();
  return groups.map((group, index) => {
    const headingId = `${listboxId}-group-${group.id}`;
    return (
      <div
        aria-labelledby={headingId}
        key={group.id}
        role="group"
        {...applyStyles(styles.group, index > 0 && styles.divided)}
      >
        <div id={headingId} {...applyStyles(styles.groupLabel)}>
          {group.label}
          {showCounts ? <span aria-hidden="true"> · {group.items.length}</span> : null}
        </div>
        {group.items.map((item) => {
          const active = activeId === item.id;
          const crossPage = item.workspaceRole && item.subtitle;
          const name = crossPage ? item.subtitle : item.label;
          const detail = crossPage ? item.label : item.subtitle;
          const Arrow = active ? ArrowElbowDownLeftIcon : ArrowUpRightIcon;
          return (
            <div
              role="option"
              key={item.id}
              id={`${listboxId}-${item.id}`}
              aria-selected={active}
              onClick={() => onSelect(item)}
              onMouseMove={() => {
                if (!active) onHighlight(item.id);
              }}
              ref={(node) => {
                if (node) optionRefs.current.set(item.id, node);
                else optionRefs.current.delete(item.id);
              }}
              {...applyStyles(styles.option, active && styles.optionActive)}
            >
              <span {...applyStyles(styles.iconTile, active && styles.iconTileActive)}>
                <CommandPaletteIcon active={active} icon={item.icon} />
              </span>
              <span {...applyStyles(styles.optionText)}>
                <span {...applyStyles(styles.optionLabel)}>{name}</span>
                {detail ? (
                  <span {...applyStyles(styles.optionSubtitle)}>
                    {detail}
                    {crossPage ? <span> · {item.workspaceRole}</span> : null}
                  </span>
                ) : null}
              </span>
              {item.active ? (
                <Caption as="span" className={styles.current}>
                  <CheckCircleIcon
                    aria-hidden="true"
                    size={14}
                    {...applyStyles(styles.optionIconActive)}
                  />
                  {t("shell.commandPalette.current")}
                </Caption>
              ) : null}
              <Arrow
                aria-hidden="true"
                size={16}
                {...applyStyles(styles.desktopArrow, active && styles.optionIconActive)}
              />
              <CaretRightIcon
                aria-hidden="true"
                size={16}
                {...applyStyles(styles.mobileArrow, active && styles.optionIconActive)}
              />
            </div>
          );
        })}
      </div>
    );
  });
}
