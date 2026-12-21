import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { ArrowRightIcon } from "@phosphor-icons/react";
import type { EditFixtureEncounterRequest } from "@futrob/api-contracts";
import { applyStyles, Caption, Text } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { WorkspaceClubCrest } from "@/shared/presentation/club-crest-avatar.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";

export const editStyles = stylex.create({
  error: { margin: 0, fontSize: "var(--text-xs)", color: colors.danger },
  form: { display: "flex", flexDirection: "column", minHeight: 0 },
  fields: { display: "flex", flexDirection: "column", gap: "1rem" },
  meta: {
    display: "flex",
    alignItems: "center",
    gap: "0.375rem",
    color: colors.mutedForeground,
    fontSize: "var(--text-xs)",
  },
  icon: { flexShrink: 0, color: colors.primary },
  pitch: {
    position: "relative",
    isolation: "isolate",
    display: "grid",
    gridTemplateColumns: "minmax(0,1fr) 2.5rem minmax(0,1fr)",
    alignItems: "center",
    backgroundColor: colors.background,
    borderRadius: "var(--corner-lg)",
    paddingTop: "0.875rem",
    paddingBottom: "0.5rem",
    paddingInline: "0.5rem",
    textAlign: "center",
    overflow: "hidden",
  },
  lines: {
    position: "absolute",
    inset: 0,
    zIndex: -1,
    pointerEvents: "none",
    width: "100%",
    height: "100%",
    color: colors.mutedForeground,
    opacity: 0.18,
  },
  club: {
    display: "flex",
    gap: "0.125rem",
    flexDirection: "column",
    alignItems: "center",
    minWidth: 0,
    overflowWrap: "anywhere",
  },
  crest: { width: "2.5rem", height: "2.5rem" },
  dateRow: {
    display: "grid",
    gridTemplateColumns: "minmax(0,1.12fr) minmax(0,1fr)",
    gap: "0.625rem",
  },
  inputs: { display: "grid", gap: "0.375rem" },
  teamOption: {
    height: "auto",
    minHeight: "var(--control-height-touch)",
    paddingInline: "0.25rem",
    paddingBlock: "0.25rem",
    backgroundColor: {
      default: "transparent",
      ":hover": colors.surface,
      ":is([data-popup-open])": colors.surface,
    },
    color: colors.foreground,
    borderColor: {
      default: "transparent",
      ":focus-visible": colors.ring,
      ":is([aria-invalid=true])": colors.danger,
    },
    justifyContent: "center",
    textAlign: "center",
    gap: "0.25rem",
    fontSize: "0.875rem",
    fontWeight: 600,
    lineHeight: 1.35,
    whiteSpace: "normal",
    overflowWrap: "anywhere",
  },
  teamText: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    minHeight: "var(--control-height-touch)",
    fontWeight: 600,
    fontSize: "0.875rem",
  },
  reason: { minHeight: "4.25rem", resize: "vertical" },
  change: {
    display: "grid",
    gridTemplateColumns: "minmax(0,1fr) auto minmax(0,1fr)",
    alignItems: "center",
    gap: "0.75rem",
    paddingBottom: "0.875rem",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
    overflowWrap: "anywhere",
  },
  value: { display: "grid", gap: "0.25rem", whiteSpace: "pre-wrap", overflowWrap: "anywhere" },
  updated: { fontWeight: 600, color: colors.primary },
  action: { flexGrow: { default: 1, [media.md]: 0 } },
});

export function FixturePair({
  home,
  away,
  homeControl,
  awayControl,
}: {
  readonly home: string;
  readonly away: string;
  readonly homeControl?: ReactNode;
  readonly awayControl?: ReactNode;
}) {
  const { t } = useI18n();
  const club = (name: string, control: ReactNode) => (
    <div {...applyStyles(editStyles.club)}>
      <WorkspaceClubCrest className={editStyles.crest} name={name} imageUrl={null} />
      {control ?? <span {...applyStyles(editStyles.teamText)}>{name}</span>}
    </div>
  );
  return (
    <div {...applyStyles(editStyles.pitch)}>
      <svg
        aria-hidden="true"
        viewBox="0 0 420 104"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        stroke="currentColor"
        {...applyStyles(editStyles.lines)}
      >
        <path d="M210 -5V110 M-1 8H41V96H-1M0 31H16V73H0M421 8H379V96H421M421 31H404V73H421M41 34Q61 52 41 70M379 34Q359 52 379 70" />
        <circle cx="210" cy="52" r="29" />
      </svg>
      {club(home, homeControl)}
      <Caption>{t("encounter.vs")}</Caption>
      {club(away, awayControl)}
    </div>
  );
}

export function FixtureEditSummary({
  request,
  previousStart,
  timeZone,
  previousTeams,
  nextTeams,
}: {
  readonly request: EditFixtureEncounterRequest;
  readonly previousStart: string;
  readonly timeZone: string;
  readonly previousTeams: string;
  readonly nextTeams: string;
}) {
  const { t, locale } = useI18n();
  const date = getDateTimeFormat(locale, { timeZone, dateStyle: "medium" });
  const clock = getDateTimeFormat(locale, { timeZone, timeStyle: "short" });
  const kickoff = (instant: string) => {
    const at = new Date(instant);
    return date.format(at) + "\n" + clock.format(at);
  };
  const change = (from: string, to: string, before: string, after: string) => (
    <div {...applyStyles(editStyles.change)}>
      <div {...applyStyles(editStyles.value)}>
        <Caption>{from}</Caption>
        <Text>{before}</Text>
      </div>
      <ArrowRightIcon size={16} aria-hidden="true" />
      <div {...applyStyles(editStyles.value)}>
        <Caption>{to}</Caption>
        <span {...applyStyles(editStyles.updated)}>{after}</span>
      </div>
    </div>
  );
  return (
    <>
      {request.scheduledStartAt ? (
        <div {...applyStyles(editStyles.inputs)}>
          {change(
            t("fixture.edit.before"),
            t("fixture.edit.after"),
            kickoff(previousStart),
            kickoff(request.scheduledStartAt),
          )}
          <Caption>{t("fixture.timeZone", { zone: timeZone })}</Caption>
        </div>
      ) : null}
      {request.homeTeamId
        ? change(
            t("fixture.edit.currentTeams"),
            t("fixture.edit.nextTeams"),
            previousTeams,
            nextTeams,
          )
        : null}
      <div {...applyStyles(editStyles.value)}>
        <Caption>{t("fixture.action.reason")}</Caption>
        <Text>{request.reason}</Text>
      </div>
      <Caption>{t("fixture.edit.audit")}</Caption>
    </>
  );
}
