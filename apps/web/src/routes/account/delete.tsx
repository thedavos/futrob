import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { PublicAccountDeletionPage } from "@/modules/identity/presentation/public-account-deletion-page.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

const deleteAccountSearchSchema = z.object({
  token: z.string().min(1).optional().catch(undefined),
});

/** Public signed-out account deletion route linked from `/privacy` (ADR-0030 / LEGAL-01). */
export const Route = createFileRoute("/account/delete")({
  validateSearch: deleteAccountSearchSchema,
  head: localizedHead("publicAccountDeletion.metaTitle", {
    descriptionKey: "publicAccountDeletion.metaDescription",
  }),
  component: PublicAccountDeletionRoute,
});

function PublicAccountDeletionRoute() {
  const { token } = Route.useSearch();
  return <PublicAccountDeletionPage token={token ?? null} />;
}
