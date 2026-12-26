import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { TrophyIcon } from "@phosphor-icons/react";
import {
  Button,
  EmptyState,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateTitle,
} from "@futrob/ui";
import { useMyAccessibleCompetitionsQuery } from "@/modules/competitions/presentation/competition-queries.ts";
import { playsOnlyManualCompetitions } from "@/modules/competitions/presentation/competition-result-source.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";

/**
 * Wraps the «link your EA club or account» empty states. Someone who only plays competitions with
 * typed-in results is sent to those instead, because EA has nothing to show for them.
 */
export function EaLinkPrompt({ children }: { readonly children: ReactNode }) {
  const { t } = useI18n();
  const competitions = useMyAccessibleCompetitionsQuery();
  if (competitions.isPending) return null;
  if (!playsOnlyManualCompetitions(competitions.data?.competitions ?? [])) return children;
  return (
    <EmptyState visual={TrophyIcon}>
      <EmptyStateCopy>
        <EmptyStateTitle>{t("player.manualOnly.title")}</EmptyStateTitle>
        <EmptyStateDescription>{t("player.manualOnly.description")}</EmptyStateDescription>
      </EmptyStateCopy>
      <EmptyStateActions>
        <Button dense render={<Link to="/player/competitions" />} role="link">
          {t("player.home.cta.competitions")}
        </Button>
      </EmptyStateActions>
    </EmptyState>
  );
}
