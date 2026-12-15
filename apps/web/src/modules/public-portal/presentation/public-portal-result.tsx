import * as stylex from "@stylexjs/stylex";
import { Link, useRouter } from "@tanstack/react-router";
import type { GetPublicResultResponse } from "@futrob/api-contracts";
import {
  applyStyles,
  Badge,
  Button,
  Caption,
  Eyebrow,
  Heading,
  PageHeaderTitle,
  Score,
  Skeleton,
} from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import { colors, space } from "@futrob/ui/styles/tokens.stylex";
import { ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { MatchShareButton, type ResultSharing } from "./result-share-dialog.tsx";
import { roundLabel, resultSummary } from "./result-summary.ts";
export { resultSummary } from "./result-summary.ts";
import type { PortalRef } from "./public-portal-model.ts";
import { PortalStandaloneFrame } from "./public-portal-organization.tsx";
import { sharedStyles } from "./public-portal-shared.styles.ts";
import { PortalBusy } from "./public-portal-skeleton.tsx";
import { PortalError } from "./public-portal-states.tsx";
import { teamStyles } from "./public-portal-team.styles.ts";

type Result = GetPublicResultResponse["result"];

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
  actions: {
    display: "flex",
    flexDirection: { default: "column", [media.sm]: "row" },
    flexWrap: "wrap",
    justifyContent: "center",
    maxWidth: "100%",
    gap: space.s3,
  },
  board: {
    display: "grid",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      "@container (min-width: 18rem)": "minmax(0, 1fr) auto minmax(0, 1fr)",
    },
    gap: space.s3,
    alignItems: "center",
    width: "100%",
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: "var(--corner-xl)",
    paddingBlock: space.s6,
    paddingInline: space.s3,
  },
  stack: { display: "flex", flexDirection: "column", gap: space.s2, alignItems: "center" },
  name: { overflowWrap: "anywhere", maxWidth: "100%" },
  crest: { width: "3.5rem", height: "3.5rem" },
  initials: { fontSize: "1rem" },
});

function ResultSide({ team }: { readonly team: Result["home"] }) {
  return (
    <div {...applyStyles(styles.stack)}>
      <ClubCrestAvatar
        name={team.name}
        imageUrl={team.crestUrl}
        className={styles.crest}
        fallbackClassName={styles.initials}
      />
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
  return (
    <PortalStandaloneFrame>
      <div {...applyStyles(styles.body)}>
        <Eyebrow>{t("encounters.list.status.official")}</Eyebrow>
        <PageHeaderTitle className={styles.name}>{result.competitionName}</PageHeaderTitle>
        <Caption>{roundLabel(result, t)}</Caption>
        <div role="img" aria-label={resultSummary(result, t)} {...applyStyles(styles.board)}>
          <ResultSide team={result.home} />
          <div {...applyStyles(styles.stack)}>
            {result.score.map(({ homeGoals, awayGoals }, index) => (
              <div key={index} {...applyStyles(styles.stack)}>
                {result.score.length > 1 && (
                  <Caption>{t("encounter.slot.label", { slot: index + 1 })}</Caption>
                )}
                <Score as="span">
                  <span {...applyStyles(homeGoals > awayGoals && sharedStyles.scoreLead)}>
                    {homeGoals}
                  </span>
                  <span {...applyStyles(sharedStyles.scoreDash)}>–</span>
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
          <Badge className={sharedStyles.wrapLabel} variant="outline">
            {t(`portal.encounter.origin.${result.resultOrigin}`)}
          </Badge>
        )}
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
            {t("portal.cover.calendarLink")}
          </Button>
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
