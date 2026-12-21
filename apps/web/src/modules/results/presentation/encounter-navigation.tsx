import { ArrowsClockwiseIcon, CalendarBlankIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import {
  applyStyles,
  Alert,
  AlertDescription,
  Button,
  PageHeader,
  PageHeaderActions,
  PageHeaderDescription,
  PageHeaderTitle,
  vis,
} from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import type { EncounterListReturn } from "./encounter-list-return.ts";
import { EncounterBreadcrumb, type ListLink } from "./encounter-page-skeleton.tsx";
import { styles } from "./encounter-page.styles.ts";

export function EncounterUnavailable({
  kind,
  link,
  retry,
  t,
}: {
  readonly kind: "forbidden" | "not_found" | "error";
  readonly link: ListLink;
  readonly retry?: () => void;
  readonly t: Translator;
}) {
  if (kind === "error" && retry) {
    return (
      <main {...applyStyles(styles.main)}>
        <h1 {...applyStyles(vis.srOnly)}>{t("encounter.error")}</h1>
        <EncounterBreadcrumb link={link} t={t} />
        <RetryAlert message={t("encounter.error")} retry={retry} t={t} />
      </main>
    );
  }
  return (
    <main {...applyStyles(styles.main)}>
      <PageHeader>
        <PageHeaderTitle>
          {kind === "forbidden" ? t("encounter.forbidden.title") : t("encounter.notFound.title")}
        </PageHeaderTitle>
        <PageHeaderDescription>
          {kind === "forbidden"
            ? t("encounter.forbidden.description")
            : t("encounter.notFound.description")}
        </PageHeaderDescription>
        <PageHeaderActions>
          <Button dense render={link.element} role="link" variant="secondary">
            {link.back}
          </Button>
        </PageHeaderActions>
      </PageHeader>
    </main>
  );
}
export function listLink({
  competitionId,
  listReturn,
  organizationId,
  t,
}: {
  readonly competitionId: string;
  readonly listReturn: EncounterListReturn | null;
  readonly organizationId: string;
  readonly t: Translator;
}): ListLink {
  const matches = {
    label: t("pages.competitionPlayer.matches.title"),
    back: t("encounter.backToMatches"),
  };
  if (listReturn?.from === "fixture") {
    return {
      label: t("pages.competition.fixture.title"),
      back: t("encounter.backToFixture"),
      element: (
        <Link
          params={{ orgId: organizationId, competitionId }}
          search={listReturn.search}
          to="/orgs/$orgId/competitions/$competitionId/fixture"
        />
      ),
    };
  }
  const search = listReturn?.search ?? {};
  const from = listReturn?.from ?? "encounters";
  switch (from) {
    case "matches":
      return {
        ...matches,
        element: (
          <Link
            params={{ orgId: organizationId, competitionId }}
            search={search}
            to="/orgs/$orgId/competitions/$competitionId/matches"
          />
        ),
      };
    case "player-matches":
      return {
        ...matches,
        element: (
          <Link
            params={{ competitionId }}
            search={search}
            to="/player/competitions/$competitionId/matches"
          />
        ),
      };
    case "encounters":
      return {
        label: t("pages.competition.encounters.title"),
        back: t("encounter.backToEncounters"),
        element: (
          <Link
            params={{ orgId: organizationId, competitionId }}
            search={search}
            to="/orgs/$orgId/competitions/$competitionId/encounters"
          />
        ),
      };
    default: {
      const exhaustive: never = from;
      return exhaustive;
    }
  }
}

export function EncounterTopBar({
  title,
  link,
  refresh,
  refreshing,
  t,
}: {
  readonly title: string;
  readonly link: ListLink;
  readonly refresh?: () => void;
  readonly refreshing: boolean;
  readonly t: Translator;
}) {
  return (
    <>
      <h1 {...applyStyles(vis.srOnly)}>{title}</h1>
      <div {...applyStyles(styles.topBar)}>
        <EncounterBreadcrumb current={title} link={link} t={t} />
        {refresh ? (
          <Button
            dense
            aria-label={t("encounter.refresh")}
            disabled={refreshing}
            onClick={refresh}
            variant="ghost"
          >
            <ArrowsClockwiseIcon aria-hidden="true" />
            <span {...applyStyles(styles.refreshText)}>{t("encounter.refresh")}</span>
          </Button>
        ) : null}
      </div>
    </>
  );
}
export function ScheduleAlert({
  count,
  open,
  t,
}: {
  readonly count: number;
  readonly open: () => void;
  readonly t: Translator;
}) {
  return (
    <Alert variant="warning">
      <AlertDescription>
        <div {...applyStyles(styles.alertRow)}>
          <span {...applyStyles(styles.status)}>
            <CalendarBlankIcon aria-hidden="true" />
            {t("encounter.overview.scheduleAlert", { count: count })}
          </span>
          <Button onClick={open} variant="outline">
            {t("encounter.overview.openSchedule")}
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  );
}
