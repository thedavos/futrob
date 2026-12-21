"use client";

import type { ErrorComponentProps } from "@tanstack/react-router";
import { captureUnexpectedError } from "@/observability/capture-unexpected-error.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { Button } from "@futrob/ui";
import { ArrowClockwiseIcon } from "@phosphor-icons/react";
import { RouteScoreboard } from "./route-scoreboard.tsx";
import { useRetryRouteLoad } from "@/shared/presentation/route-load-state.tsx";

const reported = new WeakSet<object>();

export function reportUnexpectedRouteError(cause: unknown): void {
  if (cause instanceof Object) {
    if (reported.has(cause)) return;
    reported.add(cause);
  }
  captureUnexpectedError(cause, { handler: "route-error" });
}

export function RootErrorPage(props: ErrorComponentProps) {
  reportUnexpectedRouteError(props.error);
  const { t } = useI18n();
  const retry = useRetryRouteLoad(props.reset);
  return (
    <RouteScoreboard
      signal="pause"
      title={t("routeError.title")}
      description={t("routeError.description")}
    >
      <Button type="button" onClick={retry}>
        <ArrowClockwiseIcon aria-hidden size={17} />
        {t("common.retry")}
      </Button>
    </RouteScoreboard>
  );
}
