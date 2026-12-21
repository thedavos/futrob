import { createFileRoute } from "@tanstack/react-router";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";
import { ProviderHealthPage } from "@/modules/game-data/presentation/provider-health-page.tsx";

export const Route = createFileRoute("/_app/admin/provider-health")({
  head: localizedHead("providerHealth.title"),
  component: ProviderHealthPage,
});
