import type { GetMyPlayerInsightsResponse } from "@futrob/api-contracts";
import { applyStyles, Caption, Heading, typography } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { profileLayout } from "../player-profile/player-profile-layout.ts";
import { insightFormat } from "./insights-copy.ts";
import { styles } from "./player-insights.styles.ts";

type ReadyInsights = Extract<GetMyPlayerInsightsResponse, { status: "ready" }>;
type ReadyStreaks = Extract<ReadyInsights["streaks"], { status: "ready" }>;
type Streak = ReadyStreaks["wins"]["current"];

const STREAKS = ["wins", "scoring", "assisting"] as const;

export function ConsistencySection({ insights }: { readonly insights: ReadyInsights }) {
  return (
    <div {...applyStyles(styles.columns)}>
      <Streaks streaks={insights.streaks} />
      <RatingConsistency consistency={insights.consistency} />
    </div>
  );
}

function Streaks({ streaks }: { readonly streaks: ReadyInsights["streaks"] }) {
  const { t } = useI18n();
  return (
    <section
      aria-label={t("insights.streaks.title")}
      {...applyStyles(profileLayout.panel, styles.stack)}
    >
      <div {...applyStyles(styles.tight)}>
        <Heading as="h3" className={profileLayout.title}>
          {t("insights.streaks.title")}
        </Heading>
        <Caption>
          {streaks.status === "ready"
            ? t("insights.streaks.window", { count: streaks.appearances })
            : t(`insights.streaks.${streaks.reason}`)}
        </Caption>
      </div>
      {streaks.status === "ready" ? (
        <ul {...applyStyles(styles.list)}>
          {STREAKS.map((kind) => (
            <li key={kind} {...applyStyles(typography.body, styles.item)}>
              <strong {...applyStyles(styles.strong)}>{t(`insights.streaks.${kind}`)}</strong>
              <dl {...applyStyles(styles.figures)}>
                <StreakFigure
                  label={t("insights.streaks.current")}
                  streak={streaks[kind].current}
                />
                <StreakFigure
                  label={t("insights.streaks.longest")}
                  streak={streaks[kind].longest}
                />
              </dl>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function StreakFigure({ label, streak }: { readonly label: string; readonly streak: Streak }) {
  const { t, locale } = useI18n();
  const length = streak
    ? t(streak.atLeast ? "insights.streaks.atLeast" : "player.statistics.matchesCount", {
        count: streak.length,
      })
    : t("insights.streaks.undetermined");
  return (
    <div>
      <dt>
        <Caption as="span">{label}</Caption>
      </dt>
      <dd>
        <span {...applyStyles(typography.body, streak ? styles.strong : styles.muted)}>
          {length}
        </span>
        {streak?.from && streak.to ? (
          <Caption>{insightFormat(locale).range({ from: streak.from, to: streak.to })}</Caption>
        ) : null}
      </dd>
    </div>
  );
}

function RatingConsistency({
  consistency,
}: {
  readonly consistency: ReadyInsights["consistency"];
}) {
  const { t, locale } = useI18n();
  const format = insightFormat(locale);
  return (
    <section
      aria-label={t("insights.consistency.title")}
      {...applyStyles(profileLayout.panel, styles.stack)}
    >
      <Heading as="h3" className={profileLayout.title}>
        {t("insights.consistency.title")}
      </Heading>
      {consistency.status === "ready" ? (
        <>
          <strong {...applyStyles(typography.title, styles.lime)}>
            {t("insights.consistency.deviation", { value: format.number(consistency.deviation) })}
          </strong>
          <Caption>{t("insights.consistency.formula", { count: consistency.sampleCount })}</Caption>
          <dl {...applyStyles(styles.figures)}>
            {(["mean", "lowest", "highest"] as const).map((key) => (
              <div key={key}>
                <dt>
                  <Caption as="span">{t(`insights.consistency.${key}`)}</Caption>
                </dt>
                <dd {...applyStyles(typography.body, styles.strong)}>
                  {format.number(consistency[key])}
                </dd>
              </div>
            ))}
          </dl>
        </>
      ) : (
        <Caption>
          {t(`insights.consistency.${consistency.status}`, {
            count: consistency.sampleCount,
            required: consistency.required,
          })}
        </Caption>
      )}
    </section>
  );
}
