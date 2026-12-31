import { CalendarBlankIcon, SealCheckIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { Link, useRouter } from "@tanstack/react-router";
import type { GetPublicResultResponse } from "@futrob/api-contracts";
import {
  applyStyles,
  Badge,
  Button,
  Caption,
  Heading,
  PageHeaderTitle,
  Score,
  Skeleton,
} from "@futrob/ui";
import { colors, space } from "@futrob/ui/styles/tokens.stylex";
import stadium from "@/assets/kickoff-stadium.svg";
import { ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { MatchShareButton, type ResultSharing } from "./result-share-dialog.tsx";
import { roundLabel, resultSummary } from "./result-summary.ts";
import type { PortalRef } from "./public-portal-model.ts";
import { PortalStandaloneFrame } from "./public-portal-organization.tsx";
import { sharedStyles } from "./public-portal-shared.styles.ts";
import { PortalBusy } from "./public-portal-skeleton.tsx";
import { PortalError } from "./public-portal-states.tsx";
import { teamStyles } from "./public-portal-team.styles.ts";

type Result = GetPublicResultResponse["result"];

const stacked = "@container (max-width: 16rem)";
const wide = "@container (min-width: 31rem)";

const styles = stylex.create({
  body: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    textAlign: "center",
    gap: space.s4,
    marginInline: "auto",
    maxWidth: "42rem",
    width: "100%",
    paddingBlock: space.s6,
  },
  card: {
    containerType: "inline-size",
    width: "100%",
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: "var(--corner-xl)",
    overflow: "hidden",
  },
  scene: {
    position: "relative",
    isolation: "isolate",
    overflow: "hidden",
    paddingTop: { default: space.s5, [wide]: space.s6 },
    paddingBottom: { default: space.s6, [wide]: space.s8 },
    paddingInline: { default: space.s2, [wide]: space.s5 },
  },
  stadium: {
    position: "absolute",
    zIndex: -1,
    top: 0,
    left: "50%",
    translate: "-50% 0",
    width: { default: "126%", [wide]: "100%" },
    maxWidth: "none",
    height: { default: "123%", [wide]: "136%" },
    opacity: { default: 0.84, [stacked]: 0.32 },
    maskImage:
      "linear-gradient(to bottom, black 1.5rem, rgba(0,0,0,.38) 3rem, rgba(0,0,0,.38) 5rem, black 9rem)",
    pointerEvents: "none",
  },
  official: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: space.s1,
    color: colors.approved,
    fontWeight: 700,
    marginBottom: space.s2,
  },
  title: {
    fontSize: "clamp(1.3125rem, 4.1cqi, 1.75rem)",
    overflowWrap: "anywhere",
    marginBottom: space.s1,
  },
  board: {
    display: "grid",
    gridTemplateColumns: {
      default: "minmax(0, 1fr) auto minmax(0, 1fr)",
      [stacked]: "minmax(0, 1fr)",
    },
    gap: { default: space.s1, [stacked]: space.s4, [wide]: space.s3 },
    alignItems: "start",
    maxWidth: "36rem",
    marginInline: "auto",
    marginTop: { default: space.s6, [wide]: space.s8 },
  },
  longNames: {
    gridTemplateColumns: {
      default: "minmax(0, 1fr) auto minmax(0, 1fr)",
      "@container (max-width: 23rem)": "minmax(0, 1fr)",
    },
    gap: space.s3,
  },
  stack: { display: "flex", flexDirection: "column", gap: space.s2, alignItems: "center" },
  name: { overflowWrap: "anywhere", maxWidth: "100%", fontSize: "clamp(0.9375rem, 3cqi, 1.25rem)" },
  crest: { width: "clamp(3.25rem, 11cqi, 4.75rem)", height: "auto", aspectRatio: "1" },
  score: {
    display: "flex",
    alignItems: "center",
    gap: "2.5cqi",
    fontSize: "clamp(2.5rem, 14cqi, 5rem)",
    fontWeight: 800,
  },
  compactScore: { fontSize: "clamp(1.75rem, 9cqi, 3.25rem)" },
  dash: { fontSize: "0.5em", color: colors.mutedForeground, fontWeight: 500 },
  origin: { marginTop: space.s4 },
  actions: {
    display: "grid",
    justifyContent: "center",
    gridAutoFlow: { default: "row", [wide]: "column" },
    gridAutoColumns: { default: "minmax(0, 1fr)", [wide]: "minmax(0, 16.25rem)" },
    gap: space.s3,
    paddingBlock: space.s4,
    paddingInline: { default: space.s4, [stacked]: space.s1 },
    overflowWrap: "anywhere",
    borderTopColor: colors.border,
    borderTopStyle: "solid",
    borderTopWidth: 1,
    backgroundColor: colors.surface,
  },
});

function ResultSide({ team }: { readonly team: Result["home"] }) {
  return (
    <div {...applyStyles(styles.stack)}>
      <ClubCrestAvatar name={team.name} imageUrl={team.crestUrl} className={styles.crest} />
      <Heading as="h2" className={styles.name}>
        {team.name}
      </Heading>
    </div>
  );
}

export function PortalResultView({
  result,
  portalRef,
  readResult,
}: {
  readonly result: Result;
  readonly portalRef: PortalRef;
  readonly readResult?: ResultSharing["readResult"] | undefined;
}) {
  const { t } = useI18n();
  // Keep a long, unbroken club name out of a narrow side column.
  const longNames = [result.home, result.away].some((team) => /\S{11}/u.test(team.name));
  const compactScore =
    result.score.length > 1 ||
    result.score.some(({ homeGoals, awayGoals }) => homeGoals >= 10 || awayGoals >= 10);
  return (
    <PortalStandaloneFrame>
      <div {...applyStyles(styles.body)}>
        <div {...applyStyles(styles.card)}>
          <div {...applyStyles(styles.scene)}>
            <img src={stadium} alt="" data-outline="none" {...applyStyles(styles.stadium)} />
            <Caption className={styles.official}>
              <SealCheckIcon aria-hidden="true" weight="fill" size="1.3em" />
              {t("encounters.list.status.official")}
            </Caption>
            <PageHeaderTitle className={styles.title}>{result.competitionName}</PageHeaderTitle>
            <Caption>{roundLabel(result, t)}</Caption>
            <div
              role="img"
              aria-label={resultSummary(result, t)}
              {...applyStyles(styles.board, longNames && styles.longNames)}
            >
              <ResultSide team={result.home} />
              <div {...applyStyles(styles.stack)}>
                {result.score.map(({ homeGoals, awayGoals }, index) => (
                  <div key={index} {...applyStyles(styles.stack)}>
                    {result.score.length > 1 && (
                      <Caption>{t("encounter.slot.label", { slot: index + 1 })}</Caption>
                    )}
                    <Score
                      as="span"
                      className={[styles.score, compactScore && styles.compactScore]}
                    >
                      <span {...applyStyles(homeGoals > awayGoals && sharedStyles.scoreLead)}>
                        {homeGoals}
                      </span>
                      <span {...applyStyles(styles.dash)}>–</span>
                      <span {...applyStyles(awayGoals > homeGoals && sharedStyles.scoreLead)}>
                        {awayGoals}
                      </span>
                    </Score>
                  </div>
                ))}
              </div>
              <ResultSide team={result.away} />
            </div>
            {result.resultOrigin && (
              <Badge className={[sharedStyles.wrapLabel, styles.origin]} variant="outline">
                {t(`portal.encounter.origin.${result.resultOrigin}`)}
              </Badge>
            )}
          </div>
          <div {...applyStyles(styles.actions)}>
            {readResult && (
              <MatchShareButton
                variant="default"
                portalRef={portalRef}
                resultRef={result.ref}
                matchup={t("portal.encounter.label", {
                  home: result.home.name,
                  away: result.away.name,
                })}
                readResult={readResult}
              />
            )}
            <Button
              className={sharedStyles.wrapLabel}
              variant={readResult ? "outline" : "default"}
              render={<Link to="/$organizationSlug/$competitionKey/calendar" params={portalRef} />}
              role="link"
            >
              <CalendarBlankIcon aria-hidden="true" />
              {t("portal.cover.calendarLink")}
            </Button>
          </div>
        </div>
      </div>
    </PortalStandaloneFrame>
  );
}

export function PortalResultUnavailable() {
  const { t } = useI18n();
  return (
    <PortalStandaloneFrame>
      <div {...applyStyles(styles.body)}>
        <PageHeaderTitle>{t("portal.resultShare.unavailable")}</PageHeaderTitle>
        <Button render={<Link to="/" />} role="link" variant="outline">
          {t("portal.notFound.action")}
        </Button>
      </div>
    </PortalStandaloneFrame>
  );
}

export function PortalResultLoading() {
  const { t } = useI18n();
  return (
    <PortalStandaloneFrame>
      <PortalBusy label={t("portal.loading")}>
        <Skeleton {...applyStyles(teamStyles.blockBone)} />
      </PortalBusy>
    </PortalStandaloneFrame>
  );
}

export function PortalResultError() {
  const router = useRouter();
  return (
    <PortalStandaloneFrame>
      <PortalError onRetry={() => void router.invalidate()} />
    </PortalStandaloneFrame>
  );
}
