import type { ReactElement } from "react";
import {
  Button,
  EmptyState,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateIcon,
  EmptyStateTitle,
} from "@futrob/ui";
import accessUrl from "@/assets/illustration-permissions.webp";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";

/** Where the actor goes back to: copy plus the route's typed `<Link>` element. */
export type AccessDeniedExit = {
  readonly label: string;
  /** A typed router link, e.g. `<Link params={{ orgId }} to="/orgs/$orgId" />`. */
  readonly link: ReactElement;
};

/**
 * The actor lacks the permission for this page (UX-NAV-007): say so, never disguise it as
 * empty, and offer the safe exit the route passes in. Generic ES/EN copy unless the page
 * names what is unavailable.
 */
export function AccessDeniedState({
  title,
  description,
  exit,
  additionalExit,
}: {
  readonly title?: string;
  readonly description?: string;
  readonly exit: AccessDeniedExit;
  /** Keep the original target in place when a second destination becomes available. */
  readonly additionalExit?: AccessDeniedExit;
}) {
  const { t } = useI18n();
  return (
    <EmptyState>
      <EmptyStateIcon>
        <img alt="" data-outline="none" decoding="async" loading="lazy" src={accessUrl} />
      </EmptyStateIcon>
      <EmptyStateCopy>
        <EmptyStateTitle>{title ?? t("common.accessDenied.title")}</EmptyStateTitle>
        <EmptyStateDescription>
          {description ?? t("common.accessDenied.description")}
        </EmptyStateDescription>
      </EmptyStateCopy>
      <EmptyStateActions>
        <Button nativeButton={false} render={exit.link} role="link" variant="outline">
          {exit.label}
        </Button>
      </EmptyStateActions>
      {additionalExit ? (
        <EmptyStateActions>
          <Button nativeButton={false} render={additionalExit.link} role="link" variant="outline">
            {additionalExit.label}
          </Button>
        </EmptyStateActions>
      ) : null}
    </EmptyState>
  );
}
