import { createFileRoute } from "@tanstack/react-router";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";
import { DisputeCenter } from "@/modules/billing/presentation/dispute-center.tsx";

export const Route = createFileRoute("/_app/admin/billing_/disputes")({
  head: localizedHead("billing.disputes.title"),
  component: DisputeCenter,
});
