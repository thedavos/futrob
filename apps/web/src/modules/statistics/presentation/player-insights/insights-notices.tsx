import { Link } from "@tanstack/react-router";
import type { PlayerInsightsScopeDto } from "@futrob/api-contracts";
import { MONTHLY_PRICE_USD } from "@futrob/billing";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  applyStyles,
  Button,
  Caption,
  LoadingIndicator,
  Skeleton,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { profileLayout } from "../player-profile/player-profile-layout.ts";
import { coverageMessages, insightFormat } from "./insights-copy.ts";
import type { InsightsRefusal } from "./player-insights-queries.ts";
import { styles } from "./player-insights.styles.ts";

export function InsightsLoading({ label }: { readonly label: string }) {
  return (
    <div {...applyStyles(profileLayout.panel, styles.skeleton)}>
      <LoadingIndicator label={label} />
      {[0, 1, 2, 3, 4].map((row) => (
        <Skeleton key={row} className={styles.bar} />
      ))}
    </div>
  );
}

/** The gaps behind a partial window. Nothing on screen may claim the whole period then. */
export function CoverageNotice({ scope }: { readonly scope: PlayerInsightsScopeDto }) {
  const { t, locale } = useI18n();
  if (scope.coverage.status === "complete") return null;
  return (
    <Alert variant="warning">
      <AlertTitle>{t("insights.coverage.partial")}</AlertTitle>
      <AlertDescription>
        <ul {...applyStyles(styles.notes)}>
          {coverageMessages(scope, t, insightFormat(locale)).map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}

/** Sample size and the dates of the first and last appearance behind a section. */
export function SampleLine({
  matches,
  period,
}: {
  readonly matches: number;
  readonly period: { readonly from: string; readonly to: string } | null;
}) {
  const { t, locale } = useI18n();
  const sample = t("player.statistics.matchesCount", { count: matches });
  return (
    <Caption>
      {period ? `${sample} · ${insightFormat(locale).range(period)}` : sample}
      {" · EA"}
    </Caption>
  );
}

/** The server decides access on every read, so it can refuse while the plan still looks active. */
export function InsightsRefused({
  reason,
  onRecheck,
}: {
  readonly reason: InsightsRefusal;
  readonly onRecheck: () => void;
}) {
  const { t } = useI18n();
  if (reason === "not_in_plan") {
    return (
      <Alert variant="warning">
        <AlertTitle>{t("insights.denied.title")}</AlertTitle>
        <AlertDescription>
          <p>
            {t("insights.denied.description", {
              price: t("pricing.plus.price", { price: MONTHLY_PRICE_USD.player_premium }),
            })}
          </p>
          <Button dense type="button" variant="outline" onClick={onRecheck}>
            {t("insights.denied.recheck")}
          </Button>
        </AlertDescription>
      </Alert>
    );
  }
  return (
    <Alert variant="warning">
      <AlertTitle>
        {t(reason === "club_forbidden" ? "insights.club.title" : "insights.forbidden.title")}
      </AlertTitle>
      <AlertDescription>
        <p>
          {t(
            reason === "club_forbidden"
              ? "insights.club.description"
              : "insights.forbidden.description",
          )}
        </p>
        <Button dense variant="outline" render={<Link to="/player/game-accounts" />} role="link">
          {t("player.gameData.review")}
        </Button>
      </AlertDescription>
    </Alert>
  );
}
