import { Combobox } from "@base-ui/react/combobox";
import { CaretDownIcon, CheckIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import type { ReactNode, Ref, AriaAttributes } from "react";
import { elevation } from "#styles/elevation";
import { colors } from "#styles/tokens.stylex";
import { applyProps, applyStyles, type HostClassName } from "#styles/apply";
import { typography } from "#styles/typography";
import { Input } from "../input";
import {
  Select,
  SelectGroup,
  SelectGroupLabel,
  SelectContent,
  SelectItem,
  SelectTrigger,
  selectStyles,
} from "../select";

const styles = stylex.create({
  // Combobox keeps DOM focus in the search field while the active descendant moves.
  option: {
    outlineColor: colors.ring,
    outlineWidth: 2,
    outlineOffset: -2,
    outlineStyle: { default: "none", ":is([data-highlighted])": "solid" },
  },
  value: {
    minWidth: 0,
    flexGrow: 1,
    overflow: "hidden",
    whiteSpace: "nowrap",
    textOverflow: "ellipsis",
  },
  popup: {
    display: "flex",
    flexDirection: "column",
    width: "min(var(--available-width), max(15rem, var(--anchor-width)))",
    maxHeight: "min(20rem, var(--available-height))",
    gap: "0.25rem",
  },
  search: { flexShrink: 0, position: "relative" },
  searchField: { paddingInlineStart: "2.25rem" },
  glass: {
    position: "absolute",
    left: "0.75rem",
    top: "50%",
    translate: "0 -50%",
    color: colors.mutedForeground,
    pointerEvents: "none",
  },
  list: { overflowY: "auto", overscrollBehavior: "contain", minHeight: 0 },

  itemText: { display: "flex", alignItems: "center", gap: "0.5rem", minWidth: 0 },
});

type Option = { readonly value: string; readonly label: string; readonly group?: string };
type Group = { label: string; items: Option[] };
function optionGroups(items: readonly Option[]) {
  if (!items.some((item) => item.group)) return null;
  const groups = new Map<string, Group>();
  for (const item of items) {
    const label = item.group ?? "";
    const group = groups.get(label) ?? { label, items: [] };
    group.items.push(item);
    groups.set(label, group);
  }
  return [...groups.values()];
}

type Props = AriaAttributes & {
  id?: string;
  ref?: Ref<HTMLButtonElement>;
  className?: HostClassName;
  valueClassName?: HostClassName;
  title?: string;
  items: readonly Option[];
  icon?: ReactNode;
  children?: ReactNode;
  renderIcon?: (option: Option) => ReactNode;
  value: string | null;
  placeholder?: string;
  disabled?: boolean;
  dense?: boolean;
  defaultOpen?: boolean;
  align?: "start" | "end";
  onValueChange: (next: string) => void;
  searchLabel: string;
  emptyLabel: string;
};

export function hasOptionSearch(count: number) {
  return count > 8;
}

export function SearchableSelect({
  items,
  icon,
  value,
  disabled,
  dense = true,
  align = "start",
  defaultOpen,
  onValueChange,
  searchLabel,
  emptyLabel,
  children,
  renderIcon,
  placeholder,
  className,
  valueClassName,
  ...trigger
}: Props) {
  const groups = optionGroups(items);
  const selected = items.find((item) => item.value === value);
  const display = children ?? (
    <span {...applyProps(valueClassName, undefined, styles.value)}>
      {selected?.label ?? placeholder}
    </span>
  );
  if (!hasOptionSearch(items.length)) {
    const renderOption = (item: Option) => (
      <SelectItem key={item.value} value={item.value} label={item.label}>
        <span {...applyStyles(styles.itemText)}>
          {renderIcon?.(item)}
          {item.label}
        </span>
      </SelectItem>
    );
    return (
      <Select
        items={items}
        value={value}
        disabled={disabled}
        defaultOpen={defaultOpen}
        onValueChange={(next) => {
          if (next !== null && next !== value) onValueChange(next);
        }}
      >
        <SelectTrigger {...trigger} dense={dense} className={className}>
          {icon}
          {display}
        </SelectTrigger>
        <SelectContent align={align}>
          {groups
            ? groups.map((group) => (
                <SelectGroup key={group.label}>
                  {group.label && <SelectGroupLabel>{group.label}</SelectGroupLabel>}
                  {group.items.map(renderOption)}
                </SelectGroup>
              ))
            : items.map(renderOption)}
        </SelectContent>
      </Select>
    );
  }
  const renderItem = (item: Option) => (
    <Combobox.Item key={item.value} value={item} {...applyStyles(selectStyles.item, styles.option)}>
      {renderIcon?.(item)}
      {item.label}
      <Combobox.ItemIndicator {...applyStyles(selectStyles.itemIndicator)}>
        <CheckIcon weight="bold" aria-hidden {...applyStyles(selectStyles.itemIndicatorIcon)} />
      </Combobox.ItemIndicator>
    </Combobox.Item>
  );
  return (
    <Combobox.Root<Option>
      items={groups ?? items}
      value={selected ?? null}
      disabled={disabled}
      defaultOpen={defaultOpen}
      autoHighlight
      isItemEqualToValue={(a, b) => a.value === b.value}
      onValueChange={(item) => {
        if (item && item.value !== value && items.some((option) => option.value === item.value))
          onValueChange(item.value);
      }}
    >
      <Combobox.Trigger
        {...trigger}
        data-slot="select-trigger"
        data-density={dense ? "dense" : "default"}
        {...applyProps(
          className,
          undefined,
          selectStyles.trigger,
          dense ? selectStyles.heightDense : selectStyles.heightDefault,
        )}
      >
        {icon}
        {display}
        <CaretDownIcon aria-hidden {...applyStyles(selectStyles.triggerIcon)} />
      </Combobox.Trigger>
      <Combobox.Portal>
        <Combobox.Positioner sideOffset={6} align={align} {...applyStyles(selectStyles.positioner)}>
          <Combobox.Popup
            aria-label={searchLabel}
            {...applyStyles(selectStyles.content, elevation.md, styles.popup)}
          >
            <div {...applyStyles(styles.search)}>
              <Combobox.Input
                render={<Input dense className={styles.searchField} />}
                placeholder={searchLabel}
                aria-label={searchLabel}
              />
              <MagnifyingGlassIcon size={16} aria-hidden {...applyStyles(styles.glass)} />
            </div>
            <Combobox.Empty>
              <div {...applyStyles(typography.body, selectStyles.label)}>{emptyLabel}</div>
            </Combobox.Empty>
            <Combobox.List {...applyStyles(styles.list)}>
              {groups
                ? (group: Group) => (
                    <Combobox.Group key={group.label} items={group.items}>
                      {group.label && (
                        <Combobox.GroupLabel {...applyStyles(typography.label, selectStyles.label)}>
                          {group.label}
                        </Combobox.GroupLabel>
                      )}
                      <Combobox.Collection>{renderItem}</Combobox.Collection>
                    </Combobox.Group>
                  )
                : renderItem}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
