import { isUnauthorized } from "@/modules/api/futrob-client";
import { ClubMark, Illustration } from "@/ui/player-art";
import { usePlayerProfile } from "@/modules/player-space/player-space-data";
import { Fragment, useState } from "react";
import { playerRoute } from "@/modules/navigation/player-route";
import { InvitationCode } from "./invitation-code";

import { View } from "react-native";
import { usePreloadMatchCenter, type MatchScope } from "@/modules/match-center/match-center-query";
import { competitionHref } from "@/modules/competition/competition-read-frame";
import { useRouter } from "expo-router";
import {
  activityRow,
  calendarDayKind,
  formatActivityTime,
  workspaceContextPath,
  type ActivityRow,
} from "@futrob/sdk";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { nativeRoute } from "@/modules/identity/native-route";
import { StackFrame } from "@/modules/navigation/stack-frame";
import { theme } from "@/theme/theme";
import {
  Button,
  Tabs,
  Icon,
  EmptyState,
  ErrorState,
  List,
  ListItem,
  LoadingState,
  Text,
} from "@/ui";
import { teamOrganizationCopy } from "./team-organization-copy";
import { isForbidden, useActivityFeed } from "./team-organization-data";
import { LoginRedirect } from "@/modules/identity/login-redirect";

function destinationHref(row: ActivityRow): string | null {
  const { destination } = row;
  if (!destination) return null;
  switch (destination.kind) {
    case "roster_invitations":
    case "entry_invitation":
      return "/player/invitations";
    case "competition":
    case "team": {
      const competition = workspaceContextPath({
        kind: "competition",
        organizationId: destination.organizationId,
        competitionId: destination.competitionId,
      });
      if (row.title === "competitionPublished") return competition;
      // The Team page shows its roster, invitations and entry status.
      const teamFact =
        row.title.startsWith("invitation.") ||
        row.title === "decision.entryApproved" ||
        row.title === "decision.entryRejected";
      return destination.kind === "team" && teamFact ? `${competition}/team` : null;
    }
  }
}

function ResultMark({ teamName }: { teamName: string }) {
  const { data } = usePlayerProfile();
  // The feed names the team without a club ID. Avoid picking a crest for ambiguous names.
  const matches = data?.externalClubs.filter((club) => club.externalClubName === teamName);
  return matches?.length === 1 && matches[0]?.imageUrl ? (
    <ClubMark club={{ name: teamName, imageUrl: matches[0].imageUrl }} size={26} />
  ) : (
    <Icon name="shield" size={26} />
  );
}

/**
 * Actividad: the organization's feed for its operators, or the actor's own feed (web's
 * `/orgs/:orgId/activity` and `/player/activity`). Newest first, a page at a time.
 */
export function ActivityScreen({ organizationId }: { organizationId?: string }) {
  const router = useRouter();
  const { language } = useMobileCopy();
  const copy = teamOrganizationCopy(language);
  const preload = usePreloadMatchCenter();
  const feed = useActivityFeed({ organizationId });
  const personal = organizationId === undefined;
  const titles = personal
    ? { ...copy.activity.titles, ...copy.activity.personalTitles }
    : copy.activity.titles;
  const [filter, setFilter] = useState<"all" | "pending">("all");
  const es = language === "es";
  const now = new Date();

  if (isUnauthorized(feed.error)) return <LoginRedirect />;

  function body() {
    if (!feed.data) {
      if (isForbidden(feed.error)) {
        return (
          <EmptyState
            title={copy.activity.forbiddenTitle}
            description={copy.activity.forbiddenDescription}
          />
        );
      }
      if (feed.isError) {
        return (
          <ErrorState
            title={copy.activity.error}
            description={copy.errorDescription}
            retryLabel={copy.retry}
            retrying={feed.isFetching}
            onRetry={() => void feed.refetch()}
          />
        );
      }
      return <LoadingState label={copy.activity.loading} rows={6} />;
    }
    const entries = feed.data.pages.flatMap((page) => page.activities);
    const rows = filter === "pending" ? entries.filter((item) => item.requiresAction) : entries;
    if (entries.length === 0) {
      return (
        <EmptyState
          title={copy.activity.emptyTitle}
          description={personal ? copy.activity.personalEmpty : copy.activity.organizationEmpty}
        />
      );
    }
    const formatter = new Intl.DateTimeFormat(language, {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
    const weekStart = new Date(now);
    weekStart.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    weekStart.setHours(0, 0, 0, 0);
    function groupLabel(at: Date) {
      if (calendarDayKind(at, now) === "today") return es ? "Hoy" : "Today";
      if (personal && at >= weekStart && at < now) return es ? "Esta semana" : "This week";
      return formatter.format(at);
    }
    const groups = new Map<string, typeof rows>();
    for (const entry of rows) {
      const day = groupLabel(new Date(entry.lastEventAt));
      const group = groups.get(day);
      if (group) group.push(entry);
      else groups.set(day, [entry]);
    }
    return (
      <>
        {!rows.length ? (
          <Text>{es ? "Sin pendientes en esta página" : "No pending items on this page"}</Text>
        ) : null}
        {Array.from(groups).map(([day, group]) => (
          <Fragment key={day}>
            <Text role="title" accessibilityRole="header">
              {day}
            </Text>
            <List label={copy.activity.title}>
              {group.map((entry) => {
                const row = activityRow(entry, now);
                const match: MatchScope | null =
                  entry.resourceType === "encounter" &&
                  entry.resourceId &&
                  entry.organizationId &&
                  entry.competitionId
                    ? {
                        organizationId: entry.organizationId,
                        competitionId: entry.competitionId,
                        encounterId: entry.resourceId,
                      }
                    : null;
                const href = match
                  ? competitionHref(match, `/encounters/${encodeURIComponent(match.encounterId)}`)
                  : destinationHref(row);
                const title = titles[row.title];
                const time = formatActivityTime(row.at, language, now);
                return (
                  <ListItem
                    key={row.id}
                    leading={
                      personal && row.title === "invitation.pending" ? (
                        <Illustration name="invitation" size={42} />
                      ) : personal && row.title === "officialResult" && entry.subject.teamName ? (
                        <ResultMark teamName={entry.subject.teamName} />
                      ) : (
                        <Icon
                          name={
                            entry.requiresAction
                              ? "mail"
                              : row.title === "officialResult"
                                ? "shield"
                                : match
                                  ? "fixture"
                                  : "bell"
                          }
                          size={personal && match ? 26 : 21}
                        />
                      )
                    }
                    title={title}
                    accessibilityLabel={
                      match && row.subtitle ? `${title} · ${row.subtitle}` : undefined
                    }
                    accessibilityHint={match || personal ? time : undefined}
                    description={
                      personal
                        ? row.subtitle || time
                        : [row.subtitle, time].filter(Boolean).join(" · ")
                    }
                    onIntent={match ? () => preload(match) : undefined}
                    onPress={href ? () => router.push(nativeRoute(playerRoute(href))) : undefined}
                  />
                );
              })}
            </List>
          </Fragment>
        ))}
        {feed.hasNextPage ? (
          <View style={{ gap: theme.spacing[2], alignItems: "flex-start" }}>
            <Button
              variant="outline"
              label={copy.activity.loadMore}
              loading={feed.isFetchingNextPage}
              onPress={() => void feed.fetchNextPage()}
            />
            {feed.isFetchNextPageError ? (
              <Text role="caption" color="danger" accessibilityRole="alert">
                {copy.activity.loadMoreFailed}
              </Text>
            ) : null}
          </View>
        ) : null}
      </>
    );
  }

  return (
    <StackFrame
      title={personal ? (es ? "Inicio" : "Home") : copy.activity.title}
      fallbackHref={
        organizationId
          ? `${workspaceContextPath({ kind: "organization", organizationId })}/more`
          : "/player"
      }
    >
      {personal ? (
        <Text role="page" accessibilityRole="header">
          {copy.activity.title}
        </Text>
      ) : (
        <Text color="muted-foreground">{copy.activity.organizationDescription}</Text>
      )}
      {personal ? (
        <Tabs
          stretch
          label={copy.activity.title}
          items={[
            { id: "all", label: es ? "Todo" : "All" },
            { id: "pending", label: es ? "Pendiente" : "Pending" },
          ]}
          value={filter}
          onChange={setFilter}
        />
      ) : null}
      {body()}
      {personal && filter === "pending" ? <InvitationCode /> : null}
    </StackFrame>
  );
}
