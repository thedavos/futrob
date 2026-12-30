import { Link } from "@tanstack/react-router";
import type { PublicRankingKindDto } from "@futrob/api-contracts";
import { applyStyles, Heading, Skeleton, TextLink, typography } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { PortalRef, PortalSection } from "./public-portal-model.ts";
import { coverStyles } from "./public-portal-cover.styles.ts";
import { rulesStyles } from "./public-portal-rules.styles.ts";
import { sharedStyles } from "./public-portal-shared.styles.ts";
import { boneStyles } from "./public-portal-skeleton.styles.ts";
import { teamsStyles } from "./public-portal-teams.styles.ts";
import { RankingsBones, StandingsBones } from "./public-portal-skeleton-tables.tsx";
import { styles } from "./public-portal.styles.ts";

const COVER_ROWS = [0, 1] as const;
const CALENDAR_ROUNDS = [0, 1] as const;
const CALENDAR_ROWS = [0, 1, 2] as const;
const TEAM_ROWS = [0, 1, 2, 3, 4, 5] as const;
const BRACKET_ROUNDS = [0, 1] as const;
const BRACKET_ENCOUNTERS = [0, 1] as const;
function EncounterBones({ count }: { readonly count: readonly number[] }) {
  return (
    <ul aria-hidden="true" {...applyStyles(styles.list)}>
      {count.map((index) => (
        <li key={index} {...applyStyles(sharedStyles.listItem)}>
          <div {...applyStyles(sharedStyles.row)}>
            <div {...applyStyles(sharedStyles.meta)}>
              <Skeleton {...applyStyles(styles.whenBone)} />
              <div {...applyStyles(sharedStyles.statusCell)}>
                <Skeleton {...applyStyles(boneStyles.badgeBone)} />
              </div>
            </div>
            <div {...applyStyles(sharedStyles.matchup)}>
              <div {...applyStyles(sharedStyles.side, sharedStyles.sideHome)}>
                <Skeleton {...applyStyles(styles.teamNameBone)} />
              </div>
              <div {...applyStyles(sharedStyles.side, sharedStyles.sideAway)}>
                <Skeleton {...applyStyles(styles.teamNameBone)} />
              </div>
              <Skeleton {...applyStyles(styles.scoreBone, sharedStyles.rowVs)} />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

function CoverBones({ portalRef }: { readonly portalRef: PortalRef | null }) {
  const { t } = useI18n();
  return (
    <div {...applyStyles(coverStyles.topGrid)}>
      <div {...applyStyles(coverStyles.stack)}>
        <Skeleton aria-hidden="true" {...applyStyles(boneStyles.coverHeroBone)} />
        {portalRef ? (
          <TextLink
            className={coverStyles.sectionAction}
            render={<Link params={portalRef} to="/$organizationSlug/$competitionKey/calendar" />}
          >
            {t("portal.cover.calendarLink")}
          </TextLink>
        ) : (
          <Skeleton aria-hidden="true" {...applyStyles(styles.linkBone)} />
        )}
        <section {...applyStyles(styles.section)}>
          <Heading as="h2">{t("portal.cover.results")}</Heading>
          <EncounterBones count={COVER_ROWS} />
        </section>
        <section {...applyStyles(styles.section)}>
          <Heading as="h2">{t("portal.cover.upcoming")}</Heading>
          <EncounterBones count={COVER_ROWS} />
        </section>
      </div>
      <div aria-hidden="true" {...applyStyles(coverStyles.stack)}>
        <Skeleton {...applyStyles(boneStyles.coverSummaryBone)} />
        <Skeleton {...applyStyles(boneStyles.coverSummaryBone)} />
      </div>
    </div>
  );
}

function CalendarBones() {
  return (
    <div {...applyStyles(styles.rounds)}>
      <Skeleton aria-hidden="true" {...applyStyles(boneStyles.calendarSummary)} />
      <div aria-hidden="true" {...applyStyles(boneStyles.toolbarRow)}>
        <Skeleton {...applyStyles(boneStyles.toolbarPillBone)} />
        <Skeleton {...applyStyles(boneStyles.toolbarFilterBone)} />
      </div>
      {CALENDAR_ROUNDS.map((round) => (
        <section key={round} {...applyStyles(styles.section)}>
          <Skeleton aria-hidden="true" {...applyStyles(styles.headingBone)} />
          <EncounterBones count={CALENDAR_ROWS} />
        </section>
      ))}
    </div>
  );
}

function TeamsBones() {
  const { t } = useI18n();
  return (
    <section {...applyStyles(styles.section)}>
      <Heading as="h2">{t("portal.section.teams")}</Heading>
      <ul aria-hidden="true" {...applyStyles(teamsStyles.list)}>
        {TEAM_ROWS.map((index) => (
          <li key={index} {...applyStyles(teamsStyles.team, teamsStyles.row)}>
            <div {...applyStyles(teamsStyles.identity)}>
              <Skeleton {...applyStyles(boneStyles.crestBone)} />
              <Skeleton {...applyStyles(styles.teamNameBone)} />
            </div>
            <div {...applyStyles(teamsStyles.record)}>
              <Skeleton {...applyStyles(boneStyles.subLineBone)} />
            </div>
            <div {...applyStyles(teamsStyles.points)}>
              <Skeleton {...applyStyles(boneStyles.badgeBone)} />
            </div>
            <Skeleton {...applyStyles(teamsStyles.calendarLink, boneStyles.calendarBone)} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function BracketBones() {
  return (
    <div {...applyStyles(styles.rounds)}>
      <div aria-hidden="true" {...applyStyles(boneStyles.toolbarRow)}>
        <Skeleton {...applyStyles(boneStyles.toolbarPillBone)} />
        <Skeleton {...applyStyles(boneStyles.toolbarFilterBone)} />
      </div>
      <section {...applyStyles(styles.section)}>
        <Skeleton aria-hidden="true" {...applyStyles(styles.headingBone)} />
        <ol aria-hidden="true" {...applyStyles(styles.bracket)}>
          {BRACKET_ROUNDS.map((round) => (
            <li key={round} {...applyStyles(styles.section)}>
              <Skeleton {...applyStyles(styles.headingBoneSm)} />
              <ul {...applyStyles(styles.list)}>
                {BRACKET_ENCOUNTERS.map((order) => (
                  <li key={order} {...applyStyles(styles.listItem, styles.bracketEncounter)}>
                    <Skeleton {...applyStyles(styles.bracketCaptionBone)} />
                    <div {...applyStyles(styles.bracketSide)}>
                      <Skeleton {...applyStyles(styles.bracketSideBone)} />
                      <Skeleton {...applyStyles(styles.scoreBone)} />
                    </div>
                    <div {...applyStyles(styles.bracketSide)}>
                      <Skeleton {...applyStyles(styles.bracketSideBone)} />
                      <Skeleton {...applyStyles(styles.scoreBone)} />
                    </div>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function RulesBones() {
  const { t } = useI18n();
  return (
    <div {...applyStyles(rulesStyles.columns)}>
      <div {...applyStyles(rulesStyles.stack)}>
        <Heading as="h2" className={typography.title}>
          {t("portal.rules.competitionTitle")}
        </Heading>
        <Skeleton aria-hidden="true" {...applyStyles(boneStyles.ruleStage)} />
        <Skeleton aria-hidden="true" {...applyStyles(boneStyles.ruleStage)} />
      </div>
      <div aria-hidden="true" {...applyStyles(rulesStyles.stack)}>
        <Skeleton {...applyStyles(styles.headingBone)} />
        <Skeleton {...applyStyles(boneStyles.ruleStage)} />
      </div>
    </div>
  );
}

export function PortalSectionBones({
  portalRef = null,
  rankingKind = "scorer",
  section,
}: {
  readonly portalRef?: PortalRef | null;
  readonly rankingKind?: PublicRankingKindDto;
  readonly section: PortalSection;
}) {
  switch (section) {
    case "cover":
      return <CoverBones portalRef={portalRef} />;
    case "calendar":
      return <CalendarBones />;
    case "standings":
      return <StandingsBones />;
    case "bracket":
      return <BracketBones />;
    case "teams":
      return <TeamsBones />;
    case "rankings":
      return <RankingsBones rankingKind={rankingKind} />;
    case "rules":
      return <RulesBones />;
    default: {
      const exhaustive: never = section;
      return exhaustive;
    }
  }
}
