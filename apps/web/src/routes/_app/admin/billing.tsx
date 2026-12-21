import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { requestablePlanKeySchema } from "@futrob/api-contracts";
import { PlanAdminRoute } from "@/modules/billing/presentation/plan-admin-page.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_app/admin/billing")({
  head: localizedHead("pages.admin.billing.title"),
  validateSearch: z.object({
    q: z.string().max(160).optional().catch(undefined),
    plan: requestablePlanKeySchema.optional().catch(undefined),
    tab: z.literal("player-plus").optional().catch(undefined),
  }),
  component: BillingRoute,
});

function BillingRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <PlanAdminRoute
      search={search}
      onChange={(next) => void navigate({ search: next, replace: true, resetScroll: false })}
    />
  );
}
