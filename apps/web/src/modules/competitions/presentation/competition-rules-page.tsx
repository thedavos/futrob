"use client";

import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  PencilSimpleIcon,
  LockSimpleIcon,
  ArrowsLeftRightIcon,
  ArrowLeftIcon,
  RowsIcon,
  GitBranchIcon,
} from "@phosphor-icons/react";
import type { CompetitionDraftDto } from "@futrob/api-contracts";
import {
  Caption,
  typography,
  applyStyles,
  Badge,
  Button,
  PageHeaderTitle,
  Tabs,
  TabsList,
  TabsContent,
  TabsTrigger,
  EmptyState,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateIcon,
  EmptyStateTitle,
} from "@futrob/ui";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import accessUrl from "@/assets/illustration-permissions.webp";
import rulesUrl from "@/assets/illustration-rules.webp";
import { LoadingStatus } from "@/shared/presentation/loading-status.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { useCan } from "@/shared/presentation/permissions/index.ts";
import { useCompetitionRulesQuery } from "./competition-queries.ts";
import { rulesAreEditable, rulesStages, type RulesStageKey } from "./competition-rules-model.ts";
import { StageRules, RulesComparison } from "./competition-rules-stages.tsx";
import { PlatformRules, FormatHero } from "./competition-rules-parts.tsx";
import { styles } from "./competition-rules-page.styles.ts";
import { CompetitionRulesSkeleton } from "./competition-rules-skeleton.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";

export type CompetitionRulesState =
  | { readonly kind: "loading" }
  | { readonly kind: "forbidden" }
  | { readonly kind: "not_found" }
  | { readonly kind: "error"; readonly retry: () => void }
  | {
      readonly kind: "ready";
      readonly draft: CompetitionDraftDto;
      readonly canEdit: boolean;
      /** Set when a refresh failed transiently and the shown rules may be stale. */
      readonly refreshFailed?: (() => void) | undefined;
    };

type Scope = { readonly organizationId: string; readonly competitionId: string };

export function CompetitionRulesRoute(scope: Scope) {
  const query = useCompetitionRulesQuery(scope.organizationId, scope.competitionId);
  const update = useCan(scope, COMPETITION_PERMISSION.update);
  const state: CompetitionRulesState = (() => {
    const retry = () => void query.refetch();
    const read = query.data;
    // A refusal is the last successful read, so it wins over any later transient error.
    if (read?.kind === "refused") return { kind: read.refusal };
    if (read) {
      return {
        kind: "ready",
        draft: read.draft,
        canEdit: rulesAreEditable(read.draft, update.allowed),
        refreshFailed: query.isError ? retry : undefined,
      };
    }
    if (query.isError) return { kind: "error", retry };
    return { kind: "loading" };
  })();
  return <CompetitionRulesPageView {...scope} state={state} />;
}

export function CompetitionRulesPageView({
  competitionId,
  organizationId,
  state,
}: Scope & { readonly state: CompetitionRulesState }) {
  const { t } = useI18n();
  const edit =
    state.kind === "ready" && state.canEdit ? (
      <Button
        render={
          <Link
            params={{ orgId: organizationId, competitionId }}
            search={{ step: "rules" }}
            to="/orgs/$orgId/competitions/$competitionId/setup"
          />
        }
        dense
      >
        <PencilSimpleIcon aria-hidden size={16} />
        {t("competitionRules.edit")}
      </Button>
    ) : undefined;
  return (
    <main {...applyStyles(styles.page)}>
      <header {...applyStyles(styles.toolbar)}>
        <div {...applyStyles(styles.identity)}>
          <div {...applyStyles(styles.inline)}>
            <PageHeaderTitle>{t("pages.competition.rules.title")}</PageHeaderTitle>
            {state.kind === "ready" && (
              <Badge variant={state.draft.competition.status === "draft" ? "neutral" : "info"}>
                {t(`competitionRules.status.${state.draft.competition.status}`)}
              </Badge>
            )}
          </div>
          {state.kind === "ready" && (
            <Caption {...applyStyles(styles.muted)}>{state.draft.competition.name}</Caption>
          )}
        </div>
        {state.kind === "ready" &&
          (edit ?? (
            <span {...applyStyles(typography.caption, styles.inline, styles.muted)}>
              <LockSimpleIcon aria-hidden size={15} />
              {t("competitionRules.notice.locked")}
            </span>
          ))}
      </header>
      <LoadingStatus message={state.kind === "loading" ? t("competitionRules.loading") : ""} />
      <RulesBody state={state} t={t} />
    </main>
  );
}

function RulesBody({
  state,
  t,
}: {
  readonly state: CompetitionRulesState;
  readonly t: Translator;
}) {
  switch (state.kind) {
    case "loading":
      return <CompetitionRulesSkeleton t={t} />;
    case "error":
      return <RetryAlert message={t("competitionRules.error")} retry={state.retry} t={t} />;
    case "forbidden":
      return (
        <Refusal
          description={t("competitionRules.forbidden.description")}
          image={accessUrl}
          title={t("competitionRules.forbidden.title")}
        />
      );
    case "not_found":
      return (
        <Refusal
          description={t("competitionRules.notFound.description")}
          image={rulesUrl}
          title={t("competitionRules.notFound.title")}
        />
      );
    case "ready":
      return (
        <ReadyRules
          key={state.draft.competition.id}
          draft={state.draft}
          refreshFailed={state.refreshFailed}
          t={t}
        />
      );
    default: {
      const exhaustive: never = state;
      return exhaustive;
    }
  }
}

function Refusal({
  description,
  image,
  title,
}: {
  readonly description: string;
  readonly image: string;
  readonly title: string;
}) {
  return (
    <EmptyState>
      <EmptyStateIcon>
        <img alt="" data-outline="none" decoding="async" loading="lazy" src={image} />
      </EmptyStateIcon>
      <EmptyStateCopy>
        <EmptyStateTitle>{title}</EmptyStateTitle>
        <EmptyStateDescription>{description}</EmptyStateDescription>
      </EmptyStateCopy>
    </EmptyState>
  );
}

function ReadyRules({
  draft,
  refreshFailed,
  t,
}: {
  readonly draft: CompetitionDraftDto;
  readonly refreshFailed?: (() => void) | undefined;
  readonly t: Translator;
}) {
  const [selected, setSelected] = useState<RulesStageKey>("regularStage");
  const [comparing, setComparing] = useState(false);
  const stages = rulesStages(draft);
  const [first, second] = stages;
  const platform = <PlatformRules format={draft.competition.format} t={t} />;
  return (
    <>
      {refreshFailed && (
        <RetryAlert message={t("competitionRules.refreshError")} retry={refreshFailed} t={t} />
      )}
      <FormatHero draft={draft} t={t} />
      {first && second ? (
        <Tabs
          className={comparing ? styles.comparing : undefined}
          variant="pills"
          value={selected}
          onValueChange={(key) => {
            if (key === "regularStage" || key === "knockoutStage") setSelected(key);
          }}
        >
          <div {...applyStyles(styles.toolbar)}>
            {comparing ? (
              <h2 {...applyStyles(typography.body, styles.heading, styles.comparisonTitle)}>
                {t("competitionRules.comparison")}
              </h2>
            ) : (
              <TabsList aria-label={t("competitionRules.stages")}>
                {stages.map((stage) => {
                  const Icon = stage.key === "regularStage" ? RowsIcon : GitBranchIcon;
                  return (
                    <TabsTrigger key={stage.key} value={stage.key} className={styles.tab}>
                      <Icon aria-hidden size={15} {...applyStyles(styles.tabIcon)} />
                      {t(`competitionRules.stage.${stage.label}`)}
                    </TabsTrigger>
                  );
                })}
              </TabsList>
            )}
            <Button
              dense
              variant="link"
              className={styles.compare}
              onClick={() => setComparing(!comparing)}
            >
              {comparing ? (
                <>
                  <ArrowLeftIcon aria-hidden size={16} />
                  {t("competitionRules.back")}
                </>
              ) : (
                <>
                  {t("competitionRules.compare")}
                  <ArrowsLeftRightIcon aria-hidden size={16} />
                </>
              )}
            </Button>
          </div>
          {comparing ? (
            <RulesComparison
              first={first}
              second={second}
              t={t}
              format={draft.competition.format}
            />
          ) : (
            <div {...applyStyles(styles.columns, styles.tabColumns)}>
              {stages.map((stage) => (
                <TabsContent key={stage.key} value={stage.key} className={styles.panel}>
                  <StageRules stage={stage} t={t} />
                </TabsContent>
              ))}
              {platform}
            </div>
          )}
        </Tabs>
      ) : (
        <div {...applyStyles(styles.columns)}>
          {first ? (
            <StageRules stage={first} t={t} />
          ) : (
            <Caption>{t("competitionRules.noStages")}</Caption>
          )}
          {platform}
        </div>
      )}
    </>
  );
}
