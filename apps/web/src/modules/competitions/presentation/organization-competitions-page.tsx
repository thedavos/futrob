"use client";

import { Link } from "@tanstack/react-router";
import type { CompetitionDto } from "@futrob/api-contracts";
import {
  Alert,
  AlertDescription,
  applyStyles,
  Badge,
  Button,
  EmptyState,
  EmptyStateActions,
  EmptyStateDescription,
  EmptyStateIcon,
  EmptyStateTitle,
  PageHeader,
  PageHeaderDescription,
  PageHeaderTitle,
  typography,
} from "@futrob/ui";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import noCompetitionsUrl from "@/assets/illustration-no-matches.webp";
import { useCan } from "@/shared/presentation/permissions/index.ts";
import { useOrganizationCompetitionsQuery } from "./competition-queries.ts";
import { styles } from "./organization-competitions-page.styles.ts";
import {
  OrganizationCompetitionsLoadingStatus,
  OrganizationCompetitionsSkeleton,
} from "./organization-competitions-skeleton.tsx";

const row = applyStyles(styles.row);

export function OrganizationCompetitionsPage({
  organizationId,
}: {
  readonly organizationId: string;
}) {
  const { t } = useI18n();
  const competitionsQuery = useOrganizationCompetitionsQuery(organizationId);
  const competitions = competitionsQuery.data?.competitions ?? [];
  const create = useCan({ organizationId }, COMPETITION_PERMISSION.update);
  const canCreate = create.allowed;

  return (
    <main {...applyStyles(styles.main)}>
      <OrganizationCompetitionsLoadingStatus active={competitionsQuery.isPending} />

      <PageHeader>
        <PageHeaderTitle>{t("org.competitions.title")}</PageHeaderTitle>
        <PageHeaderDescription>{t("org.competitions.description")}</PageHeaderDescription>
      </PageHeader>

      <div {...applyStyles(styles.body)}>
        {competitionsQuery.isError ? (
          <Alert variant="destructive">
            <AlertDescription>{t("org.competitions.loadFailed")}</AlertDescription>
          </Alert>
        ) : null}

        <div aria-busy={competitionsQuery.isPending || undefined}>
          {competitionsQuery.isPending ? (
            <OrganizationCompetitionsSkeleton />
          ) : competitions.length === 0 ? (
            <EmptyState>
              <EmptyStateIcon>
                <img
                  alt=""
                  data-outline="none"
                  decoding="async"
                  loading="lazy"
                  src={noCompetitionsUrl}
                />
              </EmptyStateIcon>
              <EmptyStateTitle>{t("org.competitions.empty.title")}</EmptyStateTitle>
              <EmptyStateDescription>
                {t("org.competitions.empty.description")}
              </EmptyStateDescription>
              {canCreate ? (
                <EmptyStateActions>
                  <Button
                    render={
                      <Link params={{ orgId: organizationId }} to="/orgs/$orgId/competitions/new" />
                    }
                  >
                    {t("org.competitions.new")}
                  </Button>
                </EmptyStateActions>
              ) : null}
            </EmptyState>
          ) : (
            <ul {...applyStyles(styles.list)}>
              {competitions.map((competition) => (
                <CompetitionRow competition={competition} key={competition.id} />
              ))}
            </ul>
          )}
        </div>
      </div>
    </main>
  );
}

function CompetitionRow({ competition }: { readonly competition: CompetitionDto }) {
  const href =
    competition.status === "draft"
      ? ({
          to: "/orgs/$orgId/competitions/$competitionId/setup" as const,
          params: { orgId: competition.organizationId, competitionId: competition.id },
        } as const)
      : ({
          to: "/orgs/$orgId/competitions/$competitionId" as const,
          params: { orgId: competition.organizationId, competitionId: competition.id },
        } as const);

  const { t } = useI18n();
  return (
    <li {...applyStyles(styles.item)}>
      <Link className={row.className} params={href.params} style={row.style} to={href.to}>
        <span {...applyStyles(styles.copy)}>
          <span {...applyStyles(typography.body, styles.name)}>{competition.name}</span>
          <span {...applyStyles(typography.caption, styles.meta)}>{competition.gameEdition}</span>
        </span>
        <Badge variant="neutral">{t(`competitionRules.status.${competition.status}`)}</Badge>
      </Link>
    </li>
  );
}
