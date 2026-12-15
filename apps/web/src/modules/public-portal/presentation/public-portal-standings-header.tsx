import { useRef } from "react";
import { useHydrated } from "@tanstack/react-router";
import {
  focusLinkedGroup,
  GroupPicker,
  GroupSteps,
  type Destination,
} from "./public-portal-group-navigation.tsx";
import * as stylex from "@stylexjs/stylex";
import { ArrowUpIcon, TableIcon } from "@phosphor-icons/react";
import { applyStyles, Button, TableHead, TableHeader, TableRow, typography } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { portalAction } from "./public-portal-action.styles.ts";
import { SharePortalButton, type PortalShareTarget } from "./public-portal-share.tsx";
import { standingsStyles } from "./public-portal-standings.styles.ts";

export function StandingsDetailsToggle({
  controls,
  expanded,
  onChange,
}: {
  readonly controls: string;
  readonly expanded: boolean | undefined;
  readonly onChange: (expanded: boolean) => void;
}) {
  const { t } = useI18n();
  const restoreFocus = useRef(false);
  const more = t("portal.standings.more");
  const less = t("portal.standings.less");
  const label = (
    <span {...applyStyles(typography.label, portalAction.label)}>
      <TableIcon aria-hidden="true" size={16} />
      {expanded === undefined ? (
        <>
          <span {...applyStyles(standingsStyles.more)}>{more}</span>
          <span {...applyStyles(standingsStyles.less)}>{less}</span>
        </>
      ) : expanded ? (
        less
      ) : (
        more
      )}
    </span>
  );

  if (expanded === undefined) {
    return (
      <details
        data-standings-stats=""
        ref={(menu) => {
          if (!menu) return;
          restoreFocus.current = menu.contains(document.activeElement);
          if (menu.open) onChange(true);
        }}
        {...applyStyles(standingsStyles.columnsToggle, stylex.defaultMarker())}
      >
        <summary
          aria-controls={controls}
          {...applyStyles(portalAction.action, portalAction.summary)}
        >
          {label}
        </summary>
      </details>
    );
  }

  return (
    <Button
      ref={(button) => {
        if (button && restoreFocus.current) {
          restoreFocus.current = false;
          button.focus({ preventScroll: true });
        }
      }}
      aria-controls={controls}
      aria-expanded={expanded}
      className={[portalAction.action, standingsStyles.columnsToggle]}
      onClick={() => onChange(!expanded)}
      type="button"
      variant="ghost"
    >
      {label}
    </Button>
  );
}

function Abbr({ full, short }: { readonly full: string; readonly short: string }) {
  return (
    <abbr title={full} {...applyStyles(standingsStyles.abbr)}>
      {short}
    </abbr>
  );
}

export const standingsDetailFields = [
  "wins",
  "draws",
  "losses",
  "goalsFor",
  "goalsAgainst",
] as const;

/** Match the pending table and the published rows, including responsive columns. */
export function PortalStandingsHeader({ isSwiss = false }: { readonly isSwiss?: boolean }) {
  const { t } = useI18n();
  return (
    <TableHeader>
      <TableRow>
        <TableHead scope="col" className={standingsStyles.positionCell}>
          <Abbr full={t("standings.col.position.full")} short={t("standings.col.position")} />
        </TableHead>
        <TableHead className={standingsStyles.teamCell} scope="col">
          {t("standings.col.team")}
        </TableHead>
        <TableHead align="end" className={standingsStyles.figure} scope="col">
          <Abbr full={t("standings.col.played.full")} short={t("standings.col.played")} />
        </TableHead>
        {standingsDetailFields.map((field) => (
          <TableHead key={field} align="end" className={standingsStyles.secondaryCol} scope="col">
            <Abbr
              full={t(`portal.standings.col.${field}.full`)}
              short={t(`portal.standings.col.${field}`)}
            />
          </TableHead>
        ))}
        <TableHead align="end" className={standingsStyles.figure} scope="col">
          <Abbr
            full={t("standings.col.goalDifference.full")}
            short={t("standings.col.goalDifference")}
          />
        </TableHead>
        {isSwiss ? (
          <TableHead align="end" className={standingsStyles.figure} scope="col">
            <Abbr full={t("standings.col.buchholz.full")} short={t("standings.col.buchholz")} />
          </TableHead>
        ) : null}
        <TableHead align="end" className={standingsStyles.formCol} scope="col">
          <Abbr full={t("standings.col.form.full")} short={t("standings.col.form")} />
        </TableHead>
        <TableHead align="end" className={standingsStyles.figure} scope="col">
          <Abbr full={t("standings.col.points.full")} short={t("standings.col.points")} />
        </TableHead>
      </TableRow>
    </TableHeader>
  );
}

export const groupIndexId = "standings-groups";

export function StandingsGroupHeader({
  id,
  groups,
  index,
  share,
}: {
  readonly id: string;
  readonly groups: readonly Destination[];
  readonly share?: PortalShareTarget;
  readonly index: number;
}) {
  const { t } = useI18n();
  const hydrated = useHydrated();
  const group = groups[index];
  if (!group) return null;
  const canJump = groups.length > 1;
  const interactive = hydrated && canJump;
  return (
    <div {...applyStyles(standingsStyles.groupHeader)}>
      <h3
        ref={canJump ? focusLinkedGroup : undefined}
        id={id}
        aria-label={group.title}
        tabIndex={canJump ? -1 : undefined}
        {...applyStyles(typography.title, standingsStyles.groupTitle)}
      >
        <span {...applyStyles(interactive && standingsStyles.desktopTitle)}>{group.title}</span>
        {interactive ? (
          <GroupPicker
            mobileOnly
            groups={groups}
            current={group}
            label={t("portal.standings.chooseGroup")}
          />
        ) : null}
      </h3>
      {canJump ? (
        <a
          href={`#${groupIndexId}`}
          {...applyStyles(
            typography.label,
            standingsStyles.backLink,
            interactive && standingsStyles.desktopBackLink,
          )}
        >
          <ArrowUpIcon aria-hidden="true" size={16} />
          {t("portal.standings.groups")}
        </a>
      ) : null}
      {canJump && share ? (
        <SharePortalButton
          key={group.id}
          iconLabel={t("portal.standings.shareGroup", { group: group.title })}
          origin={share.origin}
          path={`${share.path}#${group.id}`}
          title={`${share.title} · ${group.title}`}
        />
      ) : null}
      {interactive ? (
        <GroupSteps
          mobileOnly
          groups={groups}
          index={index}
          previousLabel={t("portal.standings.previousGroup")}
          nextLabel={t("portal.standings.nextGroup")}
        />
      ) : null}
    </div>
  );
}
