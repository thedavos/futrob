import { useMemo, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import type { GetMyStatisticsResponse } from "@futrob/api-contracts";
import { getFutrobClient, isUnauthorized } from "@/modules/api/futrob-client";
import {
  hasManualCompetition,
  hasOnlyManualHistory,
  playsOnlyManual,
} from "@/modules/competition/result-source";
import { StatGrid, type Stat } from "@/modules/player-insights/insight-parts";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { navigationCopy } from "@/modules/navigation/navigation-copy";
import { mobileQueryKeys } from "@/modules/query/query-keys";
import { useRefreshStaleOnReturn } from "@/modules/query/use-refresh-stale-on-return";
import { useSessionGeneration } from "@/modules/query/session-query-client-provider";
import { Card, EmptyState, ErrorState, LoadingState, Text } from "@/ui";
import type { PlayerSpaceCopy } from "./player-space-copy";
import { useMyCompetitions } from "./player-space-data";
import { PrerequisiteState } from "./player-space-states";
import { LoginRedirect } from "@/modules/identity/login-redirect";

/**
 * Asking for an EA club or account only makes sense to someone whose competitions read EA.
 * Players of `manual` competitions alone get `manual` instead; if that cannot be checked, the
 * prerequisite stays.
 */
export function EaPrerequisite({
  loadingLabel,
  manual,
  includeFinished = false,
  children,
}: {
  loadingLabel: string;
  manual: ReactNode;
  includeFinished?: boolean;
  children: ReactNode;
}) {
  const generation = useSessionGeneration();
  useRefreshStaleOnReturn(
    useMemo(() => mobileQueryKeys.playerSpace(generation, "my-competitions"), [generation]),
  );
  const mine = useMyCompetitions();
  if (isUnauthorized(mine.error)) return <LoginRedirect />;
  if (mine.isPending) return <LoadingState label={loadingLabel} />;
  const useManual =
    mine.data &&
    (includeFinished
      ? hasOnlyManualHistory(mine.data.competitions)
      : playsOnlyManual(mine.data.competitions));
  return useManual ? manual : children;
}

/** Mis partidos and its detail read EA: what is missing, or the way to manual competitions. */
export function MatchesPrerequisite({
  missing,
  loadingLabel,
  copy,
}: {
  missing: "club" | "game-account";
  loadingLabel: string;
  copy: PlayerSpaceCopy;
}) {
  const { language } = useMobileCopy();
  const { destinations } = navigationCopy(language);
  return (
    <EaPrerequisite
      loadingLabel={loadingLabel}
      manual={
        <PrerequisiteState
          title={copy.matches.manualTitle}
          description={copy.matches.manualDescription}
          actionLabel={copy.competitions.title}
          href="/player/competitions"
        />
      }
    >
      {missing === "club" ? (
        <PrerequisiteState
          title={copy.matches.needsClubTitle}
          description={copy.matches.needsClubDescription}
          actionLabel={destinations["ea-clubs"][0]}
          href="/player/ea-clubs"
        />
      ) : (
        <PrerequisiteState
          title={copy.matches.needsGameAccountTitle}
          description={copy.matches.needsGameAccountDescription}
          actionLabel={destinations["game-accounts"][0]}
          href="/player/game-accounts"
        />
      )}
    </EaPrerequisite>
  );
}

/** Shows approved official statistics whenever the player has manual competitions, even with EA linked. */
export function ManualOfficialStatisticsSection({ copy }: { copy: PlayerSpaceCopy }) {
  const generation = useSessionGeneration();
  useRefreshStaleOnReturn(
    useMemo(() => mobileQueryKeys.playerSpace(generation, "my-competitions"), [generation]),
  );
  const mine = useMyCompetitions();
  if (!mine.data || !hasManualCompetition(mine.data.competitions)) return null;
  return <OfficialStatistics copy={copy} />;
}

type Statistics = NonNullable<GetMyStatisticsResponse["statistics"]>;

/** The player's approved figures, for whom EA has none: what nobody measured is never a zero. */
export function OfficialStatistics({ copy }: { copy: PlayerSpaceCopy }) {
  const generation = useSessionGeneration();
  const queryKey = useMemo(
    () => mobileQueryKeys.playerSpace(generation, "official-statistics"),
    [generation],
  );
  useRefreshStaleOnReturn(queryKey);
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => getFutrobClient().statistics.getMyStatistics({}, { signal }),
    retry: false,
  });
  if (isUnauthorized(query.error)) return <LoginRedirect />;
  if (query.isError && !query.data) {
    return (
      <ErrorState
        title={copy.statistics.error}
        description={copy.matches.errorDescription}
        retryLabel={copy.retry}
        retrying={query.isFetching}
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (!query.data) return <LoadingState label={copy.statistics.loading} />;
  const { statistics } = query.data;
  const text = copy.statistics.official;
  if (!statistics || statistics.matchesPlayed === 0)
    return <EmptyState title={text.emptyTitle} description={text.emptyDescription} />;
  const stats = officialStats(statistics, copy);
  return (
    <Card title={text.title}>
      <Text role="caption" color="muted-foreground">
        {text.description}
      </Text>
      <StatGrid stats={stats} />
      {stats.some((stat) => stat.hint === text.unavailable) ? (
        <Text role="caption" color="muted-foreground">
          {text.unavailableDescription}
        </Text>
      ) : null}
    </Card>
  );
}

function officialStats(statistics: Statistics, copy: PlayerSpaceCopy): Stat[] {
  const { official, matches, mvp, rating } = copy.statistics;
  const labels = copy.match.stats;
  const number = new Intl.NumberFormat(copy.locale, { maximumFractionDigits: 2 });
  const { totals, averages, unavailableMetrics, partial } = statistics;
  const metrics = [
    ["goals", labels.goals, totals.goals],
    ["assists", labels.assists, totals.assists],
    ["yellowCards", official.yellowCards, totals.yellowCards],
    ["redCards", official.redCards, totals.redCards],
    ["minutes", labels.minutes, statistics.minutes],
    ["shots", labels.shots, totals.shots],
    ["passesMade", labels.passes, totals.passesMade],
    ["tacklesMade", labels.tackles, totals.tacklesMade],
    ["saves", labels.saves, totals.saves],
    ["mvpAwards", mvp, totals.mvpAwards],
    ["rating", rating, averages.rating],
  ] as const;
  return [
    { label: matches, value: number.format(statistics.matchesPlayed) },
    ...metrics.map(([metric, label, value]) => {
      // An older API does not name them; without an average nothing was measured either.
      const missing =
        value === null ||
        (unavailableMetrics
          ? unavailableMetrics.includes(metric)
          : metric !== "minutes" && averages[metric] === null);
      return missing
        ? { label, value: "—", hint: official.unavailable }
        : {
            label,
            value: number.format(value),
            hint: partial[metric] ? official.partial : undefined,
          };
    }),
  ];
}
