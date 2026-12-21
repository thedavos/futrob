import { Link } from "@tanstack/react-router";
import { CalendarBlankIcon } from "@phosphor-icons/react";
import type { PublicOrganizationCompetitionDto } from "@futrob/api-contracts";
import { applyStyles, Caption, Card, Heading, TextLink } from "@futrob/ui";
import { competitionScheduleLabel } from "@/modules/competitions/presentation/competition-labels.ts";
import { StatusBadge } from "@/shared/presentation/status/status-badge.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { CompetitionArtwork, PORTAL_STATUS_LABELS } from "./public-portal-layout.tsx";
import { organizationStyles as styles } from "./public-portal-organization.styles.ts";

type DirectorySource = {
  readonly organizationSlug: string;
  readonly entryKey?: string;
  readonly query: string;
  readonly status: string;
};

declare module "@tanstack/react-router" {
  interface HistoryState {
    portalCompetitions?: DirectorySource & { readonly competitionKey: string };
  }
}

function focusCompetition(card: HTMLElement | null) {
  if (!card) return;
  card.focus({ preventScroll: true });
  // The router restores window scroll after refs attach. Reveal only if focus stayed here.
  const frame = requestAnimationFrame(() => {
    if (document.activeElement === card) {
      card.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    }
  });
  return () => cancelAnimationFrame(frame);
}

export function CompetitionCard({
  competition,
  directory,
  isTarget,
}: {
  readonly competition: PublicOrganizationCompetitionDto;
  readonly directory: DirectorySource;
  readonly isTarget: boolean;
}) {
  const { locale, t } = useI18n();
  const params = {
    organizationSlug: directory.organizationSlug,
    competitionKey: competition.competitionKey,
  };
  const state = {
    portalCompetitions: { ...directory, competitionKey: competition.competitionKey },
  };
  const dates = competitionScheduleLabel(competition, locale, t);
  return (
    <Card
      className={styles.card}
      aria-label={isTarget ? competition.name : undefined}
      ref={isTarget ? focusCompetition : undefined}
      tabIndex={isTarget ? -1 : undefined}
    >
      <Link
        params={params}
        state={state}
        to="/$organizationSlug/$competitionKey"
        {...applyStyles(styles.coverLink)}
      >
        <CompetitionArtwork
          className={styles.artwork}
          lazy
          key={competition.coverImageUrl ?? competition.coverPreset}
          competition={competition}
        />
        <div {...applyStyles(styles.cardCopy)}>
          <Heading as="h3" className={styles.cardName}>
            {competition.name}
          </Heading>
          <div {...applyStyles(styles.facts)}>
            {!directory.status ? (
              <StatusBadge
                domain="competition"
                status={competition.status}
                label={t(PORTAL_STATUS_LABELS[competition.status])}
              />
            ) : null}
            <Caption as="span">{t(`competitionRules.format.${competition.format}`)}</Caption>
          </div>
          <Caption as="span">{dates ?? t("portal.organization.noDates")}</Caption>
        </div>
      </Link>
      <TextLink
        className={styles.calendarLink}
        aria-label={t("portal.organization.calendar", { name: competition.name })}
        text="caption"
        render={
          <Link params={params} state={state} to="/$organizationSlug/$competitionKey/calendar" />
        }
      >
        <CalendarBlankIcon aria-hidden="true" size={20} />
        {t("portal.organization.matches")}
      </TextLink>
    </Card>
  );
}
