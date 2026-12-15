import { Link } from "@tanstack/react-router";
import {
  applyStyles,
  Button,
  EmptyState,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateIcon,
  EmptyStateTitle,
} from "@futrob/ui";
import notFoundUrl from "@/assets/illustration-sports-venue.webp";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { styles } from "./public-portal.styles.ts";

/** A read failed (not a 404). Retrying reruns the route loaders. */
export function PortalError({ onRetry }: { readonly onRetry: () => void }) {
  const { t } = useI18n();
  return (
    <EmptyState>
      <EmptyStateCopy>
        <EmptyStateTitle>{t("portal.error.title")}</EmptyStateTitle>
        <EmptyStateDescription>{t("portal.error.description")}</EmptyStateDescription>
      </EmptyStateCopy>
      <EmptyStateActions>
        <Button onClick={onRetry} variant="outline">
          {t("portal.error.retry")}
        </Button>
      </EmptyStateActions>
    </EmptyState>
  );
}

/**
 * Unknown, unpublished and another organization's competitions read the same, so the page never
 * reveals whether a competition exists.
 */
export function PortalNotFound() {
  const { t } = useI18n();
  return (
    <main data-slot="public-portal" {...applyStyles(styles.page, styles.container, styles.main)}>
      <EmptyState fill>
        <EmptyStateIcon>
          <img alt="" data-outline="none" decoding="async" loading="lazy" src={notFoundUrl} />
        </EmptyStateIcon>
        <EmptyStateCopy>
          <EmptyStateTitle>{t("portal.notFound.title")}</EmptyStateTitle>
          <EmptyStateDescription>{t("portal.notFound.description")}</EmptyStateDescription>
        </EmptyStateCopy>
        <EmptyStateActions>
          <Button render={<Link to="/" />} role="link" variant="outline">
            {t("portal.notFound.action")}
          </Button>
        </EmptyStateActions>
      </EmptyState>
    </main>
  );
}
