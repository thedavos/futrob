"use client";

import { Link } from "@tanstack/react-router";
import type { CompetitionDto, CompetitionStatusDto } from "@futrob/api-contracts";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  typography,
} from "@futrob/ui";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import {
  FilterBar,
  FilterBarField,
  type FilterBarChip,
} from "@/shared/presentation/filters/filter-bar.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import noCompetitionsUrl from "@/assets/illustration-no-matches.webp";
import { useCan } from "@/shared/presentation/permissions/index.ts";
import { useOrganizationCompetitionsQuery } from "./competition-queries.ts";
import { styles } from "./organization-competitions-page.styles.ts";
import { COMPETITION_STATUSES } from "./organization-competitions-search.ts";
import {
  OrganizationCompetitionsLoadingStatus,
  OrganizationCompetitionsSkeleton,
} from "./organization-competitions-skeleton.tsx";

const row = applyStyles(styles.row);
const ALL_STATUSES = "__all__";

export function OrganizationCompetitionsPage({
  organizationId,
  status = null,
  onStatusChange,
}: {
  readonly organizationId: string;
  /** Status filter read from the URL; null lists every competition. */
  readonly status?: CompetitionStatusDto | null;
  /** Omitted where the page has no URL to write to; the filter bar then stays hidden. */
  readonly onStatusChange?: (status: CompetitionStatusDto | null) => void;
}) {
  const { t } = useI18n();
  const competitionsQuery = useOrganizationCompetitionsQuery(organizationId);
  const all = competitionsQuery.data?.competitions ?? [];
  const competitions =
    status === null ? all : all.filter((competition) => competition.status === status);
  // Shown while loading too, so the list lands where its skeleton was.
  const filterable =
    onStatusChange !== undefined && (competitionsQuery.isPending || all.length > 0);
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

        {filterable ? (
          <CompetitionStatusFilter onStatusChange={onStatusChange} status={status} t={t} />
        ) : null}

        <div aria-busy={competitionsQuery.isPending || undefined}>
          {competitionsQuery.isPending ? (
            <OrganizationCompetitionsSkeleton />
          ) : filterable && competitions.length === 0 ? (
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
              <EmptyStateTitle>{t("org.competitions.filteredEmpty.title")}</EmptyStateTitle>
              <EmptyStateDescription>
                {t("org.competitions.filteredEmpty.description")}
              </EmptyStateDescription>
              <EmptyStateActions>
                <Button onClick={() => onStatusChange(null)} variant="outline">
                  {t("filters.clear")}
                </Button>
              </EmptyStateActions>
            </EmptyState>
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

function CompetitionStatusFilter({
  status,
  onStatusChange,
  t,
}: {
  readonly status: CompetitionStatusDto | null;
  readonly onStatusChange: (status: CompetitionStatusDto | null) => void;
  readonly t: Translator;
}) {
  const items = [
    { value: ALL_STATUSES, label: t("org.competitions.filter.allStatuses") },
    ...COMPETITION_STATUSES.map((value) => ({
      value,
      label: t(`competitionRules.status.${value}`),
    })),
  ];
  const chips: FilterBarChip[] =
    status === null
      ? []
      : [
          {
            id: "status",
            name: t("org.competitions.filter.status"),
            value: t(`competitionRules.status.${status}`),
            onRemove: () => onStatusChange(null),
          },
        ];
  return (
    <FilterBar
      chips={chips}
      label={t("org.competitions.filter.label")}
      onClear={() => onStatusChange(null)}
    >
      <FilterBarField>
        <Select
          items={items}
          onValueChange={(value) =>
            onStatusChange(COMPETITION_STATUSES.find((option) => option === value) ?? null)
          }
          value={status ?? ALL_STATUSES}
        >
          <SelectTrigger aria-label={t("org.competitions.filter.status")} dense>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FilterBarField>
    </FilterBar>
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
