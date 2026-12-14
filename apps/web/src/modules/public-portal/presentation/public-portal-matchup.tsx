import { Fragment, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { PublicCalendarEntryDto } from "@futrob/api-contracts";
import { applyStyles, Caption, Score, Text, typography, vis } from "@futrob/ui";
import { ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { portalCalendarSearchSchema, scoreLabel, type PortalRef } from "./public-portal-model.ts";
import { heroStyles } from "./public-portal-cover-hero.styles.ts";
import { matchupStyles } from "./public-portal-matchup.styles.ts";
import { sharedStyles } from "./public-portal-shared.styles.ts";

export function PortalRoundTime({
  round,
  agenda = false,
  children,
}: {
  readonly round: number;
  readonly agenda?: boolean;
  readonly children: ReactNode;
}) {
  const { t } = useI18n();
  const label = t("portal.calendar.round", { round });
  return (
    <div {...applyStyles(matchupStyles.roundTime, agenda && matchupStyles.agendaRoundTime)}>
      <span {...applyStyles(vis.srOnly)}>{label}</span>
      <abbr
        title={label}
        aria-hidden="true"
        {...applyStyles(typography.caption, matchupStyles.roundTag)}
      >
        {t("portal.calendar.roundShort", { round })}
      </abbr>
      {children}
    </div>
  );
}

export function PortalMatchScore({
  compact = false,
  featured = false,
  row = false,
  score,
}: {
  readonly compact?: boolean;
  readonly featured?: boolean;
  readonly row?: boolean;
  readonly score: PublicCalendarEntryDto["score"];
}) {
  const { t } = useI18n();
  return score ? (
    <Score
      as="span"
      align="center"
      size={row ? "table" : "default"}
      className={[
        compact && sharedStyles.compactScore,
        featured && heroStyles.featuredScore,
        row && sharedStyles.rowScore,
        row && score.length > 1 && sharedStyles.twoMatches,
      ]}
      aria-label={t("portal.encounter.score", { score: scoreLabel(score) })}
    >
      <span {...applyStyles(vis.srOnly)}>{scoreLabel(score)}</span>
      {/* The calendar has no resolution mode. Two scores need not form an aggregate. */}
      {score.map((leg, index) => (
        <span
          key={index}
          aria-hidden="true"
          {...applyStyles(
            row ? sharedStyles.rowLeg : featured ? heroStyles.featuredLeg : sharedStyles.leg,
          )}
        >
          {(row || featured) && score.length > 1 ? (
            <Caption
              as="span"
              className={row ? sharedStyles.matchNumber : heroStyles.featuredNumber}
            >
              {t("portal.encounter.matchShort", { number: index + 1 })}
            </Caption>
          ) : null}
          <span
            {...applyStyles(
              featured && heroStyles.featuredGoals,
              leg.homeGoals > leg.awayGoals && sharedStyles.scoreLead,
            )}
          >
            {leg.homeGoals}
          </span>
          <span
            {...applyStyles(
              sharedStyles.legDash,
              row && sharedStyles.rowDash,
              featured && heroStyles.wideOnly,
            )}
          >
            –
          </span>
          <span
            {...applyStyles(
              featured && heroStyles.featuredGoals,
              leg.awayGoals > leg.homeGoals && sharedStyles.scoreLead,
            )}
          >
            {leg.awayGoals}
          </span>
        </span>
      ))}
    </Score>
  ) : (
    <span {...applyStyles(row ? [typography.caption, sharedStyles.rowVs] : sharedStyles.pitchVs)}>
      {t("portal.encounter.versus")}
    </span>
  );
}

// Offer a line break within joined club names without changing the calendar filter.
function coverClubName(name: string) {
  const parts = name.split(/(?<=\p{Ll})(?=\p{Lu})/u);
  if (parts.length === 1) return name;
  return (
    <span>
      {parts.map((part, i) =>
        i === 0 ? (
          part
        ) : (
          <Fragment key={i}>
            <wbr {...applyStyles(heroStyles.narrowOnly)} />
            {part}
          </Fragment>
        ),
      )}
    </span>
  );
}

/** A match publishes club names, not profile references. Only link to a valid calendar filter. */
export function PortalMatchTeam({
  name,
  portalRef,
  layout,
  home = false,
  selectedTeam,
  describedBy,
  resetScroll = true,
}: {
  readonly name: string;
  readonly portalRef?: PortalRef;
  readonly layout: "pitch" | "summary" | "row" | "inline";
  readonly home?: boolean;
  readonly selectedTeam?: string | null;
  readonly describedBy?: string;
  readonly resetScroll?: boolean;
}) {
  const { t } = useI18n();
  const linked = portalRef && portalCalendarSearchSchema.parse({ team: name }).team;
  const selected = layout === "row" && selectedTeam === name;
  const side = applyStyles(
    sharedStyles.side,
    layout === "pitch" && heroStyles.pitchClub,
    layout === "summary" && (home ? sharedStyles.summaryHome : sharedStyles.summaryAway),
    layout === "row" && (home ? sharedStyles.sideHome : sharedStyles.sideAway),
    selected && sharedStyles.selectedSide,
    selected && home && sharedStyles.selectedHome,
    !!linked && sharedStyles.clubLink,
    !!linked && layout === "inline" && sharedStyles.inlineClub,
  );
  const content =
    layout === "inline" ? (
      coverClubName(name)
    ) : (
      <>
        <ClubCrestAvatar
          name={name}
          imageUrl={null}
          className={
            layout === "pitch"
              ? heroStyles.crestPitch
              : layout === "summary"
                ? sharedStyles.summaryCrest
                : sharedStyles.crest
          }
        />
        <Text
          align={layout === "pitch" ? "center" : "start"}
          weight={selected ? "bold" : "semibold"}
          className={[
            sharedStyles.teamName,
            layout === "pitch" && heroStyles.pitchName,
            layout === "summary" && sharedStyles.summaryName,
            !!linked && sharedStyles.linkedName,
          ]}
        >
          {layout === "pitch" ? coverClubName(name) : name}
        </Text>
        {selected ? (
          <span {...applyStyles(vis.srOnly)}>{t("portal.calendar.selectedTeam")}</span>
        ) : null}
      </>
    );
  if (!linked) return <div {...side}>{content}</div>;
  return (
    <Link
      aria-label={t("portal.team.calendar", { team: name })}
      aria-describedby={describedBy}
      params={portalRef}
      to="/$organizationSlug/$competitionKey/calendar"
      search={{ team: name }}
      resetScroll={resetScroll}
      {...side}
    >
      {content}
    </Link>
  );
}

export function PortalMatchup({
  entry,
  portalRef,
  selectedTeam,
}: {
  readonly entry: PublicCalendarEntryDto;
  readonly portalRef?: PortalRef;
  readonly selectedTeam?: string | null;
}) {
  return (
    <div {...applyStyles(sharedStyles.summaryMatchup)}>
      <PortalMatchTeam
        layout="summary"
        name={entry.homeTeamName}
        home
        portalRef={selectedTeam === entry.homeTeamName ? undefined : portalRef}
        resetScroll={false}
      />
      <PortalMatchScore compact score={entry.status === "official" ? entry.score : null} />
      <PortalMatchTeam
        layout="summary"
        name={entry.awayTeamName}
        portalRef={selectedTeam === entry.awayTeamName ? undefined : portalRef}
        resetScroll={false}
      />
    </div>
  );
}
