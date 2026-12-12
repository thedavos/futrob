"use client";

import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import type { GetExploreCompetitionResponse, GetPublicRulesResponse } from "@futrob/api-contracts";
import {
  applyStyles,
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
  Button,
  Card,
  CardContent,
  Caption,
  EmptyState,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateIcon,
  EmptyStateTitle,
  Heading,
  Separator,
  Skeleton,
  useCopyToClipboard,
  useToast,
} from "@futrob/ui";
import {
  ArrowUpRightIcon,
  CheckIcon,
  LinkSimpleIcon,
  ShareNetworkIcon,
} from "@phosphor-icons/react";
import trophyUrl from "@/assets/trophy.webp";
import { CompetitionsClientError } from "@/modules/competitions/presentation/competitions-browser-client.ts";
import {
  useExploreCompetitionQuery,
  useMyAccessibleCompetitionsQuery,
} from "@/modules/competitions/presentation/competition-queries.ts";
import { useMyMembershipsQuery } from "@/modules/organizations/presentation/organization-queries.ts";
import {
  portalPath,
  type PortalRead,
  type PortalRef,
} from "@/modules/public-portal/presentation/public-portal-model.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { can } from "@/shared/presentation/permissions/index.ts";
import { useEffectivePermissions } from "@/shared/presentation/query/use-effective-permissions.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { ExploreCompetitionApplication } from "./explore-competition-application.tsx";
import { CompetitionFacts, CompetitionIdentity, RulesSummary } from "./explore-detail-info.tsx";
import { detailStyles as styles } from "./explore-detail.styles.ts";
import { exploreCompetitionShareUrl } from "./explore-search.ts";
import { exploreDetailContext } from "./explore-viewer-relation.ts";

type DetailOptions = {
  readonly application?: { readonly teamName: string } | null;
  readonly readRules: (input: { data: PortalRef }) => Promise<PortalRead<GetPublicRulesResponse>>;
};

export function ExploreCompetitionDetailPage({
  application,
  competitionId,
  notice,
  readRules,
}: DetailOptions & {
  readonly competitionId: string;
  readonly notice?: ReactNode;
}) {
  const { t } = useI18n();
  const query = useExploreCompetitionQuery(competitionId);
  const item = query.isSuccess ? query.data : undefined;
  const error = query.error instanceof CompetitionsClientError ? query.error : null;
  const denied = error?.status === 403;
  const missing = error?.status === 404 || error?.code === "competitions.not_discoverable";
  const label = query.isPending
    ? t("player.competitions.detail.loading")
    : denied
      ? t("player.competitions.detail.denied")
      : t("player.competitions.detail.notFound.title");
  return (
    <main {...applyStyles(styles.main)}>
      <Breadcrumb aria-label={t("common.breadcrumb")}>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink className={styles.link} render={<Link to="/player/competitions" />}>
              {t("player.competitions.explore.breadcrumb.competitions")}
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbLink
              className={styles.link}
              render={<Link to="/player/competitions/explore" />}
            >
              {t("player.competitions.explore.breadcrumb.explore")}
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>{item?.competition.name ?? label}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      {notice}
      {query.isPending ? (
        <div aria-busy="true" aria-label={label} role="status" {...applyStyles(styles.grid)}>
          <Skeleton className={styles.loadingHero} />
          <Skeleton className={styles.loadingBody} />
          <Skeleton className={styles.loadingBody} />
        </div>
      ) : null}
      {denied || missing ? (
        <EmptyState fill>
          <EmptyStateIcon>
            <img alt="" data-outline="none" decoding="async" loading="lazy" src={trophyUrl} />
          </EmptyStateIcon>
          <EmptyStateCopy>
            <EmptyStateTitle>{label}</EmptyStateTitle>
            <EmptyStateDescription>
              {t(
                denied
                  ? "player.competitions.detail.deniedDescription"
                  : "player.competitions.detail.notFound.subtitle",
              )}
            </EmptyStateDescription>
          </EmptyStateCopy>
          <EmptyStateActions>
            <Button
              role="link"
              render={<Link to="/player/competitions/explore" />}
              variant="outline"
            >
              {t("player.competitions.detail.notFound.cta")}
            </Button>
          </EmptyStateActions>
        </EmptyState>
      ) : query.isError ? (
        <RetryAlert
          message={t("player.competitions.detail.error")}
          retry={() => void query.refetch()}
          t={t}
        />
      ) : null}
      {item ? (
        <CompetitionDetail
          key={item.competition.id}
          item={item}
          application={application}
          readRules={readRules}
        />
      ) : null}
    </main>
  );
}

function CompetitionDetail({
  item,
  application,
  readRules,
}: DetailOptions & { readonly item: GetExploreCompetitionResponse }) {
  const { t } = useI18n();
  const { id: competitionId, organizationId, status } = item.competition;
  const memberships = useMyMembershipsQuery({
    enabled: !item.organization.slug || !item.organization.logo,
  });
  const accessible = useMyAccessibleCompetitionsQuery();
  const access = useEffectivePermissions({ organizationId, competitionId }, [
    COMPETITION_PERMISSION.update,
  ]);
  const { relation, logo, portal, sharePublic } = exploreDetailContext(
    item,
    memberships.isSuccess ? memberships.data.memberships : [],
    can(access.allowed, COMPETITION_PERMISSION.update),
    accessible.isSuccess
      ? accessible.data.competitions.map(({ competition }) => competition.id)
      : [],
  );
  const rules = useQuery({
    queryKey: queryKeys.competitions.exploreRules(portal?.organizationSlug ?? "", competitionId),
    enabled: !!portal,
    queryFn: async () => {
      if (!portal) return null;
      const result = await readRules({ data: portal });
      if (result.status === "error") throw new Error("Public rules unavailable");
      return result.status === "ready" ? result.data.rules : null;
    },
    retry: false,
  });
  const manager = relation === "manager";
  const accessFailed = access.query.isError || (!manager && accessible.isError);
  const checking = access.query.isPending || (!manager && accessible.isPending);
  const portalHref =
    portal && !rules.isLoading && !(rules.isSuccess && rules.data === null)
      ? portalPath(portal)
      : null;
  return (
    <div {...applyStyles(styles.grid)}>
      <CompetitionIdentity item={item} logo={logo} />
      <aside aria-label={t("player.competitions.detail.actions")} {...applyStyles(styles.action)}>
        <Card>
          <CardContent className={styles.card}>
            {accessFailed ? (
              <RetryAlert
                message={t("competition.overview.accessError")}
                retry={() => {
                  if (access.query.isError) void access.query.refetch();
                  if (accessible.isError) void accessible.refetch();
                }}
                t={t}
              />
            ) : checking ? (
              <Skeleton
                role="status"
                aria-label={t("player.competitions.detail.actionLoading")}
                className={styles.loadingBody}
              />
            ) : manager ? (
              <>
                <Heading>{t("player.competitions.detail.management")}</Heading>
                <Button
                  role="link"
                  className={styles.button}
                  render={
                    <Link
                      params={{ orgId: organizationId, competitionId }}
                      to="/orgs/$orgId/competitions/$competitionId"
                    />
                  }
                >
                  {t("player.competitions.detail.manage")}
                </Button>
              </>
            ) : (
              <ExploreCompetitionApplication
                competitionId={competitionId}
                prefill={application}
                status={status}
                participating={relation === "participant"}
              />
            )}
            <Separator />
            <div {...applyStyles(styles.actions)}>
              {portalHref ? (
                <Button
                  variant="outline"
                  role="link"
                  className={styles.button}
                  render={<a href={portalHref} />}
                >
                  {t("competition.overview.viewPortal")}
                  <ArrowUpRightIcon aria-hidden />
                </Button>
              ) : null}
              {sharePublic && portalHref && rules.isSuccess ? (
                <ShareLink path={portalHref} audience="public" />
              ) : null}
              <ShareLink path={exploreCompetitionShareUrl(competitionId)} audience="player" />
            </div>
          </CardContent>
        </Card>
      </aside>
      <div {...applyStyles(styles.stack)}>
        <CompetitionFacts item={item} />
        {portal && rules.isLoading ? (
          <Skeleton
            className={styles.loadingBody}
            role="status"
            aria-label={t("portal.rules.competitionTitle")}
          />
        ) : null}
        {portal && rules.isSuccess && rules.data ? (
          <RulesSummary rules={rules.data} portal={portal} />
        ) : null}
        {portal && rules.isError ? (
          <RetryAlert
            message={t("player.competitions.detail.rulesError")}
            retry={() => void rules.refetch()}
            t={t}
          />
        ) : null}
      </div>
    </div>
  );
}

function ShareLink({
  path,
  audience,
}: {
  readonly path: string;
  readonly audience: "public" | "player";
}) {
  const { t } = useI18n();
  const { copyToClipboard, isCopied } = useCopyToClipboard();
  const toast = useToast();
  const [failed, setFailed] = useState(false);
  const Icon = isCopied ? CheckIcon : audience === "public" ? ShareNetworkIcon : LinkSimpleIcon;
  async function copy() {
    const copied = await copyToClipboard(new URL(path, window.location.origin).href);
    setFailed(!copied);
    if (copied)
      toast.show({
        id: "explore-share-link",
        title: t("player.competitions.detail.shareCopied"),
        variant: "success",
      });
  }
  return (
    <>
      <Button
        className={styles.button}
        onClick={() => void copy()}
        variant={audience === "public" ? "outline" : "ghost"}
      >
        <Icon aria-hidden />
        {t(
          audience === "public"
            ? "player.competitions.detail.sharePublic"
            : "player.competitions.detail.share",
        )}
      </Button>
      {failed ? <Caption role="alert">{t("player.competitions.detail.copyError")}</Caption> : null}
    </>
  );
}
