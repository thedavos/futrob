import { useId, useState, type ReactNode, type RefObject } from "react";
import { Link, useHydrated } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import {
  CaretDownIcon,
  CheckIcon,
  ListBulletsIcon,
  TreeStructureIcon,
  UsersThreeIcon,
  XIcon,
} from "@phosphor-icons/react";
import {
  applyStyles,
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  TabsList,
  TabsTrigger,
  typography,
} from "@futrob/ui";
import { colors, space } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";

const views = [
  { value: "canvas", icon: TreeStructureIcon, label: "bracket.views.canvas" },
  { value: "list", icon: ListBulletsIcon, label: "bracket.views.list" },
] as const;

export function BracketNavigation({
  team,
  teams,
  view,
  tieCount,
  teamSelect,
  onTeamChange,
  children,
}: {
  readonly team: string | null;
  readonly teams: readonly string[];
  readonly view?: "list";
  readonly tieCount: number;
  readonly teamSelect: RefObject<HTMLButtonElement | null>;
  readonly onTeamChange: (name?: string) => void;
  readonly children: ReactNode;
}) {
  const { t } = useI18n();
  const hydrated = useHydrated();
  const [openedBeforeHydration, setOpenedBeforeHydration] = useState(false);
  const selectionId = useId();
  const options = [
    { label: t("bracket.filter.allTeams"), value: "" },
    ...teams.map((name) => ({ label: name, value: name })),
  ];
  const filterLabel = (
    <>
      <UsersThreeIcon aria-hidden="true" size={16} />
      {t("portal.bracket.team")}
    </>
  );
  const clear = t("bracket.filter.clear");
  const filterProps = {
    "aria-label": t("bracket.filter.team"),
    "aria-describedby": team ? selectionId : undefined,
  };

  return (
    <div {...applyStyles(styles.toolbar)}>
      {hydrated ? (
        <TabsList className={styles.views} aria-label={t("bracket.views.label")}>
          {views.map(({ value, icon: Icon, label }) => (
            <TabsTrigger value={value} key={value}>
              <Icon aria-hidden="true" size={12} />
              {t(label)}
            </TabsTrigger>
          ))}
        </TabsList>
      ) : (
        <nav aria-label={t("bracket.views.label")} {...applyStyles(styles.links)}>
          {views.map(({ value, icon: Icon, label }) => {
            const active = value === (view ?? "canvas");
            return (
              <Link
                key={value}
                to="."
                activeOptions={{ exact: true }}
                search={{ team: team ?? undefined, view: value === "list" ? value : undefined }}
                aria-current={active ? "page" : undefined}
                {...applyStyles(typography.label, styles.link, active && styles.active)}
              >
                <Icon aria-hidden="true" size={12} />
                {t(label)}
              </Link>
            );
          })}
        </nav>
      )}

      {teams.length > 0 ? (
        <div {...applyStyles(styles.filter)}>
          {hydrated ? (
            <Select
              defaultOpen={openedBeforeHydration}
              items={options}
              onValueChange={(value) => onTeamChange(value ? String(value) : undefined)}
              value={team ?? ""}
            >
              <SelectTrigger ref={teamSelect} className={styles.trigger} {...filterProps}>
                {filterLabel}
              </SelectTrigger>
              <SelectContent align="end" className={styles.popup}>
                {options.map(({ label, value }) => (
                  <SelectItem className={styles.option} key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <details
              ref={(menu) => {
                if (menu?.open) setOpenedBeforeHydration(true);
              }}
              {...applyStyles(stylex.defaultMarker())}
            >
              <summary {...filterProps} {...applyStyles(styles.summary, styles.trigger)}>
                {filterLabel}
                <CaretDownIcon aria-hidden="true" size={16} {...applyStyles(styles.caret)} />
              </summary>
              <ul {...applyStyles(styles.options)}>
                {options.map(({ label, value }) => {
                  const selected = value === (team ?? "");
                  return (
                    <li key={value}>
                      <Link
                        to="."
                        search={{ team: value || undefined, view }}
                        activeOptions={{ exact: true }}
                        aria-current={selected ? "true" : undefined}
                        {...applyStyles(
                          typography.body,
                          styles.option,
                          styles.nativeOption,
                          selected && styles.selected,
                        )}
                      >
                        {label}
                        {selected ? <CheckIcon aria-hidden="true" size={16} /> : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </details>
          )}
        </div>
      ) : null}

      <div {...applyStyles(styles.context)}>
        {team ? (
          <>
            <CheckIcon aria-hidden="true" size={16} {...applyStyles(styles.selected)} />
            <span id={selectionId} {...applyStyles(typography.label, styles.club)}>
              {team}{" "}
              <span {...applyStyles(styles.count)}>
                ·{" "}
                {tieCount === 1
                  ? t("bracket.encounters.one")
                  : t("bracket.encounters.other", { count: tieCount })}
              </span>
            </span>
            {hydrated ? (
              <Button
                aria-label={clear}
                title={clear}
                onClick={() => {
                  teamSelect.current?.focus();
                  onTeamChange();
                }}
                type="button"
                size="icon"
                variant="ghost"
              >
                <XIcon aria-hidden="true" size={16} />
              </Button>
            ) : (
              <Link
                to="."
                search={{ view }}
                activeOptions={{ exact: true }}
                aria-label={clear}
                title={clear}
                {...applyStyles(styles.clear)}
              >
                <XIcon aria-hidden="true" size={16} />
              </Link>
            )}
          </>
        ) : (
          children
        )}
      </div>
    </div>
  );
}

const narrow = "@container (max-width: 17rem)";
const styles = stylex.create({
  toolbar: {
    containerType: "inline-size",
    position: "relative",
    display: "grid",
    alignItems: "center",
    gridTemplateColumns: {
      default: "max-content minmax(0, 1fr)",
      [media.sm]: "max-content minmax(0, 1fr) 12rem",
    },
    columnGap: { default: space.s3, [media.sm]: space.s4 },
    rowGap: space.s2,
  },
  views: {
    gridColumn: { default: null, [narrow]: "1 / -1" },
    minHeight: "calc(var(--control-height-touch) + 6px)",
  },
  links: {
    gridColumn: { default: null, [narrow]: "1 / -1" },
    display: "flex",
    padding: 3,
    backgroundColor: colors.muted,
    borderRadius: "var(--corner-lg)",
  },
  link: {
    display: "inline-flex",
    minHeight: "var(--control-height-touch)",
    alignItems: "center",
    gap: "0.375rem",
    paddingInline: space.s2,
    color: { default: colors.mutedForeground, ":hover": colors.foreground },
    textDecorationLine: "none",
    borderRadius: "var(--corner-md)",
  },
  active: { backgroundColor: colors.background, color: colors.foreground },
  filter: {
    gridColumn: { default: "-2", [narrow]: "1 / -1" },
    gridRow: { default: "1", [narrow]: "auto" },
    minWidth: 0,
  },
  trigger: {
    color: colors.foreground,
    fontSize: "var(--text-sm)",
    minHeight: "var(--control-height-touch)",
    paddingInline: { default: space.s2, [media.sm]: space.s3 },
    gap: space.s1,
  },
  summary: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: "var(--corner-lg)",
    borderWidth: 1,
    borderColor: colors.input,
    borderStyle: "solid",
    backgroundColor: colors.surface,
    cursor: "pointer",
    listStyle: "none",
    "::-webkit-details-marker": { display: "none" },
  },
  caret: {
    color: colors.mutedForeground,
    flexShrink: 0,
    rotate: { default: "0deg", [stylex.when.ancestor("[open]")]: "180deg" },
  },
  popup: { width: "min(21rem, calc(100vw - 2.5rem))" },
  options: {
    position: "absolute",
    insetInlineEnd: 0,
    zIndex: 4,
    width: "min(100%, 21rem)",
    listStyle: "none",
    padding: space.s1,
    margin: 0,
    marginTop: space.s1,
    maxHeight: "50svh",
    overflowY: "auto",
    backgroundColor: colors.surface,
    borderRadius: "var(--corner-lg)",
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: "solid",
  },
  option: { minHeight: "var(--control-height-touch)", overflowWrap: "anywhere" },
  nativeOption: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s2,
    paddingInline: space.s2,
    borderRadius: "var(--corner-md)",
    color: colors.foreground,
    textDecorationLine: "none",
    backgroundColor: { default: "transparent", ":hover": colors.surfaceRaised },
  },
  context: {
    gridColumn: { default: "1 / -1", [media.sm]: "2" },
    gridRow: { default: "2", [media.sm]: "1", [narrow]: "auto" },
    flexWrap: "wrap",
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s2,
  },
  selected: { color: colors.primary, flexShrink: 0 },
  club: { minWidth: 0, overflowWrap: "anywhere" },
  count: { color: colors.mutedForeground, whiteSpace: "nowrap" },
  clear: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    minWidth: "var(--control-height-touch)",
    minHeight: "var(--control-height-touch)",
    color: colors.foreground,
  },
});
