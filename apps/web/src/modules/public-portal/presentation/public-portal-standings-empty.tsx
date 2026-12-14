import { Link } from "@tanstack/react-router";
import { CaretRightIcon } from "@phosphor-icons/react";
import {
  applyStyles,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateTitle,
  TextLink,
} from "@futrob/ui";
import emptyStandingsUrl from "@/assets/illustration-empty-standings.webp";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { PortalRef } from "./public-portal-model.ts";
import { standingsStyles } from "./public-portal-standings.styles.ts";

export function PortalStandingsEmpty({ portalRef }: { readonly portalRef?: PortalRef }) {
  const { t } = useI18n();
  return (
    <div {...applyStyles(standingsStyles.empty)}>
      <img
        {...applyStyles(standingsStyles.podium)}
        alt=""
        data-outline="none"
        decoding="async"
        src={emptyStandingsUrl}
      />
      <EmptyStateCopy className={standingsStyles.emptyCopy}>
        <EmptyStateTitle>{t("portal.standings.empty.title")}</EmptyStateTitle>
        <EmptyStateDescription>{t("portal.standings.empty.description")}</EmptyStateDescription>
      </EmptyStateCopy>
      {portalRef ? (
        <TextLink
          className={standingsStyles.calendarLink}
          text="label"
          render={<Link params={portalRef} to="/$organizationSlug/$competitionKey/calendar" />}
        >
          {t("portal.viewCalendar")}
          <CaretRightIcon aria-hidden="true" size={14} />
        </TextLink>
      ) : null}
    </div>
  );
}
