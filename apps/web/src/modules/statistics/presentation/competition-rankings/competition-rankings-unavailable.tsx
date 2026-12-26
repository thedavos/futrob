import { RankingIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import {
  EmptyState,
  EmptyStateIcon,
  EmptyStateCopy,
  EmptyStateTitle,
  EmptyStateDescription,
  EmptyStateActions,
  TextLink,
} from "@futrob/ui";
import accessUrl from "@/assets/illustration-permissions.webp";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { styles } from "./competition-rankings-page.styles.ts";

export function RankingUnavailable({
  reason,
  organizationId,
  competitionId,
  t,
}: {
  readonly reason: "forbidden" | "not_found";
  readonly organizationId: string;
  readonly competitionId: string;
  readonly t: Translator;
}) {
  const forbidden = reason === "forbidden";
  return (
    <EmptyState>
      <EmptyStateIcon>
        <img alt="" data-outline="none" decoding="async" loading="lazy" src={accessUrl} />
      </EmptyStateIcon>
      <EmptyStateCopy>
        <EmptyStateTitle>
          {t(
            forbidden
              ? "competition.rankings.forbidden.title"
              : "competition.rankings.notFound.title",
          )}
        </EmptyStateTitle>
        <EmptyStateDescription>
          {t(
            forbidden
              ? "competition.rankings.forbidden.description"
              : "competition.rankings.notFound.description",
          )}
        </EmptyStateDescription>
      </EmptyStateCopy>
      {forbidden ? (
        <EmptyStateActions>
          <TextLink
            className={styles.exitLink}
            render={
              <Link
                params={{ orgId: organizationId, competitionId }}
                to="/orgs/$orgId/competitions/$competitionId"
              />
            }
            text="label"
          >
            {t("competition.rankings.forbidden.back")}
          </TextLink>
        </EmptyStateActions>
      ) : null}
    </EmptyState>
  );
}

export function RankingEmptyState({
  t,
  variant,
}: {
  readonly t: Translator;
  readonly variant: "empty" | "notComputed" | "notMeasured";
}) {
  return (
    <EmptyState visual={RankingIcon}>
      <EmptyStateCopy>
        <EmptyStateTitle>{t(`competition.rankings.${variant}.title`)}</EmptyStateTitle>
        <EmptyStateDescription>
          {t(`competition.rankings.${variant}.description`)}
        </EmptyStateDescription>
      </EmptyStateCopy>
    </EmptyState>
  );
}
